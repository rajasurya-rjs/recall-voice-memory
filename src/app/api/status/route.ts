import { llmModel, llmProvider } from "@/lib/llm";
import { sttProvider } from "@/lib/transcribe";
import { wisprConfigured } from "@/lib/wispr";
import { voiceProvider } from "@/lib/voice";

export async function GET() {
  const llm = llmProvider();
  return Response.json({ claude: llm !== null, llm, model: llmModel(), stt: sttProvider(), wispr: wisprConfigured(), voice: voiceProvider() });
}
