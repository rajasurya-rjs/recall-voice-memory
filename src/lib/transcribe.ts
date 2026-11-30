// Speech-to-text adapter. One function, swappable provider.
// Deepgram Nova-3 with language=multi handles Indian English + Hindi code-switching (PRD §P);
// Groq Whisper large v3 is the free-tier alternative.

import { groqConfigured, groqTranscribe } from "./groq";

export interface RawSegment {
  text: string;
  startMs: number | null;
  endMs: number | null;
  confidence: number | null;
}

/** Deepgram when configured, else Groq Whisper (free tier), else none. */
export function sttProvider(): "deepgram" | "groq" | null {
  if (process.env.DEEPGRAM_API_KEY) return "deepgram";
  if (groqConfigured()) return "groq";
  return null;
}

export async function transcribe(audio: Buffer, mime: string, filename = "audio.webm", hint?: string): Promise<RawSegment[]> {
  const provider = sttProvider();
  if (provider === "groq") return groqTranscribe(audio, mime.split(";")[0] || "audio/webm", filename, hint);
  if (provider !== "deepgram") throw new Error("No speech-to-text provider configured");
  const url =
    "https://api.deepgram.com/v1/listen?model=nova-3&language=multi&smart_format=true&punctuate=true&utterances=true&utt_split=1.2";
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`,
      "Content-Type": mime.split(";")[0] || "audio/webm",
    },
    body: new Uint8Array(audio),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Deepgram ${res.status}: ${body.slice(0, 200)}`);
  }
  const json = (await res.json()) as {
    results?: {
      utterances?: { start: number; end: number; transcript: string; confidence: number }[];
      channels?: { alternatives?: { transcript?: string; confidence?: number }[] }[];
    };
  };
  const utts = json.results?.utterances ?? [];
  if (utts.length > 0) {
    return utts
      .filter((u) => u.transcript.trim())
      .map((u) => ({
        text: u.transcript.trim(),
        startMs: Math.round(u.start * 1000),
        endMs: Math.round(u.end * 1000),
        confidence: u.confidence,
      }));
  }
  const alt = json.results?.channels?.[0]?.alternatives?.[0];
  if (alt?.transcript?.trim()) {
    return [{ text: alt.transcript.trim(), startMs: 0, endMs: null, confidence: alt.confidence ?? null }];
  }
  return [];
}
