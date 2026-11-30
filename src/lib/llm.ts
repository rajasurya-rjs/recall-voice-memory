import { claudeConfigured, claudeJSON, MODEL } from "./claude";
import { groqConfigured, groqJSON, GROQ_CHAT_MODEL } from "./groq";

export type LLMProvider = "claude" | "groq";

/** Claude when configured, else Groq's free tier, else null (offline rules). */
export function llmProvider(): LLMProvider | null {
  if (claudeConfigured()) return "claude";
  if (groqConfigured()) return "groq";
  return null;
}

export function llmModel(): string | null {
  const p = llmProvider();
  return p === "claude" ? MODEL : p === "groq" ? GROQ_CHAT_MODEL : null;
}

export async function llmJSON<T>(opts: { system: string; user: string; schema: Record<string, unknown>; name: string; maxTokens?: number }): Promise<T> {
  const p = llmProvider();
  if (p === "claude") return claudeJSON<T>(opts);
  if (p === "groq") return groqJSON<T>(opts);
  throw new Error("No LLM provider configured");
}
