"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Home, MessageSquareText, Mic, Sparkles, Waves } from "lucide-react";
import type { SessionType } from "@/lib/types";
import type { Status } from "./client-types";
import { Recorder } from "./Recorder";

interface Toast { id: number; text: string; tone: "default" | "success" | "error" }

interface Ctx {
  status: Status | null;
  version: number;
  bump: () => void;
  startSession: (type: SessionType, course?: string) => void;
  captureText: (text: string) => Promise<void>;
  toast: (text: string, tone?: Toast["tone"]) => void;
  recording: boolean;
}

const RecallCtx = createContext<Ctx | null>(null);
export function useRecall(): Ctx {
  const c = useContext(RecallCtx);
  if (!c) throw new Error("useRecall outside provider");
  return c;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [rec, setRec] = useState<{ type: SessionType; course?: string; key: number } | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    fetch("/api/status").then((r) => r.json()).then(setStatus).catch(() => setStatus(null));
  }, []);

  const toast = useCallback((text: string, tone: Toast["tone"] = "default") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const captureText = useCallback(async (text: string) => {
    const res = await fetch("/api/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "thought" }) });
    const { session } = await res.json();
    const fd = new FormData();
    fd.set("manualText", text);
    const out = await fetch(`/api/sessions/${session.id}/process`, { method: "POST", body: fd }).then((r) => r.json());
    const n = (out.memories ?? []).length;
    toast(n ? `Captured · ${n} thing${n === 1 ? "" : "s"} worth remembering` : "Captured · nothing actionable found", "success");
    setVersion((v) => v + 1);
  }, [toast]);

  const value = useMemo<Ctx>(() => ({
    status,
    version,
    bump,
    toast,
    captureText,
    recording: rec !== null,
    startSession: (type, course) => setRec({ type, course, key: Date.now() }),
  }), [status, version, bump, toast, captureText, rec]);

  const nav = [
    { href: "/", label: "Home", icon: Home },
    { href: "/ask", label: "Ask Recall", icon: MessageSquareText },
  ];

  return (
    <RecallCtx.Provider value={value}>
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-paper px-4 py-6 md:flex">
          <Link href="/" className="flex items-center gap-2 px-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-paper"><Waves size={15} strokeWidth={2.2} /></span>
            <span className="text-[17px] font-semibold tracking-tight">Recall</span>
          </Link>
          <nav className="mt-8 flex flex-col gap-0.5">
            {nav.map((n) => {
              const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
              const Icon = n.icon;
              return (
                <Link key={n.href} href={n.href} className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px] transition-colors ${active ? "bg-card font-medium text-ink shadow-[0_1px_0_rgba(0,0,0,0.04)] ring-1 ring-line" : "text-muted hover:bg-black/[0.03] hover:text-ink"}`}>
                  <Icon size={16} />
                  {n.label}
                </Link>
              );
            })}
          </nav>
          <div className="mt-6 flex flex-col gap-2 px-1">
            <button onClick={() => value.startSession("lecture")} className="flex items-center justify-center gap-2 rounded-lg bg-ink px-3 py-2.5 text-[13.5px] font-medium text-paper transition hover:bg-black active:scale-[0.98]">
              <Mic size={15} /> Start a session
            </button>
          </div>
          <div className="mt-auto space-y-2 px-1 text-[11.5px] leading-relaxed text-faint">
            <StatusRow ok={!!status?.llm} label={status?.llm === "claude" ? `AI: Claude (${status.model})` : status?.llm === "groq" ? `AI: Groq (${status.model})` : "AI: offline rules (no API key)"} />
            <StatusRow ok label={status?.voice === "wispr" ? "Voice: Wispr Flow API (memory-aware)" : status?.voice === "sarvam" ? "Voice: Sarvam AI saaras:v4 (memory-aware)" : "Voice: Wispr Flow app dictation in every box"} />
            <StatusRow ok={!!status?.stt || !!status?.voice} label={status?.voice ? `Recordings: transcribed by ${status.voice === "wispr" ? "Wispr Flow" : "Sarvam AI"}` : status?.stt === "deepgram" ? "Speech-to-text: Deepgram Nova-3" : status?.stt === "groq" ? "Speech-to-text: Groq Whisper large v3" : "Speech-to-text: browser captions"} />
            <p className="pt-1">Local demo mode · single user · data stays on this machine.</p>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-paper/90 px-4 py-3 backdrop-blur md:hidden">
            <Link href="/" className="flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-paper"><Waves size={15} /></span>
              <span className="text-[16px] font-semibold tracking-tight">Recall</span>
            </Link>
            <div className="flex items-center gap-1">
              <Link href="/ask" className="rounded-lg p-2 text-muted hover:text-ink" aria-label="Ask Recall"><Sparkles size={18} /></Link>
              <button onClick={() => value.startSession("lecture")} className="flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-[13px] font-medium text-paper"><Mic size={14} /> Record</button>
            </div>
          </header>
          <main className="flex-1">{children}</main>
        </div>
      </div>

      {rec && (
        <Recorder
          key={rec.key}
          initialType={rec.type}
          initialCourse={rec.course}
          sttConfigured={!!status?.stt || !!status?.voice}
          voice={status?.voice ?? null}
          onClose={(changed) => { setRec(null); if (changed) bump(); }}
          toast={toast}
        />
      )}

      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-8">
        {toasts.map((t) => (
          <div key={t.id} className={`rise pointer-events-auto rounded-full px-4 py-2 text-[13px] shadow-lg ring-1 ${t.tone === "error" ? "bg-rec text-white ring-rec" : t.tone === "success" ? "bg-ink text-paper ring-ink" : "bg-card text-ink ring-line"}`}>
            {t.text}
          </div>
        ))}
      </div>
    </RecallCtx.Provider>
  );
}

function StatusRow({ ok, label }: { ok?: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`h-1.5 w-1.5 rounded-full ${ok ? "bg-accent" : "bg-due"}`} />
      <span>{label}</span>
    </div>
  );
}
