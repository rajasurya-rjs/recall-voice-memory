"use client";

import { useState } from "react";
import { ArrowUp } from "lucide-react";
import { VoiceButton } from "./VoiceButton";

export function AskBar({ onAsk, initial = "", autoFocus = false, busy = false, placeholder = "Ask Recall anything — hold your Wispr Flow key and speak" }: {
  onAsk: (q: string) => void; initial?: string; autoFocus?: boolean; busy?: boolean; placeholder?: string;
}) {
  const [q, setQ] = useState(initial);

  function submit(text: string) {
    if (!text.trim() || busy) return;
    onAsk(text.trim());
    setQ("");
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); submit(q); }}
      className="flex items-center gap-2 rounded-2xl bg-card p-1.5 pl-4 shadow-[0_8px_30px_-12px_rgba(27,26,23,0.25)] ring-1 ring-line focus-within:ring-ink/30"
    >
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label="Ask Recall"
        className="min-w-0 flex-1 bg-transparent py-2 text-[15px] outline-none placeholder:text-faint"
      />
      {/* A spoken question is asked straight away: one utterance, no extra tap. */}
      <VoiceButton onPartial={setQ} onText={(t) => { setQ(t); submit(t); }} />
      <button type="submit" disabled={!q.trim() || busy} aria-label="Ask" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink text-paper transition disabled:opacity-30">
        <ArrowUp size={17} />
      </button>
    </form>
  );
}
