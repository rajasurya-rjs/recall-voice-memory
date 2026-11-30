import { ask } from "@/lib/answer";

export const maxDuration = 120;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { query?: string };
  const query = body.query?.trim();
  if (!query) return Response.json({ error: "Ask a question" }, { status: 400 });
  try {
    return Response.json(await ask(query.slice(0, 500)));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
