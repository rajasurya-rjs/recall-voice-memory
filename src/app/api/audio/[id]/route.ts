import fs from "fs";
import path from "path";
import { AUDIO_DIR, readDB } from "@/lib/db";

// Serves a session's audio with HTTP Range support so the player can seek to a citation.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = readDB().sessions.find((s) => s.id === id);
  if (!session?.audioFile) return new Response("Not found", { status: 404 });
  const file = path.join(AUDIO_DIR, session.audioFile);
  if (!fs.existsSync(file)) return new Response("Not found", { status: 404 });
  const buf = fs.readFileSync(file);
  const type = (session.audioMime ?? "audio/webm").split(";")[0];
  const range = req.headers.get("range");
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    const start = m?.[1] ? Number(m[1]) : 0;
    const end = m?.[2] ? Math.min(Number(m[2]), buf.length - 1) : buf.length - 1;
    return new Response(new Uint8Array(buf.subarray(start, end + 1)), {
      status: 206,
      headers: {
        "Content-Type": type,
        "Content-Range": `bytes ${start}-${end}/${buf.length}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(end - start + 1),
      },
    });
  }
  return new Response(new Uint8Array(buf), {
    headers: { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": String(buf.length) },
  });
}
