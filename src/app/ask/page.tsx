"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Info, Play, SearchX } from "lucide-react";
import { AskBar } from "@/components/AskBar";
import type { AskResult, Citation } from "@/lib/types";
import { fmtClock, fmtSessionDate } from "@/lib/format";

interface Turn { id: number; q: string; result?: AskResult; error?: string }

const SUGGESTED = [
  "What is due this week?",
  "What did we discuss about BCNF?",
  "What should I revise?",
  "What questions do I need to ask?",
  "Did I promise anyone anything?",
  "Which chapters are in the DBMS quiz?",
];

function citeHref(c: Citation): string {
  const p = new URLSearchParams();
  if (c.segmentId) p.set("seg", c.segmentId);
  if (c.kind === "memory") p.set("m", c.id);
  if (c.hasAudio && c.startMs != null) p.set("t", String(c.startMs));
  return `/sessions/${c.sessionId}?${p.toString()}`;
}

function AnswerText({ text, citations }: { text: string; citations: Citation[] }) {
  const router = useRouter();
  return (
    <div className="space-y-1.5 text-[15.5px] leading-relaxed">
      {text.split("\n").filter((l) => l.trim()).map((raw, i) => {
        const bullet = /^\s*(?:[-*•]|\d+[.)])\s+/.test(raw);
        const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").replace(/\*\*/g, "");
        return (
        <p key={i} className={bullet ? "relative pl-4 before:absolute before:left-0 before:top-[0.7em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-faint" : ""}>
          {line.split(/(\[\d+\])/g).map((part, j) => {
            const m = part.match(/^\[(\d+)\]$/);
            if (!m) return <span key={j}>{part}</span>;
            const c = citations.find((x) => x.n === Number(m[1]));
            if (!c) return null;
            return (
              <button key={j} onClick={() => router.push(citeHref(c))} title={`${c.sessionTitle}: “${c.quote}”`} className="mx-0.5 inline-grid h-[19px] min-w-[19px] place-items-center rounded-md bg-ask-soft px-1 align-[2px] text-[11px] font-semibold text-ask transition hover:bg-ask hover:text-white">
                {c.n}
              </button>
            );
          })}
        </p>
        );
      })}
    </div>
  );
}

function Sources({ citations }: { citations: Citation[] }) {
  return (
    <div className="mt-5 grid gap-2 sm:grid-cols-2">
      {citations.map((c) => (
        <Link key={c.n + c.id} href={citeHref(c)} className="group rounded-xl bg-paper p-3 ring-1 ring-line transition hover:bg-card hover:ring-line-strong">
          <div className="flex items-center gap-2 text-[11.5px] text-muted">
            <span className="grid h-[18px] min-w-[18px] place-items-center rounded-md bg-ask-soft px-1 text-[10.5px] font-semibold text-ask">{c.n}</span>
            <span className="truncate font-medium text-ink">{c.sessionTitle}</span>
            {c.sample && <span className="rounded-full bg-ask-soft px-1.5 text-[10px] text-ask">Sample</span>}
            <ArrowUpRight size={13} className="ml-auto shrink-0 text-faint transition group-hover:text-ink" />
          </div>
          <p className="mt-1.5 line-clamp-3 text-[13px] italic leading-snug text-muted">“{c.quote}”</p>
          <div className="mt-1.5 flex items-center gap-1.5 text-[11.5px] text-faint">
            {c.hasAudio && c.startMs != null ? <><Play size={10} fill="currentColor" /> {fmtClock(c.startMs)} ·</> : null}
            {fmtSessionDate(c.sessionDate)}
          </div>
        </Link>
      ))}
    </div>
  );
}

function AskInner() {
  const params = useSearchParams();
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const asked = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  async function ask(q: string) {
    const id = Date.now();
    setTurns((t) => [...t, { id, q }]);
    setBusy(true);
    try {
      const res = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: q }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Ask failed");
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, result: data } : x)));
    } catch (e) {
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, error: (e as Error).message } : x)));
    }
    setBusy(false);
  }

  useEffect(() => {
    const q = params.get("q");
    if (q && asked.current !== q) {
      asked.current = q;
      ask(q);
      router.replace("/ask");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-44 pt-8 md:px-8 md:pt-12">
      <h1 className="font-serif text-[34px] leading-tight tracking-tight md:text-[42px]">Ask Recall</h1>
      <p className="mt-2 text-[15px] text-muted">Questions are answered only from your recorded sessions, across all of them, and every answer shows where it came from.</p>

      {turns.length === 0 && (
        <div className="rise mt-8">
          <div className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">Try</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {SUGGESTED.map((s) => (
              <button key={s} onClick={() => ask(s)} className="rounded-full bg-card px-3.5 py-2 text-[13.5px] ring-1 ring-line transition hover:ring-line-strong">{s}</button>
            ))}
          </div>
          <p className="mt-6 flex items-start gap-2 text-[12.5px] leading-relaxed text-faint"><Info size={14} className="mt-0.5 shrink-0" /> Tap the mic to ask by voice, or hold your Wispr Flow hotkey and speak into the box. Hinglish is fine.</p>
        </div>
      )}

      <div className="mt-8 space-y-8">
        {turns.map((t) => (
          <div key={t.id} className="rise">
            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[15px] text-paper">{t.q}</div>
            </div>
            <div className="mt-3 rounded-2xl bg-card p-5 ring-1 ring-line">
              {!t.result && !t.error && (
                <div className="space-y-2"><div className="skeleton h-4 w-3/4" /><div className="skeleton h-4 w-1/2" /><div className="skeleton mt-4 h-16" /></div>
              )}
              {t.error && <p className="text-[14px] text-rec">Something went wrong: {t.error}</p>}
              {t.result?.notFound && (
                <div className="flex items-start gap-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-paper ring-1 ring-line"><SearchX size={15} className="text-muted" /></span>
                  <div>
                    <p className="text-[15.5px]">I couldn&apos;t find that information in your recorded sessions.</p>
                    <p className="mt-1 text-[13px] text-muted">Recall only answers from what you&apos;ve captured, so it won&apos;t guess.</p>
                  </div>
                </div>
              )}
              {t.result && !t.result.notFound && t.result.answer && <AnswerText text={t.result.answer} citations={t.result.citations} />}
              {t.result && !t.result.notFound && !t.result.answer && (
                <p className="text-[14.5px] text-muted">The AI answer isn&apos;t available right now{t.result.error ? ` (${t.result.error})` : ""}. Here are the matching passages from your sessions:</p>
              )}
              {t.result && t.result.citations.length > 0 && <Sources citations={t.result.citations} />}
              {t.result && (
                <div className="mt-4 border-t border-line pt-3 text-[11.5px] text-faint">
                  {t.result.mode === "claude" || t.result.mode === "groq" ? `Answered by ${t.result.mode === "claude" ? "Claude" : "gpt-oss-120b on Groq"} from your sessions only · citations verified against retrieved sources` : t.result.mode === "offline" ? "Offline mode: extractive answer built only from matched memories (add ANTHROPIC_API_KEY for AI answers)" : "Showing sources only"}
                </div>
              )}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-paper via-paper/95 to-transparent px-4 pb-4 pt-10 md:left-60 md:px-8 md:pb-6">
        <div className="mx-auto max-w-3xl">
          <AskBar onAsk={ask} busy={busy} autoFocus />
        </div>
      </div>
    </div>
  );
}

export default function AskPage() {
  return (
    <Suspense fallback={null}>
      <AskInner />
    </Suspense>
  );
}
