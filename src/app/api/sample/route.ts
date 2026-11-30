import { resetSample } from "@/lib/db";

export async function POST() {
  await resetSample();
  return Response.json({ ok: true });
}
