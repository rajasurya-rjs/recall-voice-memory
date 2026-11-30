"use client";

import { useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { useRecall } from "./AppShell";
import { blobToWavBase64 } from "@/lib/wav";

type SR = {
  continuous: boolean; interimResults: boolean; lang: string; start: () => void; stop: () => void;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
};

/**
 * Tap to talk, tap to stop. With a Wispr Flow or Sarvam AI key, the clip is transcribed by that provider
 * using Recall's memory as vocabulary; otherwise the browser's speech recognition is used.
 */
export function VoiceButton({ onText, onPartial, size = 40 }: { onText: (text: string) => void; onPartial?: (text: string) => void; size?: number }) {
  const { status, toast } = useRecall();
  const [state, setState] = useState<"idle" | "listening" | "transcribing">("idle");
  const recRef = useRef<MediaRecorder | null>(null);
  const srRef = useRef<SR | null>(null);
  const voice = status?.voice ?? null;
  const voiceName = voice === "wispr" ? "Wispr Flow" : voice === "sarvam" ? "Sarvam AI" : null;

  async function startProvider() {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    } catch {
      toast("Microphone access is blocked", "error");
      return;
    }
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setState("transcribing");
      try {
        const audio = await blobToWavBase64(new Blob(chunks, { type: rec.mimeType }));
        const res = await fetch("/api/voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ audio }) });
        const out = await res.json();
        if (!res.ok) throw new Error(out.error ?? `${voiceName} request failed`);
        if (out.text) onText(out.text);
        else toast("Didn't catch that. Try again?");
      } catch (e) {
        toast((e as Error).message, "error");
      }
      setState("idle");
    };
    rec.start();
    recRef.current = rec;
    setState("listening");
  }

  function startBrowser() {
    const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const SRC = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SRC) { toast("Voice needs Chrome, Edge or Safari, or dictate here with the Wispr Flow app."); return; }
    const sr = new SRC();
    let text = "";
    sr.lang = "en-IN";
    sr.interimResults = true;
    sr.continuous = false;
    sr.onresult = (e) => { text = Array.from(e.results).map((r) => r[0].transcript).join(" "); onPartial?.(text); };
    sr.onend = () => { setState("idle"); if (text.trim()) onText(text.trim()); };
    sr.onerror = () => setState("idle");
    srRef.current = sr;
    setState("listening");
    sr.start();
  }

  function toggle() {
    if (state === "transcribing") return;
    if (state === "listening") {
      if (recRef.current?.state === "recording") recRef.current.stop();
      srRef.current?.stop();
      return;
    }
    if (voice) startProvider();
    else startBrowser();
  }

  const label = state === "listening" ? "Stop and transcribe" : voiceName ? `Speak (${voiceName})` : "Speak";
  return (
    <button
      type="button"
      onClick={toggle}
      title={label}
      aria-label={label}
      style={{ width: size, height: size }}
      className={`relative grid shrink-0 place-items-center rounded-xl transition ${state === "listening" ? "bg-rec text-white" : state === "transcribing" ? "bg-ink/80 text-paper" : "text-muted hover:bg-black/5 hover:text-ink"}`}
    >
      {state === "listening" ? <Square size={14} fill="currentColor" /> : state === "transcribing" ? <Loader2 size={16} className="animate-spin" /> : <Mic size={17} />}
      {state === "listening" && <span className="pulse-dot absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-rec ring-2 ring-card" />}
    </button>
  );
}
