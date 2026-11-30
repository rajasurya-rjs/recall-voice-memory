// Wispr Flow developer API (REST). Docs: https://api-docs.wisprflow.ai/rest_api_transcribe
// Request: base64 16 kHz PCM16 WAV + language list + context (dictionary_context etc.).
// Response: { id, text, detected_language, total_time, generated_tokens }. No timestamps.

import { readDB } from "./db";

const ENDPOINT = "https://platform-api.wisprflow.ai/api/v1/dash/api";

export function wisprConfigured(): boolean {
  return Boolean(process.env.WISPR_API_KEY);
}

/**
 * Memory-aware dictation: the names, courses and terms Recall already knows are sent to
 * Wispr as dictionary context, so "Rohan", "BCNF" or "Operating Systems" come back spelled right.
 */
export function memoryDictionary(limit = 60): string[] {
  const db = readDB();
  const words = new Map<string, number>();
  const add = (w: string, n = 1) => words.set(w, (words.get(w) ?? 0) + n);
  for (const s of db.sessions) if (s.course) add(s.course, 5);
  // Proper nouns and acronyms (Rohan, Priya, BCNF, 3NF), minus sentence-initial filler.
  const generic = /^(The|This|That|These|And|Also|Today|Tonight|Tomorrow|Send|Ask|Revise|Include|Assignment|Lab|Quiz|Okay|There|During|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/;
  for (const m of db.memories) {
    for (const t of `${m.text} ${m.quote}`.match(/\b(?:[A-Z][a-z]{2,}|[A-Z0-9]{2,}[a-z]?)\b/g) ?? []) {
      if (!generic.test(t)) add(t);
    }
  }
  for (const w of ["ma'am", "sir", "viva", "endsem", "midsem", "lab record"]) add(w, 0.5);
  return [...words.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([w]) => w);
}

export async function wisprTranscribe(wavBase64: string, opts: { dictionary?: string[]; languages?: string[] } = {}): Promise<{ text: string; language: string | null; ms: number | null }> {
  if (!wisprConfigured()) throw new Error("WISPR_API_KEY is not configured");
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WISPR_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      audio: wavBase64,
      // Indian classrooms mix English and Hindi; restricting the search to both helps accuracy.
      language: opts.languages ?? ["en", "hi"],
      context: { app: { type: "other" }, dictionary_context: opts.dictionary ?? memoryDictionary() },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  const body = (await res.json().catch(() => ({}))) as { text?: string; detected_language?: string; total_time?: number; detail?: unknown };
  if (!res.ok) throw new Error(`Wispr Flow ${res.status}: ${typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail ?? "")}`.slice(0, 240));
  return { text: (body.text ?? "").trim(), language: body.detected_language ?? null, ms: body.total_time ?? null };
}
