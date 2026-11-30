import { mutate } from "@/lib/db";
import { MEMORY_TYPES, type MemoryStatus, type MemoryType } from "@/lib/types";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { status?: MemoryStatus; text?: string; dueAt?: string | null; type?: MemoryType };
  const updated = await mutate((db) => {
    const m = db.memories.find((x) => x.id === id);
    if (!m) return null;
    if (body.status && ["open", "done", "dismissed"].includes(body.status)) m.status = body.status;
    if (typeof body.text === "string" && body.text.trim()) { m.text = body.text.trim(); m.editedByUser = true; }
    if (body.dueAt !== undefined) {
      m.dueAt = body.dueAt && /^\d{4}-\d{2}-\d{2}$/.test(body.dueAt) ? body.dueAt : null;
      m.editedByUser = true;
    }
    if (body.type && MEMORY_TYPES.includes(body.type)) { m.type = body.type; m.editedByUser = true; }
    m.updatedAt = new Date().toISOString();
    return m;
  });
  if (!updated) return Response.json({ error: "Memory not found" }, { status: 404 });
  return Response.json({ memory: updated });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await mutate((db) => { db.memories = db.memories.filter((m) => m.id !== id); });
  return Response.json({ ok: true });
}
