import { readDB } from "@/lib/db";
import { LOOP_TYPES } from "@/lib/types";

export async function GET() {
  const db = readDB();
  const sessions = new Map(db.sessions.map((s) => [s.id, s]));
  const loops = db.memories
    .filter((m) => m.status === "open" && LOOP_TYPES.includes(m.type) && sessions.has(m.sessionId))
    .map((m) => {
      const s = sessions.get(m.sessionId)!;
      return {
        ...m,
        session: { id: s.id, title: s.title, type: s.type, course: s.course, createdAt: s.createdAt, sample: s.sample, hasAudio: Boolean(s.audioFile) },
      };
    });
  const doneCount = db.memories.filter((m) => m.status === "done").length;
  return Response.json({ loops, doneCount });
}
