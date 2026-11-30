"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, CornerDownRight, Pencil, Play, Quote, X } from "lucide-react";
import type { Memory } from "@/lib/types";
import { daysUntil, fmtClock, fmtDue, fmtSessionDate, TYPE_LABEL } from "@/lib/format";

export interface CardSession { id: string; title: string; createdAt: string; sample: boolean; hasAudio: boolean }

export function DueBadge({ iso }: { iso: string | null }) {
  if (!iso) return null;
  const d = daysUntil(iso) ?? 99;
  const tone = d < 0 ? "bg-rec-soft text-rec" : d <= 2 ? "bg-due-soft text-due" : "bg-paper text-muted ring-1 ring-line";
  return <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-medium ${tone}`}>{fmtDue(iso)}</span>;
}

export function LoopCard({
  memory, session, onUpdate, showSession = true,
}: {
  memory: Memory; session: CardSession; showSession?: boolean;
  onUpdate: (id: string, patch: Partial<Memory> | "delete") => Promise<void> | void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(memory.text);
  const [due, setDue] = useState(memory.dueAt ?? "");
  const [leaving, setLeaving] = useState(false);

  const sourceHref = `/sessions/${session.id}?m=${memory.id}${memory.segmentId ? `&seg=${memory.segmentId}` : ""}${memory.startMs != null && session.hasAudio ? `&t=${memory.startMs}` : ""}`;

  async function act(patch: Partial<Memory>) {
    setLeaving(true);
    await onUpdate(memory.id, patch);
  }

  return (
    <article className={`group rise rounded-2xl bg-card p-4 ring-1 ring-line transition-all hover:ring-line-strong md:p-5 ${leaving ? "scale-[0.98] opacity-0" : ""}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{TYPE_LABEL[memory.type]}</span>
            <DueBadge iso={memory.dueAt} />
            {memory.editedByUser && <span className="text-[11px] text-faint">edited by you</span>}
            {session.sample && <span className="rounded-full bg-ask-soft px-1.5 py-0.5 text-[10.5px] font-medium text-ask">Sample</span>}
          </div>
          {editing ? (
            <div className="mt-2 space-y-2">
              <input value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-lg border border-line bg-paper px-3 py-2 text-[15px] outline-none focus:border-ink/40" autoFocus />
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-[12.5px] text-muted">Due
                  <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="rounded-lg border border-line bg-paper px-2 py-1 text-[13px]" />
                </label>
                <div className="ml-auto flex gap-1.5">
                  <button onClick={() => setEditing(false)} className="rounded-lg px-3 py-1.5 text-[13px] text-muted hover:bg-black/5">Cancel</button>
                  <button onClick={async () => { await onUpdate(memory.id, { text, dueAt: due || null }); setEditing(false); }} className="rounded-lg bg-ink px-3 py-1.5 text-[13px] font-medium text-paper">Save</button>
                </div>
              </div>
            </div>
          ) : (
            <h3 className="mt-1.5 text-[15.5px] leading-snug text-ink">{memory.text}</h3>
          )}
          <blockquote className="mt-2.5 flex gap-2 border-l-2 border-line pl-3 text-[13px] italic leading-relaxed text-muted">
            <Quote size={12} className="mt-1 shrink-0 text-faint" />
            <span>{memory.quote}</span>
          </blockquote>
          <Link href={sourceHref} className="mt-3 inline-flex items-center gap-1.5 rounded-full py-0.5 text-[12.5px] text-muted transition hover:text-accent">
            {session.hasAudio && memory.startMs != null ? <Play size={12} fill="currentColor" /> : <CornerDownRight size={12} />}
            {showSession && <span className="max-w-[16rem] truncate">{session.title}</span>}
            {showSession && <span className="text-faint">·</span>}
            <span>{fmtSessionDate(session.createdAt)}</span>
            {session.hasAudio && memory.startMs != null && <span className="font-mono text-[11.5px] text-faint">{fmtClock(memory.startMs)}</span>}
          </Link>
        </div>
        <div className="flex shrink-0 flex-col gap-1 opacity-100 transition md:opacity-60 md:group-hover:opacity-100">
          <button onClick={() => act({ status: "done" })} title="Done" aria-label="Mark done" className="grid h-8 w-8 place-items-center rounded-full text-muted ring-1 ring-line transition hover:bg-accent hover:text-white hover:ring-accent"><Check size={15} /></button>
          <button onClick={() => setEditing((e) => !e)} title="Edit" aria-label="Edit" className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-black/5 hover:text-ink"><Pencil size={14} /></button>
          <button onClick={() => act({ status: "dismissed" })} title="Dismiss" aria-label="Dismiss" className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-black/5 hover:text-ink"><X size={15} /></button>
        </div>
      </div>
    </article>
  );
}
