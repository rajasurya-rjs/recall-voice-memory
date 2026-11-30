// Sarvam AI speech-to-text (REST, clips under ~30 s). Docs: https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe
// saaras:v4 in "codemix" mode keeps English words in Roman script and Indic words in native script:
// built for Indian English / Hinglish classrooms.

const ENDPOINT = "https://api.sarvam.ai/speech-to-text";

export function sarvamConfigured(): boolean {
  return Boolean(process.env.SARVAM_API_KEY);
}

export interface VoiceResult {
  text: string;
  language: string | null;
  segments: { text: string; start: number; end: number }[]; // seconds, relative to the clip
}

export async function sarvamTranscribe(wavBase64: string, opts: { keyterms?: string[] } = {}): Promise<VoiceResult> {
  if (!sarvamConfigured()) throw new Error("SARVAM_API_KEY is not configured");
  const form = new FormData();
  form.append("file", new Blob([Buffer.from(wavBase64, "base64")], { type: "audio/wav" }), "audio.wav");
  form.append("model", "saaras:v4");
  form.append("mode", "codemix");
  form.append("language_code", "unknown");
  form.append("timestamp_granularity", "segment");
  // Memory-aware vocabulary: names and terms Recall already knows (max 50 for saaras:v4).
  if (opts.keyterms?.length) form.append("keyterms", JSON.stringify(opts.keyterms.slice(0, 50)));

  let res = await fetch(ENDPOINT, { method: "POST", headers: { "api-subscription-key": process.env.SARVAM_API_KEY! }, body: form, signal: AbortSignal.timeout(60_000) });
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 2500));
    res = await fetch(ENDPOINT, { method: "POST", headers: { "api-subscription-key": process.env.SARVAM_API_KEY! }, body: form, signal: AbortSignal.timeout(60_000) });
  }
  const body = (await res.json().catch(() => ({}))) as {
    transcript?: string;
    language_code?: string | null;
    segments?: { text: string; start: number; end: number }[];
    error?: { message?: string; code?: string };
  };
  if (!res.ok) throw new Error(`Sarvam ${res.status}: ${body.error?.message ?? body.error?.code ?? "request failed"}`.slice(0, 240));
  return {
    text: (body.transcript ?? "").trim(),
    language: body.language_code ?? null,
    segments: (body.segments ?? []).filter((s) => s.text?.trim()),
  };
}
