"use client";

import { useRef, useState } from "react";
import { ArrowUp, Mic, MicOff } from "lucide-react";

type SR = {
  continuous: boolean; interimResults: boolean; lang: string; start: () => void; stop: () => void;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
};

export function AskBar({ onAsk, initial = "", autoFocus = false, busy = false, placeholder = "Ask Recall anything — what's due, what you promised, what sir said…" }: {
  onAsk: (q: string) => void; initial?: string; autoFocus?: boolean; busy?: boolean; placeholder?: string;
}) {
  const [q, setQ] = useState(initial);
  const [listening, setListening] = useState(false);
  const srRef = useRef<SR | null>(null);

  function voice() {
    const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const SRC = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SRC) { alert("Voice questions need Chrome, Edge or Safari. You can also dictate with Wispr Flow into this box."); return; }
    if (listening) { srRef.current?.stop(); return; }
    const sr = new SRC();
    sr.lang = "en-IN";
    sr.interimResults = true;
    sr.continuous = false;
    sr.onresult = (e) => setQ(Array.from(e.results).map((r) => r[0].transcript).join(" "));
    sr.onend = () => setListening(false);
    sr.onerror = () => setListening(false);
    srRef.current = sr;
    setListening(true);
    sr.start();
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (q.trim() && !busy) onAsk(q.trim()); }}
      className="flex items-center gap-2 rounded-2xl bg-card p-1.5 pl-4 shadow-[0_8px_30px_-12px_rgba(27,26,23,0.25)] ring-1 ring-line focus-within:ring-ink/30"
    >
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus={autoFocus}
        placeholder={listening ? "Listening…" : placeholder}
        aria-label="Ask Recall"
        className="min-w-0 flex-1 bg-transparent py-2 text-[15px] outline-none placeholder:text-faint"
      />
      <button type="button" onClick={voice} title="Ask by voice" aria-label="Ask by voice" className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl transition ${listening ? "bg-rec text-white" : "text-muted hover:bg-black/5 hover:text-ink"}`}>
        {listening ? <MicOff size={17} /> : <Mic size={17} />}
      </button>
      <button type="submit" disabled={!q.trim() || busy} aria-label="Ask" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink text-paper transition disabled:opacity-30">
        <ArrowUp size={17} />
      </button>
    </form>
  );
}
