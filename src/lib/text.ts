const STOP = new Set(
  "a an the is are was were be been to of and or in on at for with by from it this that these those i me my we our you your he she they them his her what which who whom when where why how do does did done can could should would will shall may might must about any some all there here as if then than so not no yes also just very please tell say said says said discuss discussed discussion talk talked mention mentioned ka ki ke ko hai hain tha thi aur se mein me bhi kya".split(" "),
);

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokens(s: string): string[] {
  return normalize(s)
    .split(" ")
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
}

function stem(w: string): string {
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && w.endsWith("es")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

/** Fraction of the quote's words that appear, in order-insensitive form, in the source. */
export function quoteSupport(quote: string, source: string): number {
  const q = normalize(quote).split(" ").filter(Boolean);
  if (q.length === 0) return 0;
  if (normalize(source).includes(normalize(quote))) return 1;
  const src = new Set(normalize(source).split(" "));
  return q.filter((w) => src.has(w)).length / q.length;
}
