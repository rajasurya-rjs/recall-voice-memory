// Browser-side audio prep for the Wispr Flow API, which takes base64 16 kHz PCM16 WAV
// (max 6 minutes per request). Long recordings are cut at quiet moments into short
// chunks; each chunk's start time becomes the receipt timestamp for its text.

const RATE = 16000;

export interface WavChunk {
  startMs: number;
  endMs: number;
  base64: string;
}

async function decodeTo16kMono(blob: Blob): Promise<Float32Array> {
  const buf = await blob.arrayBuffer();
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(buf.slice(0));
  } finally {
    ctx.close().catch(() => {});
  }
  const frames = Math.max(1, Math.ceil(decoded.duration * RATE));
  const off = new OfflineAudioContext(1, frames, RATE);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination); // downmixes to mono
  src.start();
  const rendered = await off.startRendering();
  return rendered.getChannelData(0);
}

function encodeWav(samples: Float32Array): ArrayBuffer {
  const out = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(out);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return out;
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Index of the quietest 50 ms window in [from, to) — a natural pause to cut at. */
function quietestCut(s: Float32Array, from: number, to: number): number {
  const win = RATE / 20;
  let best = to, bestE = Infinity;
  for (let i = Math.max(0, from); i + win <= Math.min(s.length, to); i += win / 2) {
    let e = 0;
    for (let j = i; j < i + win; j++) e += s[j] * s[j];
    if (e < bestE) { bestE = e; best = i + win / 2; }
  }
  return Math.round(best);
}

/** Whole recording as one WAV (for short utterances: questions, quick captures). */
export async function blobToWavBase64(blob: Blob): Promise<string> {
  return toBase64(encodeWav(await decodeTo16kMono(blob)));
}

/** Recording split into ~targetSec chunks, cut at the quietest point near each boundary. */
export async function blobToWavChunks(blob: Blob, targetSec = 20): Promise<WavChunk[]> {
  const s = await decodeTo16kMono(blob);
  const chunks: WavChunk[] = [];
  const target = targetSec * RATE;
  let start = 0;
  while (start < s.length) {
    let end = start + target;
    if (end >= s.length - RATE * 3) end = s.length; // don't leave a tiny tail
    else end = quietestCut(s, end - RATE * 3, end + RATE * 2);
    const piece = s.subarray(start, end);
    chunks.push({ startMs: Math.round((start / RATE) * 1000), endMs: Math.round((end / RATE) * 1000), base64: toBase64(encodeWav(piece)) });
    start = end;
  }
  return chunks;
}
