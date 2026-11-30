import type { MemoryType } from "./types";

export function fmtDue(iso: string | null): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d, 12);
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const diff = Math.round((date.getTime() - today.getTime()) / 864e5);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  const wd = date.toLocaleDateString("en-IN", { weekday: "short" });
  const dm = date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  if (diff > 1 && diff < 7) return `${wd}, ${dm}`;
  if (diff < 0) return `Overdue · ${dm}`;
  return `${wd}, ${dm}`;
}

export function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d, 12);
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return Math.round((date.getTime() - today.getTime()) / 864e5);
}

export function fmtSessionDate(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return `Today · ${time}`;
  if (d.toDateString() === y.toDateString()) return `Yesterday · ${time}`;
  return `${d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })} · ${time}`;
}

export function fmtClock(ms: number | null): string {
  if (ms == null || !Number.isFinite(ms)) return "";
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export function fmtDuration(ms: number): string {
  if (!ms) return "—";
  const min = Math.round(ms / 60000);
  if (min < 1) return `${Math.max(1, Math.round(ms / 1000))} sec`;
  return `${min} min`;
}

export const TYPE_LABEL: Record<MemoryType, string> = {
  deadline: "Due",
  commitment: "You promised",
  question: "To ask",
  instruction: "Instruction",
  fact: "Key point",
  idea: "Idea",
  decision: "Decision",
};
