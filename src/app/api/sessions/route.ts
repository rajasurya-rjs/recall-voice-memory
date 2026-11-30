import { mutate, newId, readDB } from "@/lib/db";
import type { Session, SessionType } from "@/lib/types";

export async function GET() {
  const db = readDB();
  const sessions = [...db.sessions]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((s) => ({ ...s, memoryCount: db.memories.filter((m) => m.sessionId === s.id && m.status !== "dismissed").length }));
  return Response.json({ sessions });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { type?: SessionType; course?: string };
  const type: SessionType = body.type === "thought" ? "thought" : "lecture";
  const course = body.course?.trim() || null;
  const session: Session = {
    id: newId("ses"),
    title: type === "lecture" ? `Untitled lecture` : "Untitled thought",
    type,
    course: type === "lecture" ? course : null,
    status: "recording",
    audioFile: null,
    audioMime: null,
    durationMs: 0,
    marksMs: [],
    transcriptSource: null,
    extractor: null,
    sample: false,
    createdAt: new Date().toISOString(),
  };
  await mutate((db) => { db.sessions.push(session); });
  return Response.json({ session }, { status: 201 });
}
