"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Lightbulb, Play, Quote, Star, Trash2 } from "lucide-react";
import { useRecall } from "@/components/AppShell";
import { DueBadge } from "@/components/LoopCard";
import type { Memory, Segment, Session } from "@/lib/types";
import { fmtClock, fmtDuration, fmtSessionDate, TYPE_LABEL } from "@/lib/format";

const SOURCE_LABEL: Record<string, string> = {
  wispr: "Transcribed from audio by Wispr Flow · timestamps mark the start of each ~20 s part",
  sarvam: "Transcribed from audio by Sarvam AI (saaras:v4, codemix) · segment timestamps",
  deepgram: "Transcribed from audio by Deepgram Nova-3",
  groq: "Transcribed from audio by Whisper large v3 (Groq)",
  browser: "Transcribed live by browser speech recognition",
  manual: "Typed / dictated transcript (not transcribed from audio)",
  sample: "Sample data · hand-written demo transcript",
};

const ORDER = ["deadline", "commitment", "question", "instruction", "decision", "fact", "idea"];

function SessionInner() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { toast, bump } = useRecall();
  const [data, setData] = useState<{ session: Session; segments: Segment[]; memories: Memory[] } | null>(null);
  const [missing, setMissing] = useState(false);
  const [activeSeg, setActiveSeg] = useState<string | null>(null);
  const [playingSeg, setPlayingSeg] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const didFocus = useRef(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/sessions/${id}`);
    if (!res.ok) { setMissing(true); return; }
    setData(await res.json());
  }, [id]);

  // State is set only after the fetch resolves, not synchronously in the effect.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const seek = useCallback((ms: number | null, segId: string | null) => {
    if (segId) {
      setActiveSeg(segId);
      document.getElementById(`seg-${segId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    const a = audioRef.current;
    if (a && ms != null) {
      a.currentTime = Math.max(0, ms / 1000 - 1);
      a.play().catch(() => {});
    }
  }, []);

  // Open the cited source: highlight the quote and seek audio when a real timestamp exists.
  useEffect(() => {
    if (!data || didFocus.current) return;
    const seg = search.get("seg");
    const t = search.get("t");
    if (seg || t) {
      didFocus.current = true;
      setTimeout(() => {
        if (seg) {
          setActiveSeg(seg);
          document.getElementById(`seg-${seg}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        const a = audioRef.current;
        if (a && t != null) a.currentTime = Math.max(0, Number(t) / 1000 - 1);
      }, 250);
    }
  }, [data, search]);

  async function onTime() {
    const a = audioRef.current;
    if (!a || !data) return;
    const ms = a.currentTime * 1000;
    const cur = data.segments.find((s) => s.startMs != null && s.endMs != null && ms >= s.startMs && ms < s.endMs + 300);
    setPlayingSeg(cur?.id ?? null);
  }

  // MediaRecorder WebM files often report an infinite duration until scanned once.
  function onMeta() {
    const a = audioRef.current;
    if (a && a.duration === Infinity) {
      const restore = a.currentTime;
      a.currentTime = 1e101;
      a.ontimeupdate = () => { a.ontimeupdate = null; a.currentTime = restore; };
    }
  }

  async function patch(m: Memory, body: Partial<Memory>) {
    await fetch(`/api/memories/${m.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    toast(body.status === "done" ? "Marked done" : body.status === "dismissed" ? "Dismissed" : "Saved", "success");
    load();
    bump();
  }

  async function remove(m: Memory) {
    if (!confirm("Delete this memory? It will no longer appear in loops or answers.")) return;
    await fetch(`/api/memories/${m.id}`, { method: "DELETE" });
    toast("Memory deleted");
    load();
    bump();
  }

  async function deleteSession() {
    if (!confirm("Delete this session, its audio, transcript and all memories from it? This can't be undone.")) return;
    await fetch(`/api/sessions/${id}`, { method: "DELETE" });
    toast("Session deleted");
    bump();
    router.push("/");
  }

  if (missing) return (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center">
      <p className="font-serif text-[26px]">Session not found</p>
      <Link href="/" className="mt-4 inline-block text-[14px] text-accent">Back home</Link>
    </div>
  );
  if (!data) return <div className="mx-auto max-w-3xl space-y-3 px-4 py-12 md:px-8"><div className="skeleton h-10 w-2/3" /><div className="skeleton h-24" /><div className="skeleton h-64" /></div>;

  const { session, segments, memories } = data;
  const sorted = [...memories].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
  const audioSrc = session.audioFile ? `/api/audio/${session.id}` : null;
  const highlightMemory = search.get("m");

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-6 md:px-8 md:pt-10">
      <Link href="/" className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink"><ArrowLeft size={14} /> Home</Link>

      <header className="rise mt-5">
        <div className="flex items-center gap-2 text-[12.5px] text-muted">
          <span className={`grid h-6 w-6 place-items-center rounded-md ${session.type === "lecture" ? "bg-accent-soft text-accent" : "bg-due-soft text-due"}`}>
            {session.type === "lecture" ? <BookOpen size={13} /> : <Lightbulb size={13} />}
          </span>
          <span className="capitalize">{session.type}</span>
          {session.course && <><span>·</span><span>{session.course}</span></>}
          {session.sample && <span className="rounded-full bg-ask-soft px-1.5 py-0.5 text-[10.5px] font-medium text-ask">Sample</span>}
        </div>
        <h1 className="mt-2 font-serif text-[32px] leading-tight tracking-tight md:text-[38px]">{session.title}</h1>
        <p className="mt-1.5 text-[13.5px] text-muted">{fmtSessionDate(session.createdAt)}{session.durationMs ? ` · ${fmtDuration(session.durationMs)}` : ""} · {memories.length} memories</p>
        {session.error && <p className="mt-3 rounded-xl bg-due-soft px-3.5 py-2.5 text-[13px] text-due">{session.error}</p>}
      </header>

      {audioSrc ? (
        <div className="mt-6 rounded-2xl bg-card p-3 ring-1 ring-line">
          <audio ref={audioRef} src={audioSrc} controls preload="metadata" onTimeUpdate={onTime} onLoadedMetadata={onMeta} className="w-full" />
          {session.marksMs.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5 px-1">
              {session.marksMs.map((m) => (
                <button key={m} onClick={() => seek(m, null)} className="flex items-center gap-1 rounded-full bg-due-soft px-2 py-0.5 text-[11.5px] text-due"><Star size={10} fill="currentColor" /> {fmtClock(m)}</button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="mt-6 rounded-2xl bg-card px-4 py-3 text-[13px] text-muted ring-1 ring-line">No audio for this session{session.sample ? " (sample data)" : ""}. Sources show the original quote; no playback position is invented.</p>
      )}

      <section className="mt-10">
        <h2 className="text-[18px] font-semibold tracking-tight">What matters</h2>
        <p className="mt-0.5 text-[12.5px] text-faint">{session.extractor === "claude" ? "Extracted by Claude · every item verified against the transcript" : session.extractor === "groq" ? "Extracted by gpt-oss-120b on Groq · every item verified against the transcript" : session.extractor === "rules" ? "Extracted by the offline rule-based extractor (no ANTHROPIC_API_KEY) · verified against the transcript" : "Sample memories, hand-written from the transcript"}</p>
        {sorted.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-card px-4 py-6 text-center text-[14px] text-muted ring-1 ring-line">No deadlines, promises or doubts were found in this session. The transcript is still searchable.</p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {sorted.map((m) => (
              <li key={m.id} className={`rounded-2xl bg-card p-4 ring-1 transition ${highlightMemory === m.id ? "ring-2 ring-ask/50" : "ring-line"} ${m.status !== "open" ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{TYPE_LABEL[m.type]}</span>
                  <DueBadge iso={m.dueAt} />
                  {m.status === "done" && <span className="text-[11px] text-accent">Done</span>}
                  {m.editedByUser && <span className="text-[11px] text-faint">edited by you</span>}
                </div>
                <p className={`mt-1 text-[15px] ${m.status === "done" ? "line-through decoration-faint" : ""}`}>{m.text}</p>
                <button onClick={() => seek(audioSrc ? m.startMs : null, m.segmentId)} className="mt-2 flex w-full items-start gap-2 rounded-lg border-l-2 border-line py-0.5 pl-3 text-left text-[13px] italic text-muted transition hover:border-ask hover:text-ink">
                  {audioSrc && m.startMs != null ? <Play size={11} className="mt-1 shrink-0 not-italic" fill="currentColor" /> : <Quote size={11} className="mt-1 shrink-0" />}
                  <span>{m.quote}{audioSrc && m.startMs != null && <span className="ml-2 font-mono text-[11px] not-italic text-faint">{fmtClock(m.startMs)}</span>}</span>
                </button>
                <div className="mt-3 flex gap-1.5">
                  {m.status === "open" ? (
                    <button onClick={() => patch(m, { status: "done" })} className="rounded-lg px-2.5 py-1 text-[12.5px] text-muted ring-1 ring-line hover:text-ink">Mark done</button>
                  ) : (
                    <button onClick={() => patch(m, { status: "open" })} className="rounded-lg px-2.5 py-1 text-[12.5px] text-muted ring-1 ring-line hover:text-ink">Reopen</button>
                  )}
                  <button onClick={() => patch(m, { status: "dismissed" })} className="rounded-lg px-2.5 py-1 text-[12.5px] text-muted hover:bg-black/5">Dismiss</button>
                  <button onClick={() => remove(m)} className="rounded-lg px-2.5 py-1 text-[12.5px] text-muted hover:bg-rec-soft hover:text-rec">Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-[18px] font-semibold tracking-tight">Transcript</h2>
        <p className="mt-0.5 text-[12.5px] text-faint">{SOURCE_LABEL[session.transcriptSource ?? ""] ?? "No transcript yet"}</p>
        <div className="mt-4 rounded-2xl bg-card p-2 ring-1 ring-line">
          {segments.length === 0 && <p className="px-3 py-4 text-[14px] text-muted">No transcript for this session.</p>}
          {segments.map((s) => {
            const cited = memories.some((m) => m.segmentId === s.id);
            const active = activeSeg === s.id;
            return (
              <div
                id={`seg-${s.id}`}
                key={s.id + (active ? "-a" : "")}
                onClick={() => s.startMs != null && audioSrc && seek(s.startMs, s.id)}
                className={`flex gap-3 rounded-xl px-3 py-2 text-[14.5px] leading-relaxed transition ${active ? "flash bg-due-soft/60 ring-1 ring-due/30" : playingSeg === s.id ? "bg-accent-soft" : ""} ${s.startMs != null && audioSrc ? "cursor-pointer hover:bg-black/[0.02]" : ""}`}
              >
                <span className="w-12 shrink-0 pt-0.5 font-mono text-[11.5px] text-faint">{s.startMs != null ? fmtClock(s.startMs) : ""}</span>
                <span className={cited ? "text-ink" : "text-muted"}>{s.text}</span>
              </div>
            );
          })}
        </div>
      </section>

      <div className="mt-10 flex justify-end">
        <button onClick={deleteSession} className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] text-muted hover:bg-rec-soft hover:text-rec"><Trash2 size={14} /> Delete session</button>
      </div>
    </div>
  );
}

export default function SessionPage() {
  return (
    <Suspense fallback={null}>
      <SessionInner />
    </Suspense>
  );
}
