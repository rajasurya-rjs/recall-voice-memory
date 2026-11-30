import type { DB, Memory, MemoryType, Segment, Session } from "./types";
import { tokens } from "./text";
import { isoDate } from "./dates";

export interface Hit {
  kind: "memory" | "segment";
  id: string;
  score: number;
  lexical: number;
  memory?: Memory;
  segment?: Segment;
  session: Session;
}

const SYNONYMS: Record<string, string[]> = {
  due: ["deadline", "submit", "submitted"],
  deadline: ["due", "submit"],
  homework: ["assignment"],
  assignment: ["homework", "submit"],
  exam: ["quiz", "test", "endsem", "midsem"],
  quiz: ["exam", "test"],
  test: ["quiz", "exam"],
  padhna: ["revise", "study"],
  study: ["revise", "padhna"],
  revise: ["study", "padhna", "revision"],
  prepare: ["revise", "study"],
  promise: ["told", "commitment", "send"],
  promised: ["told", "commitment", "send"],
  sir: ["professor"],
  maam: ["professor"],
  prof: ["professor"],
  teacher: ["professor"],
  professor: ["sir", "prof"],
};

const INTENTS: { re: RegExp; types: MemoryType[] }[] = [
  { re: /\b(due|deadline|submit|this week|upcoming|kab|coming up|pending|assignment|quiz|exam)\b/i, types: ["deadline"] },
  { re: /\b(promise|promised|commit|owe|told|said i'?d|i'?ll)\b/i, types: ["commitment"] },
  { re: /\b(ask|question|doubt|puchna)\b/i, types: ["question"] },
  { re: /\b(revise|study|prepare|padhna|instruction|should i|need to do|how should)\b/i, types: ["instruction", "fact"] },
  { re: /\b(idea|ideas|hackathon)\b/i, types: ["idea"] },
  { re: /\b(decide|decided|decision)\b/i, types: ["decision"] },
];

function expand(qt: string[]): string[] {
  const out = new Set(qt);
  for (const t of qt) for (const s of SYNONYMS[t] ?? []) out.add(s);
  return [...out];
}

export function search(db: DB, query: string, limit = 8): { hits: Hit[]; intentTypes: MemoryType[] } {
  const qt = expand(tokens(query));
  const intentTypes = INTENTS.filter((i) => i.re.test(query)).flatMap((i) => i.types);
  const weekQuery = /\b(this week|upcoming|coming up|soon|next few days)\b/i.test(query);
  const sessions = new Map(db.sessions.map((s) => [s.id, s]));

  type Doc = { kind: "memory" | "segment"; id: string; toks: string[]; memory?: Memory; segment?: Segment; session: Session };
  const docs: Doc[] = [];
  for (const m of db.memories) {
    if (m.status === "dismissed") continue;
    const session = sessions.get(m.sessionId);
    if (!session) continue;
    docs.push({ kind: "memory", id: m.id, memory: m, session, toks: tokens(`${m.text} ${m.quote} ${session.course ?? ""}`) });
  }
  for (const s of db.segments) {
    const session = sessions.get(s.sessionId);
    if (!session) continue;
    docs.push({ kind: "segment", id: s.id, segment: s, session, toks: tokens(`${s.text} ${session.course ?? ""}`) });
  }
  if (docs.length === 0) return { hits: [], intentTypes };

  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d.toks)) df.set(t, (df.get(t) ?? 0) + 1);
  const N = docs.length;
  const today = isoDate(new Date());
  const weekEnd = isoDate(new Date(Date.now() + 8 * 864e5));

  const scored: Hit[] = [];
  for (const d of docs) {
    let lexical = 0;
    const set = new Set(d.toks);
    for (const t of qt) {
      if (!set.has(t)) continue;
      const idf = Math.log(1 + (N - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
      lexical += idf;
    }
    let score = lexical;
    if (d.memory) {
      if (intentTypes.includes(d.memory.type)) score += lexical > 0 ? 2 : 1.2;
      if (weekQuery && d.memory.dueAt && d.memory.dueAt >= today && d.memory.dueAt <= weekEnd) score += 2;
      if (d.memory.status === "done") score *= 0.6;
      score *= 1.15; // structured memories are preferred over raw transcript lines
    }
    if (score > 0.9) scored.push({ kind: d.kind, id: d.id, score, lexical, memory: d.memory, segment: d.segment, session: d.session });
  }
  scored.sort((a, b) => b.score - a.score);

  // Prefer a memory over the raw segment it came from.
  const memorySegs = new Set(scored.filter((h) => h.memory?.segmentId).map((h) => h.memory!.segmentId));
  const out: Hit[] = [];
  for (const h of scored) {
    if (h.kind === "segment" && memorySegs.has(h.id)) continue;
    out.push(h);
    if (out.length >= limit) break;
  }
  return { hits: out, intentTypes };
}
