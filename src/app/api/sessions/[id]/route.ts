import fs from "fs";
import path from "path";
import { AUDIO_DIR, mutate, readDB } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = readDB();
  const session = db.sessions.find((s) => s.id === id);
  if (!session) return Response.json({ error: "Session not found" }, { status: 404 });
  const segments = db.segments.filter((s) => s.sessionId === id).sort((a, b) => a.idx - b.idx);
  const memories = db.memories.filter((m) => m.sessionId === id && m.status !== "dismissed");
  return Response.json({ session, segments, memories });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const audio = await mutate((db) => {
    const s = db.sessions.find((x) => x.id === id);
    db.sessions = db.sessions.filter((x) => x.id !== id);
    db.segments = db.segments.filter((x) => x.sessionId !== id);
    db.memories = db.memories.filter((x) => x.sessionId !== id);
    return s?.audioFile ?? null;
  });
  if (audio) fs.rmSync(path.join(AUDIO_DIR, audio), { force: true });
  return Response.json({ ok: true });
}
