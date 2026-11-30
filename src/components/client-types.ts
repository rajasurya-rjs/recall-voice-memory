import type { Memory, Session } from "@/lib/types";

export interface LoopItem extends Memory {
  session: { id: string; title: string; type: Session["type"]; course: string | null; createdAt: string; sample: boolean; hasAudio: boolean };
}

export interface SessionListItem extends Session {
  memoryCount: number;
}

export interface Status {
  claude: boolean; // true when any LLM provider is configured
  llm: "claude" | "groq" | null;
  model: string | null;
  stt: "deepgram" | "groq" | null;
  wispr: boolean; // Wispr Flow API key configured
  voice: "wispr" | "sarvam" | null; // provider for recordings, Ask mic and Quick-capture mic
}
