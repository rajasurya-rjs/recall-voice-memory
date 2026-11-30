// Deterministic resolution of spoken time expressions against the session date.
// The LLM never decides a date on its own: we only accept a date derived from
// words that actually appear in the quote.

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

export function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(d: Date, n: number): Date {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
}

/** Returns the phrase found and the resolved YYYY-MM-DD, or null. */
export function resolveDue(text: string, sessionDateIso: string): { dueText: string; dueAt: string } | null {
  const t = text.toLowerCase();
  const base = new Date(sessionDateIso);
  base.setHours(12, 0, 0, 0);

  let m = t.match(/\b(today|tonight|aaj(?: raat)?)\b/);
  if (m) return { dueText: m[1], dueAt: isoDate(base) };

  m = t.match(/\b(day after tomorrow|parso)\b/);
  if (m) return { dueText: m[1], dueAt: isoDate(addDays(base, 2)) };

  // "kal" is ambiguous in Hindi; in an obligation it means tomorrow.
  m = t.match(/\b(tomorrow|kal)\b/);
  if (m) return { dueText: m[1], dueAt: isoDate(addDays(base, 1)) };

  m = t.match(/\b(next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (m) {
    const target = DAYS.indexOf(m[2]);
    let diff = (target - base.getDay() + 7) % 7;
    if (diff === 0) diff = 7; // "Friday" said on a Friday means next Friday
    if (m[1] && diff < 7) diff += 7;
    return { dueText: m[0].trim(), dueAt: isoDate(addDays(base, diff)) };
  }

  const a = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(january|february|march|april|may|june|july|august|september|october|november|december)\b/);
  const b = t.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (a || b) {
    const day = Number(a ? a[1] : b![2]);
    const month = MONTHS.indexOf(a ? a[2] : b![1]);
    const d = new Date(base.getFullYear(), month, day, 12);
    if (d < addDays(base, -1)) d.setFullYear(d.getFullYear() + 1);
    return { dueText: (a ?? b)![0], dueAt: isoDate(d) };
  }

  m = t.match(/\bthe\s+(\d{1,2})(?:st|nd|rd|th)\b/);
  if (m) {
    const day = Number(m[1]);
    let d = new Date(base.getFullYear(), base.getMonth(), day, 12);
    if (d < base) d = new Date(base.getFullYear(), base.getMonth() + 1, day, 12);
    return { dueText: m[0], dueAt: isoDate(d) };
  }

  m = t.match(/\b(next week|agle hafte)\b/);
  if (m) return { dueText: m[1], dueAt: isoDate(addDays(base, 7)) };

  return null;
}
