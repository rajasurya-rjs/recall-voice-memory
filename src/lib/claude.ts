import Anthropic from "@anthropic-ai/sdk";

export const MODEL = "claude-opus-5-5";

export function claudeConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic({ maxRetries: 2, timeout: 90_000 });
  return client;
}

/**
 * One structured-output call. Returns the parsed JSON object.
 * Server-side refusal fallback is enabled by default; if the beta is rejected we
 * retry once on the plain endpoint.
 */
export async function claudeJSON<T>(opts: {
  system: string;
  user: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
}): Promise<T> {
  const base = {
    model: MODEL,
    max_tokens: opts.maxTokens ?? 8000,
    system: opts.system,
    messages: [{ role: "user" as const, content: opts.user }],
    output_config: { effort: "low", format: { type: "json_schema", schema: opts.schema } },
  };
  let response: Anthropic.Message;
  try {
    response = (await getClient().beta.messages.create({
      ...base,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    } as never)) as unknown as Anthropic.Message;
  } catch (err) {
    if (err instanceof Anthropic.BadRequestError) {
      response = (await getClient().messages.create(base as never)) as unknown as Anthropic.Message;
    } else {
      throw err;
    }
  }
  if (response.stop_reason === "refusal") throw new Error("Model declined the request");
  if (response.stop_reason === "max_tokens") throw new Error("Model output was truncated");
  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  return JSON.parse(text) as T;
}
