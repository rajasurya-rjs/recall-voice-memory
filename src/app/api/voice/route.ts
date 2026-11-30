import { memoryDictionary } from "@/lib/wispr";
import { transcribeClip, voiceProvider } from "@/lib/voice";

export const maxDuration = 60;

// Server-side proxy so provider keys never reach the browser.
// Body: { audio: base64 16 kHz PCM16 WAV, under ~30 s }
export async function POST(req: Request) {
  if (!voiceProvider()) return Response.json({ error: "No voice provider configured" }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { audio?: string };
  if (!body.audio || body.audio.length < 100) return Response.json({ error: "No audio provided" }, { status: 400 });
  if (body.audio.length > 25 * 1024 * 1024 * 1.37) return Response.json({ error: "Audio too long for one request" }, { status: 413 });
  try {
    return Response.json(await transcribeClip(body.audio));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}

export async function GET() {
  return Response.json({ provider: voiceProvider(), vocabulary: memoryDictionary(20) });
}
