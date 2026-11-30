"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, BookOpen, ChevronRight, Lightbulb, Mic, RotateCcw, Send, Sparkles } from "lucide-react";
import { useRecall } from "@/components/AppShell";
import { AskBar } from "@/components/AskBar";
import { VoiceButton } from "@/components/VoiceButton";
import { LoopCard } from "@/components/LoopCard";
import type { LoopItem, SessionListItem } from "@/components/client-types";
import type { Memory, MemoryType } from "@/lib/types";
import { fmtDuration, fmtSessionDate } from "@/lib/format";

const GROUPS: { type: MemoryType; title: string; empty: string }[] = [
  { type: "deadline", title: "Due", empty: "No deadlines heard yet." },
  { type: "commitment", title: "You promised", empty: "No promises to keep." },
  { type: "question", title: "To ask", empty: "No open doubts." },
  { type: "instruction", title: "Instructions", empty: "No instructions captured." },
];

const SUGGESTED = ["What is due this week?", "What did we discuss about BCNF?", "What should I revise?", "What questions do I need to ask?"];

const STATUS_LABEL: Record<string, string> = {
  recording: "Recording", uploading: "Uploading", transcribing: "Transcribing", extracting: "Finding what matters",
  organizing: "Organizing", ready: "Ready", needs_transcript: "Needs transcript", failed: "Failed",
};

export default function HomePage() {
  const { version, startSession, toast, captureText, bump, status } = useRecall();
  const router = useRouter();
  const [loops, setLoops] = useState<LoopItem[] | null>(null);
  const [sessions, setSessions] = useState<SessionListItem[] | null>(null);
  const [course, setCourse] = useState("");
  const [thought, setThought] = useState("");
  const [capturing, setCapturing] = useState(false);

  const load = useCallback(async () => {
    const [m, s] = await Promise.all([
      fetch("/api/memories").then((r) => r.json()),
      fetch("/api/sessions").then((r) => r.json()),
    ]);
    setLoops(m.loops);
    setSessions(s.sessions);
  }, []);

  // State is set only after the fetch resolves, not synchronously in the effect.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load, version]);

  const update = useCallback(async (id: string, patch: Partial<Memory> | "delete") => {
    const res = await fetch(`/api/memories/${id}`, patch === "delete"
      ? { method: "DELETE" }
      : { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    if (!res.ok) { toast("Couldn't update that memory", "error"); return; }
    if (patch !== "delete" && patch.status === "done") toast("Done. One less thing to remember.", "success");
    else if (patch !== "delete" && patch.status === "dismissed") toast("Dismissed");
    else toast("Saved");
    setTimeout(load, patch !== "delete" && patch.status ? 220 : 0);
  }, [load, toast]);

  const grouped = useMemo(() => {
    const g: Record<string, LoopItem[]> = {};
    for (const grp of GROUPS) g[grp.type] = [];
    for (const l of loops ?? []) g[l.type]?.push(l);
    g.deadline.sort((a, b) => (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999"));
    g.commitment.sort((a, b) => (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999"));
    for (const k of ["question", "instruction"]) g[k].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return g;
  }, [loops]);

  const hasRealData = (sessions ?? []).some((s) => !s.sample);
  const isEmpty = loops !== null && sessions !== null && sessions.length === 0;
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  async function capture() {
    if (!thought.trim()) return;
    setCapturing(true);
    try { await captureText(thought.trim()); setThought(""); } catch { toast("Couldn't capture that", "error"); }
    setCapturing(false);
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-40 pt-8 md:px-10 md:pt-12">
      <section className="rise">
        <p className="text-[13px] text-muted">{today}</p>
        <h1 className="mt-2 font-serif text-[38px] leading-[1.05] tracking-tight md:text-[52px]">Never lose what was said.</h1>
        <p className="mt-3 max-w-xl text-[15.5px] leading-relaxed text-muted">Your lectures, thoughts, deadlines and commitments. Remembered automatically.</p>
        <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-card px-3 py-1.5 text-[12.5px] text-muted ring-1 ring-line">
          <span className="h-1.5 w-1.5 rounded-full bg-ask" />
          {status?.voice === "wispr" ? "Voice powered by the Wispr Flow API, with your memory as its dictionary" : status?.voice === "sarvam" ? "Voice by Sarvam AI (Hinglish-ready) · or hold your Wispr Flow key in any box" : "Built for Wispr Flow: hold your Wispr Flow key in any box and speak"}
        </p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <button onClick={() => startSession("lecture")} className="flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-[14px] font-medium text-paper transition hover:bg-black active:scale-[0.98]">
            <Mic size={16} /> Start a session
          </button>
          <Link href="/ask" className="flex items-center gap-2 rounded-xl bg-card px-4 py-2.5 text-[14px] font-medium ring-1 ring-line transition hover:ring-line-strong">
            <Sparkles size={16} /> Ask Recall
          </Link>
        </div>
      </section>

      <section className="rise mt-10 grid gap-3 md:grid-cols-[1fr_1fr_1.25fr]">
        <div className="rounded-2xl bg-card p-4 ring-1 ring-line">
          <div className="flex items-center gap-2 text-[13.5px] font-medium"><BookOpen size={16} className="text-accent" /> Lecture</div>
          <input value={course} onChange={(e) => setCourse(e.target.value)} placeholder="Course, e.g. DBMS" className="mt-3 w-full rounded-lg border border-line bg-paper px-3 py-2 text-[13.5px] outline-none focus:border-ink/30 focus:bg-card" />
          <button onClick={() => startSession("lecture", course)} className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-rec px-3 py-2 text-[13.5px] font-medium text-white transition hover:brightness-105">
            <span className="h-2 w-2 rounded-full bg-white" /> Start lecture
          </button>
        </div>
        <div className="rounded-2xl bg-card p-4 ring-1 ring-line">
          <div className="flex items-center gap-2 text-[13.5px] font-medium"><Lightbulb size={16} className="text-due" /> Thought</div>
          <p className="mt-3 text-[13px] leading-snug text-muted">Say a to-do, a promise or an idea while it&apos;s fresh.</p>
          <button onClick={() => startSession("thought")} className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-ink px-3 py-2 text-[13.5px] font-medium text-paper transition hover:bg-black">
            <Mic size={14} /> Start thought
          </button>
        </div>
        <div className="rounded-2xl bg-card p-4 ring-1 ring-ask/25">
          <div className="flex items-center justify-between text-[13.5px] font-medium">
            <span className="flex items-center gap-2"><Send size={15} className="text-ask" /> Quick capture</span>
            <span className="rounded-full bg-ask-soft px-2 py-0.5 text-[11px] font-medium text-ask">Wispr Flow</span>
          </div>
          <div className="mt-3 flex items-start gap-1.5">
            <textarea value={thought} onChange={(e) => setThought(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) capture(); }} rows={2} placeholder="Hold your Wispr Flow key and speak a thought…" className="min-w-0 flex-1 resize-none rounded-lg border border-line bg-paper px-3 py-2 text-[13.5px] leading-snug outline-none focus:border-ink/30 focus:bg-card" />
            {/* Spoken thoughts are saved straight away: speak once, nothing else to tap. */}
            <VoiceButton onPartial={setThought} onText={async (t) => { setThought(t); setCapturing(true); try { await captureText(t); setThought(""); } catch { toast("Couldn't capture that", "error"); } setCapturing(false); }} />
          </div>
          <button onClick={capture} disabled={!thought.trim() || capturing} className="mt-1.5 w-full rounded-lg bg-paper px-3 py-2 text-[13.5px] font-medium ring-1 ring-line transition hover:bg-black/[0.03] disabled:opacity-40">{capturing ? "Remembering…" : "Remember this"}</button>
        </div>
      </section>

      {isEmpty ? (
        <section className="rise mt-14 rounded-3xl border border-dashed border-line-strong bg-card/60 px-6 py-14 text-center">
          <h2 className="font-serif text-[30px] tracking-tight">Your memory starts here.</h2>
          <p className="mx-auto mt-2 max-w-md text-[14.5px] leading-relaxed text-muted">Record your first lecture or capture a quick thought. Recall will find the things worth remembering.</p>
          <div className="mt-6 flex justify-center gap-2">
            <button onClick={() => startSession("lecture")} className="flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-[14px] font-medium text-paper"><Mic size={16} /> Start a session</button>
            <button onClick={async () => { await fetch("/api/sample", { method: "POST" }); bump(); }} className="rounded-xl bg-card px-4 py-2.5 text-[14px] ring-1 ring-line">Load sample sessions</button>
          </div>
        </section>
      ) : (
        <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_300px]">
          <section>
            <div className="flex items-end justify-between">
              <div>
                <h2 className="text-[20px] font-semibold tracking-tight">Open loops</h2>
                <p className="mt-0.5 text-[13.5px] text-muted">Things you heard or said that still need you. Each one links to where it came from.</p>
              </div>
              {loops && <span className="text-[13px] text-faint">{loops.length} open</span>}
            </div>

            {loops === null ? (
              <div className="mt-5 space-y-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-28" />)}</div>
            ) : loops.length === 0 ? (
              <div className="mt-5 rounded-2xl bg-card px-5 py-10 text-center ring-1 ring-line">
                <p className="font-serif text-[22px]">All clear.</p>
                <p className="mt-1 text-[13.5px] text-muted">Nothing is waiting on you. Record a session and Recall will catch what matters.</p>
              </div>
            ) : (
              <div className="mt-5 space-y-8">
                {GROUPS.map((g) => grouped[g.type].length > 0 && (
                  <div key={g.type}>
                    <h3 className="mb-2.5 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">
                      {g.title} <span className="rounded-full bg-black/[0.05] px-1.5 py-0.5 text-[10.5px] tracking-normal">{grouped[g.type].length}</span>
                    </h3>
                    <div className="space-y-2.5">
                      {grouped[g.type].map((l) => <LoopCard key={l.id} memory={l} session={l.session} onUpdate={update} />)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <aside className="space-y-8">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold tracking-tight">Recent sessions</h2>
                {sessions?.some((s) => s.sample) && (
                  <button onClick={async () => { await fetch("/api/sample", { method: "POST" }); bump(); toast("Sample sessions reset"); }} className="flex items-center gap-1 text-[12px] text-faint hover:text-ink" title="Reset sample data"><RotateCcw size={12} /> Reset sample</button>
                )}
              </div>
              <div className="mt-3 overflow-hidden rounded-2xl bg-card ring-1 ring-line">
                {sessions === null ? (
                  <div className="space-y-2 p-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-12" />)}</div>
                ) : sessions.map((s, i) => (
                  <Link key={s.id} href={`/sessions/${s.id}`} className={`flex items-center gap-3 px-4 py-3 transition hover:bg-black/[0.02] ${i ? "border-t border-line" : ""}`}>
                    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${s.type === "lecture" ? "bg-accent-soft text-accent" : "bg-due-soft text-due"}`}>
                      {s.type === "lecture" ? <BookOpen size={15} /> : <Lightbulb size={15} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-medium">{s.title}</div>
                      <div className="truncate text-[12px] text-muted">
                        {fmtSessionDate(s.createdAt)} · {s.durationMs ? fmtDuration(s.durationMs) : s.sample ? "sample" : "typed"} · {s.status === "ready" ? `${s.memoryCount} memories` : STATUS_LABEL[s.status]}
                      </div>
                    </div>
                    {s.sample && <span className="rounded-full bg-ask-soft px-1.5 py-0.5 text-[10.5px] font-medium text-ask">Sample</span>}
                    <ChevronRight size={15} className="text-faint" />
                  </Link>
                ))}
              </div>
              {!hasRealData && sessions && sessions.length > 0 && (
                <p className="mt-2 text-[12px] leading-relaxed text-faint">Sample sessions are hand-written demo data, clearly marked. Your own recordings appear here too.</p>
              )}
            </div>

            <div>
              <h2 className="text-[15px] font-semibold tracking-tight">Try asking</h2>
              <div className="mt-3 flex flex-col gap-1.5">
                {SUGGESTED.map((q) => (
                  <button key={q} onClick={() => router.push(`/ask?q=${encodeURIComponent(q)}`)} className="group flex items-center justify-between rounded-xl bg-card px-3.5 py-2.5 text-left text-[13.5px] ring-1 ring-line transition hover:ring-line-strong">
                    {q} <ArrowRight size={14} className="text-faint transition group-hover:translate-x-0.5 group-hover:text-ink" />
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-paper via-paper/95 to-transparent px-4 pb-4 pt-10 md:left-60 md:px-10 md:pb-6">
        <div className="mx-auto max-w-3xl">
          <AskBar onAsk={(q) => router.push(`/ask?q=${encodeURIComponent(q)}`)} />
        </div>
      </div>
    </div>
  );
}
