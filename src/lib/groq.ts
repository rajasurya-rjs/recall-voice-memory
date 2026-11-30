// Groq free tier (no card needed): Whisper large v3 for speech-to-text and
// gpt-oss-120b with strict JSON-schema output. OpenAI-compatible REST API.
// https://console.groq.com/docs/speech-to-text · https://console.groq.com/docs/structured-outputs

const BASE = "https://api.groq.com/openai/v1";
export const GROQ_CHAT_MODEL = "openai/gpt-oss-120b";
export const GROQ_STT_MODEL = "whisper-large-v3";

export function groqConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY);
}

async function groqFetch(path: string, init: RequestInit, attempt = 0): Promise<Response> {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(120_000),
  });
  // Free-tier limits are per minute; wait and retry a few times on 429.
  if (res.status === 429 && attempt < 3) {
    const wait = Math.min(20, Number(res.headers.get("retry-after")) || 4 * (attempt + 1));
    await new Promise((r) => setTimeout(r, wait * 1000));
    return groqFetch(path, init, attempt + 1);
  }
  return res;
}

export async function groqTranscribe(audio: Buffer, mime: string, filename: string, hint?: string) {
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(audio)], { type: mime }), filename);
  form.set("model", GROQ_STT_MODEL);
  form.set("response_format", "verbose_json");
  form.set("temperature", "0");
  // Whisper's prompt biases spelling toward expected vocabulary (course terms, "ma'am", "viva").
  if (hint) form.set("prompt", hint.slice(0, 800));
  const res = await groqFetch("/audio/transcriptions", { method: "POST", body: form });
  if (!res.ok) throw new Error(`Groq STT ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  const json = (await res.json()) as {
    text?: string;
    segments?: { start: number; end: number; text: string; avg_logprob?: number; no_speech_prob?: number }[];
  };
  const segs = (json.segments ?? [])
    .filter((s) => s.text.trim() && (s.no_speech_prob ?? 0) < 0.8)
    .map((s) => ({
      text: s.text.trim(),
      startMs: Math.round(s.start * 1000),
      endMs: Math.round(s.end * 1000),
      confidence: s.avg_logprob != null ? Math.max(0, Math.min(1, Math.exp(s.avg_logprob))) : null,
    }));
  if (segs.length === 0 && json.text?.trim()) return [{ text: json.text.trim(), startMs: 0, endMs: null, confidence: null }];
  return segs;
}

export async function groqJSON<T>(opts: { system: string; user: string; schema: Record<string, unknown>; name: string }): Promise<T> {
  const res = await groqFetch("/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: GROQ_CHAT_MODEL,
      temperature: 0,
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
      ],
      response_format: { type: "json_schema", json_schema: { name: opts.name, strict: true, schema: opts.schema } },
    }),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new Error("Groq returned no content");
  return JSON.parse(content) as T;
}
