import fs from "fs";
import path from "path";
import { AUDIO_DIR, mutate, readDB } from "@/lib/db";
import { processSession } from "@/lib/pipeline";
import type { RawSegment } from "@/lib/transcribe";

export const maxDuration = 300;

// Multipart form: audio (Blob, optional), durationMs, marks (JSON),
// browserSegments (JSON, optional), manualText (optional).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!readDB().sessions.find((s) => s.id === id)) return Response.json({ error: "Session not found" }, { status: 404 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "Expected multipart form data" }, { status: 400 });
  }
  const audio = form.get("audio");
  const durationMs = Number(form.get("durationMs") ?? 0) || 0;
  let marks: number[] = [];
  let browserSegments: RawSegment[] = [];
  try { marks = JSON.parse(String(form.get("marks") ?? "[]")); } catch {}
  try { browserSegments = JSON.parse(String(form.get("browserSegments") ?? "[]")); } catch {}
  let chunkSegments: RawSegment[] = [];
  try { chunkSegments = JSON.parse(String(form.get("chunkSegments") ?? "[]")); } catch {}
  const chunkProvider = form.get("chunkProvider") === "wispr" ? "wispr" : "sarvam";
  const manualText = String(form.get("manualText") ?? "");

  await mutate((db) => {
    const s = db.sessions.find((x) => x.id === id)!;
    s.status = "uploading";
    s.error = null;
    if (durationMs) s.durationMs = durationMs;
    if (Array.isArray(marks) && marks.length) s.marksMs = marks.filter((n) => Number.isFinite(n));
  });

  if (audio instanceof Blob && audio.size > 0) {
    const mime = audio.type || "audio/webm";
    const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : mime.includes("wav") ? "wav" : "webm";
    const file = `${id}.${ext}`;
    fs.writeFileSync(path.join(AUDIO_DIR, file), Buffer.from(await audio.arrayBuffer()));
    await mutate((db) => {
      const s = db.sessions.find((x) => x.id === id)!;
      s.audioFile = file;
      s.audioMime = mime;
    });
  }

  try {
    await processSession(id, {
      chunkSegments: Array.isArray(chunkSegments) ? chunkSegments : [],
      chunkProvider,
      browserSegments: Array.isArray(browserSegments) ? browserSegments : [],
      manualText,
    });
  } catch (e) {
    await mutate((db) => {
      const s = db.sessions.find((x) => x.id === id);
      if (s) { s.status = "failed"; s.error = (e as Error).message; }
    });
  }
  const db = readDB();
  return Response.json({
    session: db.sessions.find((s) => s.id === id),
    memories: db.memories.filter((m) => m.sessionId === id),
  });
}
