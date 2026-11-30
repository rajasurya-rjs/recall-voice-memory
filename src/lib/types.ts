export type SessionType = "lecture" | "thought";
export type SessionStatus =
  | "recording"
  | "uploading"
  | "transcribing"
  | "extracting"
  | "organizing"
  | "ready"
  | "needs_transcript"
  | "failed";

export type TranscriptSource = "wispr" | "sarvam" | "deepgram" | "groq" | "browser" | "manual" | "sample";

export interface Session {
  id: string;
  title: string;
  type: SessionType;
  course: string | null;
  status: SessionStatus;
  error?: string | null;
  audioFile: string | null; // filename under .data/audio
  audioMime: string | null;
  durationMs: number;
  marksMs: number[];
  transcriptSource: TranscriptSource | null;
  extractor: "claude" | "groq" | "rules" | null;
  mergedCount?: number; // items already present as open loops from earlier sessions
  sample: boolean;
  createdAt: string; // ISO
}

export interface Segment {
  id: string;
  sessionId: string;
  idx: number;
  text: string;
  startMs: number | null; // null = no reliable timestamp
  endMs: number | null;
  confidence: number | null;
}

export const MEMORY_TYPES = [
  "deadline",
  "commitment",
  "question",
  "instruction",
  "fact",
  "idea",
  "decision",
] as const;
export type MemoryType = (typeof MEMORY_TYPES)[number];
export type MemoryStatus = "open" | "done" | "dismissed";

export interface Memory {
  id: string;
  sessionId: string;
  segmentId: string | null;
  type: MemoryType;
  text: string;
  originalText: string;
  quote: string;
  startMs: number | null;
  dueAt: string | null; // YYYY-MM-DD, resolved deterministically from the quote
  dueText: string | null; // as spoken
  confidence: number;
  status: MemoryStatus;
  editedByUser: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DB {
  sessions: Session[];
  segments: Segment[];
  memories: Memory[];
  seeded: boolean;
}

export const LOOP_TYPES: MemoryType[] = ["deadline", "commitment", "question", "instruction"];

export interface Citation {
  n: number;
  kind: "memory" | "segment";
  id: string;
  sessionId: string;
  sessionTitle: string;
  sessionDate: string;
  segmentId: string | null;
  startMs: number | null;
  quote: string;
  hasAudio: boolean;
  sample: boolean;
}

export interface AskResult {
  answer: string | null; // null = not found
  notFound: boolean;
  citations: Citation[];
  mode: "claude" | "groq" | "offline" | "sources-only";
  error?: string;
}
