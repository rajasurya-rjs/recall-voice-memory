"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Check, Circle, Lightbulb, Loader2, Pause, Play, Square, Star, Trash2, X } from "lucide-react";
import type { Memory, Session, SessionStatus, SessionType } from "@/lib/types";
import { fmtClock, fmtDue, TYPE_LABEL } from "@/lib/format";
import { SAMPLE_LECTURE_TEXT } from "@/lib/seed";
import { blobToWavChunks } from "@/lib/wav";

type Phase = "setup" | "recording" | "processing" | "needs_transcript" | "done" | "error";

interface BrowserSeg { text: string; startMs: number; endMs: number; confidence: number | null }

const STEPS: { key: SessionStatus[]; label: string }[] = [
  { key: ["uploading"], label: "Uploading audio" },
  { key: ["transcribing"], label: "Transcribing" },
  { key: ["extracting"], label: "Finding what matters" },
  { key: ["organizing"], label: "Organizing memories" },
  { key: ["ready"], label: "Ready" },
];

// Minimal typing for the Web Speech API (Chrome/Edge/Safari prefixed).
type SR = {
  continuous: boolean; interimResults: boolean; lang: string;
  start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string; confidence: number } }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
};
function getSR(): (new () => SR) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function Recorder({
  initialType, initialCourse, sttConfigured, voice, onClose, toast,
}: {
  initialType: SessionType; initialCourse?: string; sttConfigured: boolean; voice: "wispr" | "sarvam" | null;
  onClose: (changed: boolean) => void; toast: (t: string, tone?: "default" | "success" | "error") => void;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("setup");
  const [type, setType] = useState<SessionType>(initialType);
  const [course, setCourse] = useState(initialCourse ?? "");
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [marks, setMarks] = useState<number[]>([]);
  const [captions, setCaptions] = useState<string[]>([]);
  const [interim, setInterim] = useState("");
  const [status, setStatus] = useState<SessionStatus>("uploading");
  const [session, setSession] = useState<Session | null>(null);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const [usingCaptions, setUsingCaptions] = useState(false);
  const [chunkProgress, setChunkProgress] = useState<string | null>(null);
  const voiceName = voice ? ({ wispr: "Wispr Flow", sarvam: "Sarvam AI" })[voice] : null;

  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const srRef = useRef<SR | null>(null);
  const segsRef = useRef<BrowserSeg[]>([]);
  const segStartRef = useRef<number | null>(null);
  const clockRef = useRef({ startedAt: 0, pausedTotal: 0, pausedAt: 0 });
  const activeRef = useRef(false);
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);
  const sessionIdRef = useRef<string | null>(null);

  const now = useCallback(() => {
    const c = clockRef.current;
    if (!c.startedAt) return 0;
    const pausedNow = c.pausedAt ? Date.now() - c.pausedAt : 0;
    return Date.now() - c.startedAt - c.pausedTotal - pausedNow;
  }, []);

  // Tab title shows the recording state from anywhere.
  useEffect(() => {
    if (phase !== "recording") return;
    const original = document.title;
    const t = setInterval(() => {
      setElapsed(now());
      document.title = `${paused ? "❚❚" : "●"} ${fmtClock(now())} · Recall`;
    }, 250);
    return () => { clearInterval(t); document.title = original; };
  }, [phase, paused, now]);

  const cleanup = useCallback(() => {
    activeRef.current = false;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    try { srRef.current?.abort(); } catch {}
    srRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
    wakeRef.current?.release().catch(() => {});
    wakeRef.current = null;
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const startCaptions = useCallback(() => {
    const SRC = getSR();
    if (!SRC || sttConfigured) return;
    const sr = new SRC();
    sr.continuous = true;
    sr.interimResults = true;
    sr.lang = "en-IN";
    sr.onresult = (e) => {
      let inter = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (segStartRef.current == null) segStartRef.current = Math.max(0, now() - 1500);
        if (r.isFinal) {
          const text = r[0].transcript.trim();
          if (text) {
            segsRef.current.push({ text, startMs: segStartRef.current ?? now(), endMs: now(), confidence: r[0].confidence || null });
            setCaptions((c) => [...c.slice(-3), text]);
          }
          segStartRef.current = null;
        } else inter += r[0].transcript;
      }
      setInterim(inter);
    };
    sr.onerror = (e) => { if (e.error === "not-allowed") setUsingCaptions(false); };
    sr.onend = () => {
      // Chrome ends recognition after silence; keep it alive while recording.
      if (activeRef.current && srRef.current === sr && recRef.current?.state === "recording") {
        try { sr.start(); } catch {}
      }
    };
    try { sr.start(); srRef.current = sr; setUsingCaptions(true); } catch {}
  }, [now, sttConfigured]);

  const drawMeter = useCallback((analyser: AnalyserNode) => {
    const data = new Uint8Array(analyser.fftSize);
    const bars = 48;
    const levels = new Array(bars).fill(0.04);
    let frame = 0;
    const draw = () => {
      if (!activeRef.current) return;
      const canvas = canvasRef.current;
      // The canvas mounts with the recording view; keep looping until it exists.
      if (!canvas) { rafRef.current = requestAnimationFrame(draw); return; }
      const g = canvas.getContext("2d")!;
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v; }
      const rms = Math.min(1, Math.sqrt(sum / data.length) * 4.5);
      if (frame++ % 3 === 0) { levels.shift(); levels.push(recRef.current?.state === "paused" ? 0.04 : Math.max(0.04, rms)); }
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== w * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const bw = w / bars;
      levels.forEach((lv, i) => {
        const bh = Math.max(3, lv * h);
        g.fillStyle = i > bars - 6 ? "#d93a2b" : `rgba(27,26,23,${0.18 + lv * 0.6})`;
        const x = i * bw + bw * 0.25;
        const y = (h - bh) / 2;
        g.beginPath();
        g.roundRect(x, y, bw * 0.5, bh, 2);
        g.fill();
      });
      rafRef.current = requestAnimationFrame(draw);
    };
    draw();
  }, []);

  async function begin() {
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    } catch (e) {
      const name = (e as DOMException).name;
      setError(name === "NotAllowedError"
        ? "Microphone access was blocked. Allow it from the address bar (site settings), then try again."
        : name === "NotFoundError" ? "No microphone was found on this device." : `Couldn't start the microphone (${name}).`);
      return;
    }
    const res = await fetch("/api/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, course }) });
    if (!res.ok) { stream.getTracks().forEach((t) => t.stop()); setError("Couldn't create the session. Is the server running?"); return; }
    const { session: s } = await res.json();
    sessionIdRef.current = s.id;
    setSession(s);
    streamRef.current = stream;
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
    chunksRef.current = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data); };
    rec.start(1000);
    recRef.current = rec;
    clockRef.current = { startedAt: Date.now(), pausedTotal: 0, pausedAt: 0 };
    activeRef.current = true;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ac = new AC();
      const src = ac.createMediaStreamSource(stream);
      const analyser = ac.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      ctxRef.current = ac;
      requestAnimationFrame(() => drawMeter(analyser));
    } catch {}
    try {
      const nav = navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
      wakeRef.current = (await nav.wakeLock?.request("screen")) ?? null;
    } catch {}
    startCaptions();
    setPhase("recording");
  }

  function togglePause() {
    const rec = recRef.current;
    if (!rec) return;
    const c = clockRef.current;
    if (rec.state === "recording") {
      rec.pause();
      c.pausedAt = Date.now();
      try { srRef.current?.stop(); } catch {}
      setPaused(true);
    } else if (rec.state === "paused") {
      rec.resume();
      c.pausedTotal += Date.now() - c.pausedAt;
      c.pausedAt = 0;
      try { srRef.current?.start(); } catch {}
      setPaused(false);
    }
  }

  function mark() {
    const t = now();
    setMarks((m) => [...m, t]);
    try { navigator.vibrate?.(30); } catch {}
    toast(`Marked ${fmtClock(t)}`);
  }

  async function poll(id: string, stop: { done: boolean }) {
    while (!stop.done) {
      await new Promise((r) => setTimeout(r, 600));
      try {
        const d = await fetch(`/api/sessions/${id}`).then((r) => r.json());
        if (d.session?.status && !stop.done) setStatus(d.session.status);
      } catch {}
    }
  }

  async function submit(form: FormData, id: string) {
    setPhase("processing");
    setStatus("uploading");
    const stop = { done: false };
    poll(id, stop);
    try {
      const res = await fetch(`/api/sessions/${id}/process`, { method: "POST", body: form });
      const out = await res.json();
      stop.done = true;
      if (!res.ok) throw new Error(out.error ?? "Processing failed");
      setSession(out.session);
      setMemories(out.memories ?? []);
      setStatus(out.session.status);
      if (out.session.status === "needs_transcript") setPhase("needs_transcript");
      else if (out.session.status === "failed") { setError(out.session.error ?? "Processing failed"); setPhase("error"); }
      else setPhase("done");
    } catch (e) {
      stop.done = true;
      setError((e as Error).message);
      setPhase("error");
    }
  }

  async function finish() {
    const rec = recRef.current;
    const id = sessionIdRef.current;
    if (!rec || !id) return;
    const durationMs = now();
    // Flush the last interim caption as a segment.
    if (interim.trim()) segsRef.current.push({ text: interim.trim(), startMs: segStartRef.current ?? durationMs, endMs: durationMs, confidence: null });
    const blob: Blob = await new Promise((resolve) => {
      rec.onstop = () => resolve(new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" }));
      if (rec.state !== "inactive") rec.stop(); else resolve(new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" }));
    });
    cleanup();
    const fd = new FormData();
    fd.set("audio", blob, "session");
    fd.set("durationMs", String(Math.round(durationMs)));
    fd.set("marks", JSON.stringify(marks));
    fd.set("browserSegments", JSON.stringify(segsRef.current));
    if (voice) {
      fd.set("chunkSegments", JSON.stringify(await transcribeInParts(blob)));
      fd.set("chunkProvider", voice);
    }
    await submit(fd, id);
  }

  /** Send the recording to the voice provider in ~20 s parts; timestamps are offset by each part's start. */
  async function transcribeInParts(blob: Blob): Promise<BrowserSeg[]> {
    setPhase("processing");
    setStatus("transcribing");
    const segs: BrowserSeg[] = [];
    try {
      const chunks = await blobToWavChunks(blob, 20);
      let failed = 0;
      for (let i = 0; i < chunks.length; i++) {
        setChunkProgress(`${voiceName} · part ${i + 1} of ${chunks.length}`);
        const c = chunks[i];
        try {
          const res = await fetch("/api/voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ audio: c.base64 }) });
          const out = await res.json();
          if (!res.ok) throw new Error(out.error);
          const parts: { text: string; start: number; end: number }[] = out.segments ?? [];
          if (parts.length) for (const p of parts) segs.push({ text: p.text.trim(), startMs: c.startMs + Math.round(p.start * 1000), endMs: c.startMs + Math.round(p.end * 1000), confidence: null });
          else if (out.text) segs.push({ text: out.text, startMs: c.startMs, endMs: c.endMs, confidence: null });
        } catch (e) {
          failed++;
          console.warn("[recall] voice part failed:", (e as Error).message);
        }
      }
      if (failed) toast(failed === chunks.length ? `${voiceName} couldn't transcribe this — using the fallback` : `${failed} part(s) couldn't be transcribed by ${voiceName}`, "error");
    } catch (e) {
      toast(`Couldn't prepare audio for ${voiceName}: ${(e as Error).message}`, "error");
    }
    setChunkProgress(null);
    return segs;
  }

  async function discard() {
    if (phase === "recording" && !confirm("Discard this recording? Nothing will be saved.")) return;
    try { recRef.current?.stop(); } catch {}
    cleanup();
    if (sessionIdRef.current) await fetch(`/api/sessions/${sessionIdRef.current}`, { method: "DELETE" }).catch(() => {});
    toast("Recording discarded");
    onClose(true);
  }

  async function submitManual() {
    const id = sessionIdRef.current;
    if (!id || !manual.trim()) return;
    const fd = new FormData();
    fd.set("manualText", manual);
    await submit(fd, id);
  }

  const stepIndex = Math.max(0, STEPS.findIndex((s) => s.key.includes(status)));
  const loops = memories.filter((m) => ["deadline", "commitment", "question", "instruction"].includes(m.type));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 backdrop-blur-[2px] md:items-center" role="dialog" aria-modal="true">
      <div className="rise relative flex max-h-[100dvh] w-full max-w-xl flex-col overflow-y-auto rounded-t-3xl bg-card shadow-2xl ring-1 ring-line md:rounded-3xl">
        {phase === "setup" && (
          <div className="p-6 md:p-8">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-serif text-[28px] leading-tight tracking-tight">Start a session</h2>
                <p className="mt-1 text-[14px] text-muted">Recall only listens while you&apos;re recording. You stop it.</p>
              </div>
              <button onClick={() => onClose(false)} className="rounded-full p-2 text-muted hover:bg-black/5" aria-label="Close"><X size={18} /></button>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3">
              {([["lecture", "Lecture", "Class, lab or tutorial", BookOpen], ["thought", "Thought", "Ideas, to-dos, promises", Lightbulb]] as const).map(([k, label, sub, Icon]) => (
                <button key={k} onClick={() => setType(k)} className={`rounded-2xl p-4 text-left ring-1 transition ${type === k ? "bg-ink text-paper ring-ink" : "bg-paper ring-line hover:ring-line-strong"}`}>
                  <Icon size={18} />
                  <div className="mt-3 text-[15px] font-medium">{label}</div>
                  <div className={`text-[12.5px] ${type === k ? "text-paper/70" : "text-muted"}`}>{sub}</div>
                </button>
              ))}
            </div>
            {type === "lecture" && (
              <label className="mt-4 block">
                <span className="text-[12.5px] font-medium text-muted">Course (optional)</span>
                <input value={course} onChange={(e) => setCourse(e.target.value)} placeholder="e.g. Database Management Systems" className="mt-1.5 w-full rounded-xl border border-line bg-paper px-3.5 py-2.5 text-[14px] outline-none transition focus:border-ink/40 focus:bg-card" />
              </label>
            )}
            {error && <p className="mt-4 rounded-xl bg-rec-soft px-3.5 py-2.5 text-[13px] text-rec">{error}</p>}
            <button onClick={begin} className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-rec px-4 py-3.5 text-[15px] font-medium text-white transition hover:brightness-105 active:scale-[0.99]">
              <Circle size={14} fill="currentColor" /> Start recording
            </button>
            <p className="mt-3 text-center text-[12px] text-faint">Record lectures only where your college permits, and never record people without their consent.</p>
          </div>
        )}

        {phase === "recording" && (
          <div className="flex flex-col p-6 md:p-8">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className={`h-2.5 w-2.5 rounded-full bg-rec ${paused ? "" : "pulse-dot"}`} />
                <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-rec">{paused ? "Paused" : "Recording"}</span>
                <span className="text-[13px] text-muted">· {type === "lecture" ? (course || "Lecture") : "Thought"}</span>
              </div>
              <button onClick={discard} className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12.5px] text-muted hover:bg-black/5 hover:text-ink"><Trash2 size={14} /> Discard</button>
            </div>
            <div className="mt-8 text-center font-mono text-[56px] font-light tabular-nums tracking-tight md:text-[64px]">{fmtClock(elapsed)}</div>
            <canvas ref={canvasRef} className="mx-auto mt-4 h-16 w-full max-w-md" aria-hidden />
            <div className="mt-6 min-h-[72px] rounded-2xl bg-paper px-4 py-3 text-[14px] leading-relaxed ring-1 ring-line">
              {usingCaptions ? (
                <>
                  <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-faint">Live captions · browser speech recognition</div>
                  {captions.length === 0 && !interim ? <span className="text-faint">Listening…</span> : (
                    <p><span className="text-muted">{captions.slice(-2).join(" ")}</span> <span className="text-ink">{interim}</span></p>
                  )}
                </>
              ) : (
                <p className="text-muted">{voice ? `Audio is being captured. ${voiceName} transcribes it when you stop.` : sttConfigured ? "Audio is being captured. Transcription starts when you stop." : "Audio is being captured. Live captions aren't available in this browser, so you can add a transcript after stopping."}</p>
              )}
            </div>
            {marks.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{marks.map((m) => <span key={m} className="rounded-full bg-due-soft px-2 py-0.5 text-[11.5px] text-due">★ {fmtClock(m)}</span>)}</div>}
            <div className="mt-8 grid grid-cols-3 items-center gap-3">
              <button onClick={togglePause} className="flex flex-col items-center gap-1.5 text-[12.5px] text-muted hover:text-ink">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-paper ring-1 ring-line">{paused ? <Play size={18} /> : <Pause size={18} />}</span>
                {paused ? "Resume" : "Pause"}
              </button>
              <button onClick={finish} className="flex flex-col items-center gap-1.5 text-[12.5px] font-medium text-ink">
                <span className="grid h-[72px] w-[72px] place-items-center rounded-full bg-rec text-white shadow-[0_8px_24px_-8px_rgba(217,58,43,0.6)] transition hover:brightness-105 active:scale-95"><Square size={22} fill="currentColor" /></span>
                Stop
              </button>
              <button onClick={mark} className="flex flex-col items-center gap-1.5 text-[12.5px] text-muted hover:text-ink">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-paper ring-1 ring-line"><Star size={18} /></span>
                Mark
              </button>
            </div>
          </div>
        )}

        {phase === "processing" && (
          <div className="p-6 md:p-8">
            <h2 className="font-serif text-[26px] tracking-tight">Remembering what matters…</h2>
            <p className="mt-1 text-[14px] text-muted">This usually takes a few seconds.</p>
            <ol className="mt-6 space-y-3">
              {STEPS.map((s, i) => {
                const state = i < stepIndex ? "done" : i === stepIndex ? "active" : "todo";
                return (
                  <li key={s.label} className="flex items-center gap-3 text-[14.5px]">
                    <span className={`grid h-6 w-6 place-items-center rounded-full ${state === "done" ? "bg-accent text-white" : state === "active" ? "bg-ink text-paper" : "bg-paper text-faint ring-1 ring-line"}`}>
                      {state === "done" ? <Check size={13} /> : state === "active" ? <Loader2 size={13} className="animate-spin" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
                    </span>
                    <span className={state === "todo" ? "text-faint" : "text-ink"}>{s.label}{s.label === "Transcribing" && voice && <span className="ml-2 text-[12.5px] text-muted">{chunkProgress ?? `with ${voiceName}`}</span>}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {phase === "needs_transcript" && (
          <div className="p-6 md:p-8">
            <h2 className="font-serif text-[26px] tracking-tight">Add a transcript</h2>
            <p className="mt-1 text-[14px] leading-relaxed text-muted">
              {session?.error ?? (sttConfigured ? "No speech was detected." : "No speech-to-text key is configured and no live captions were captured.")} Your audio is saved. Type or dictate what was said (Wispr Flow works here), or use the demo transcript.
            </p>
            <textarea value={manual} onChange={(e) => setManual(e.target.value)} rows={6} placeholder="e.g. Assignment four is due next Monday, typed…" className="mt-4 w-full resize-none rounded-2xl border border-line bg-paper px-4 py-3 text-[14px] leading-relaxed outline-none focus:border-ink/40 focus:bg-card" />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button onClick={() => setManual(SAMPLE_LECTURE_TEXT)} className="rounded-full px-3 py-1.5 text-[12.5px] text-muted ring-1 ring-line hover:text-ink">Use demo transcript</button>
              <div className="flex gap-2">
                <button onClick={discard} className="rounded-xl px-3.5 py-2 text-[13.5px] text-muted hover:bg-black/5">Discard</button>
                <button onClick={submitManual} disabled={!manual.trim()} className="rounded-xl bg-ink px-4 py-2 text-[13.5px] font-medium text-paper disabled:opacity-40">Process transcript</button>
              </div>
            </div>
            <p className="mt-3 text-[11.5px] text-faint">Text entered here is labelled as a typed transcript, not as transcribed audio.</p>
          </div>
        )}

        {phase === "done" && session && (
          <div className="p-6 md:p-8">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-accent"><Check size={15} /> Ready</div>
            <h2 className="mt-2 font-serif text-[26px] leading-tight tracking-tight">{loops.length ? `${loops.length} open loop${loops.length === 1 ? "" : "s"} found` : memories.length ? `${memories.length} thing${memories.length === 1 ? "" : "s"} remembered` : session.mergedCount ? "Already in your open loops" : "Nothing actionable found"}</h2>
            {!!session.mergedCount && <p className="mt-1 text-[13px] text-muted">{session.mergedCount} item{session.mergedCount === 1 ? " was" : "s were"} already open from an earlier session, so Recall didn&apos;t duplicate {session.mergedCount === 1 ? "it" : "them"}.</p>}
            <p className="mt-1 text-[13.5px] text-muted">{session.title}</p>
            <ul className="mt-5 space-y-2">
              {memories.slice(0, 6).map((m) => (
                <li key={m.id} className="rounded-xl bg-paper px-3.5 py-2.5 ring-1 ring-line">
                  <div className="flex items-center gap-2 text-[11.5px] font-medium uppercase tracking-wide text-muted">{TYPE_LABEL[m.type]}{m.dueAt && <span className="text-due">· {fmtDue(m.dueAt)}</span>}</div>
                  <div className="mt-0.5 text-[14px]">{m.text}</div>
                </li>
              ))}
            </ul>
            {memories.length === 0 && <p className="mt-4 text-[13.5px] text-muted">The transcript is saved and searchable from Ask Recall.</p>}
            <div className="mt-6 flex gap-2">
              <button onClick={() => onClose(true)} className="flex-1 rounded-xl bg-paper px-4 py-2.5 text-[14px] ring-1 ring-line hover:bg-black/[0.03]">Back to loops</button>
              <button onClick={() => { onClose(true); router.push(`/sessions/${session.id}`); }} className="flex-1 rounded-xl bg-ink px-4 py-2.5 text-[14px] font-medium text-paper">Open session</button>
            </div>
          </div>
        )}

        {phase === "error" && (
          <div className="p-6 md:p-8">
            <h2 className="font-serif text-[26px] tracking-tight">Something went wrong</h2>
            <p className="mt-2 rounded-xl bg-rec-soft px-3.5 py-2.5 text-[13.5px] text-rec">{error}</p>
            <p className="mt-3 text-[13.5px] text-muted">Your audio was kept if it finished uploading. You can retry with a typed transcript.</p>
            <div className="mt-6 flex gap-2">
              <button onClick={() => onClose(true)} className="flex-1 rounded-xl bg-paper px-4 py-2.5 text-[14px] ring-1 ring-line">Close</button>
              <button onClick={() => setPhase("needs_transcript")} className="flex-1 rounded-xl bg-ink px-4 py-2.5 text-[14px] font-medium text-paper">Add transcript</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

