import { memoryDictionary, wisprConfigured, wisprTranscribe } from "@/lib/wispr";

export const maxDuration = 60;

// Server-side proxy so the Wispr Flow API key never reaches the browser.
// Body: { audio: base64 16 kHz PCM16 WAV }
export async function POST(req: Request) {
  if (!wisprConfigured()) return Response.json({ error: "Wispr Flow API key not configured" }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { audio?: string };
  if (!body.audio || body.audio.length < 100) return Response.json({ error: "No audio provided" }, { status: 400 });
  if (body.audio.length > 25 * 1024 * 1024 * 1.37) return Response.json({ error: "Audio too long for one request" }, { status: 413 });
  try {
    const out = await wisprTranscribe(body.audio, { dictionary: memoryDictionary() });
    return Response.json(out);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}

export async function GET() {
  return Response.json({ configured: wisprConfigured(), dictionary: memoryDictionary(20) });
}
