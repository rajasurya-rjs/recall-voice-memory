import fs from "fs";
import path from "path";
import { AUDIO_DIR, mutate, newId, readDB } from "./db";
import type { Memory, Segment, SessionStatus, TranscriptSource } from "./types";
import { transcribe, sttProvider, type RawSegment } from "./transcribe";
import { extractWithLLM, extractWithRules, verifyCandidates, type Candidate } from "./extract";
import { llmProvider } from "./llm";
import { resolveDue } from "./dates";
import { normalize } from "./text";
import { splitSentences } from "./segments";

async function setStatus(id: string, status: SessionStatus, error: string | null = null) {
  await mutate((db) => {
    const s = db.sessions.find((x) => x.id === id);
    if (s) { s.status = status; s.error = error; }
  });
}

/** Words Indian lecturers and students say that generic STT often mishears. */
function vocabularyHint(course: string | null): string {
  return `${course ? `${course} lecture. ` : ""}Indian college classroom. Sir, ma'am, assignment, viva, quiz, endsem, midsem, lab record, submission, chapter, tak, kal, hai.`;
}

/**
 * STT engines cut utterances at pauses, not sentences ("I'll send Priya the lab slot" / "details tomorrow.").
 * Re-join fragments into whole sentences so a quote keeps its time expression.
 */
function mergeFragments(segs: RawSegment[]): RawSegment[] {
  const out: RawSegment[] = [];
  for (const s of segs) {
    const prev = out.at(-1);
    const gap = prev && prev.endMs != null && s.startMs != null ? s.startMs - prev.endMs : 0;
    if (prev && !/[.!?।]["')\]]?\s*$/.test(prev.text) && gap < 1500 && prev.text.length < 400) {
      prev.text = `${prev.text} ${s.text}`.replace(/\s+/g, " ");
      prev.endMs = s.endMs ?? prev.endMs;
      prev.confidence = prev.confidence != null && s.confidence != null ? Math.min(prev.confidence, s.confidence) : prev.confidence ?? s.confidence;
    } else {
      out.push({ ...s });
    }
  }
  return out;
}

export interface ProcessInput {
  /** Parts the browser already transcribed via /api/voice (Wispr Flow or Sarvam); preferred when present. */
  chunkSegments?: RawSegment[];
  chunkProvider?: "wispr" | "sarvam";
  browserSegments?: RawSegment[];
  manualText?: string;
}

export async function processSession(id: string, input: ProcessInput): Promise<void> {
  const session = readDB().sessions.find((s) => s.id === id);
  if (!session) throw new Error("Session not found");

  // 1. Transcript: Wispr Flow / Sarvam > server STT > browser speech recognition > manual/demo text.
  let raw: RawSegment[] = [];
  let source: TranscriptSource | null = null;
  await setStatus(id, "transcribing");
  let sttError: string | null = null;
  if (input.chunkSegments?.some((s) => s.text.trim())) {
    raw = mergeFragments(input.chunkSegments.filter((s) => s.text.trim()));
    source = input.chunkProvider ?? "sarvam";
  }
  if (raw.length === 0 && session.audioFile && sttProvider()) {
    try {
      const audio = fs.readFileSync(path.join(AUDIO_DIR, session.audioFile));
      const stt = sttProvider()!;
      raw = mergeFragments(await transcribe(audio, session.audioMime ?? "audio/webm", session.audioFile, vocabularyHint(session.course)));
      source = stt;
    } catch (e) {
      sttError = (e as Error).message;
      raw = [];
    }
  }
  if (raw.length === 0 && input.browserSegments?.length) {
    raw = input.browserSegments.filter((s) => s.text.trim());
    source = "browser";
  }
  if (raw.length === 0 && input.manualText?.trim()) {
    raw = splitSentences(input.manualText).map((text) => ({ text, startMs: null, endMs: null, confidence: null }));
    source = "manual";
  }
  if (raw.length === 0) {
    await setStatus(id, "needs_transcript", sttError ?? (sttProvider() ? "No speech was detected in the recording." : null));
    return;
  }

  // Split long utterances into sentences so quotes map to precise segments.
  const segments: Segment[] = [];
  for (const r of raw) {
    const parts = splitSentences(r.text);
    const span = r.startMs != null && r.endMs != null ? r.endMs - r.startMs : null;
    const total = parts.reduce((n, p) => n + p.length, 0) || 1;
    let offset = 0;
    for (const p of parts) {
      const start = r.startMs != null && span != null ? Math.round(r.startMs + (span * offset) / total) : r.startMs;
      offset += p.length;
      const end = r.startMs != null && span != null ? Math.round(r.startMs + (span * offset) / total) : r.endMs;
      segments.push({ id: newId("seg"), sessionId: id, idx: segments.length, text: p, startMs: start, endMs: end, confidence: r.confidence });
    }
  }
  await mutate((db) => {
    db.segments = db.segments.filter((s) => s.sessionId !== id).concat(segments);
    const s = db.sessions.find((x) => x.id === id)!;
    s.transcriptSource = source;
  });

  // 2. Extraction (Claude, falling back to offline rules if unavailable or failing).
  await setStatus(id, "extracting");
  let candidates: Candidate[] = [];
  let extractor: "claude" | "groq" | "rules" = "rules";
  const provider = llmProvider();
  if (provider) {
    try {
      // Groq's free tier allows ~8K tokens/minute, so it gets smaller windows.
      const maxChars = provider === "groq" ? 9000 : 60000;
      candidates = await extractWithLLM(segments, { type: session.type, course: session.course, dateIso: session.createdAt, maxChars });
      extractor = provider;
    } catch (e) {
      console.error(`[recall] ${provider} extraction failed, using rules:`, (e as Error).message);
      candidates = extractWithRules(segments);
    }
  } else {
    candidates = extractWithRules(segments);
  }

  // 3. Verify quotes, resolve dates deterministically, dedupe against existing open loops.
  await setStatus(id, "organizing");
  const { kept } = verifyCandidates(candidates, segments);
  const now = new Date().toISOString();
  await mutate((db) => {
    const existing = new Set(
      db.memories.filter((m) => m.sessionId !== id && m.status === "open").map((m) => m.type + "|" + normalize(m.text)),
    );
    db.memories = db.memories.filter((m) => m.sessionId !== id);
    let merged = 0;
    for (const c of kept) {
      if (existing.has(c.type + "|" + normalize(c.text))) { merged++; continue; }
      const due = c.type === "deadline" || c.type === "commitment" ? resolveDue(c.quote, session.createdAt) : null;
      const mem: Memory = {
        id: newId("mem"),
        sessionId: id,
        segmentId: c.segment.id,
        type: c.type,
        text: c.text,
        originalText: c.text,
        quote: c.quote,
        startMs: c.segment.startMs,
        dueAt: due?.dueAt ?? null,
        dueText: due?.dueText ?? null,
        confidence: c.confidence,
        status: "open",
        editedByUser: false,
        createdAt: now,
        updatedAt: now,
      };
      db.memories.push(mem);
    }
    const s = db.sessions.find((x) => x.id === id)!;
    s.extractor = extractor;
    s.mergedCount = merged;
    s.status = "ready";
    s.error = sttError && source !== "deepgram" && source !== "groq" ? `Speech-to-text failed (${sttError}); used ${source} transcript instead.` : null;
    if (!s.title || s.title.startsWith("Untitled")) {
      const first = segments[0]?.text ?? "";
      s.title = session.type === "lecture"
        ? (session.course ? `${session.course} lecture` : `Lecture: ${first.split(" ").slice(0, 5).join(" ")}`)
        : `Thought: ${first.split(" ").slice(0, 6).join(" ")}`;
      s.title = s.title.replace(/[.,;:!?]+$/, "");
    }
  });
}
