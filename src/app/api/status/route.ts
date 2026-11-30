import { llmModel, llmProvider } from "@/lib/llm";
import { sttProvider } from "@/lib/transcribe";

export async function GET() {
  const llm = llmProvider();
  return Response.json({ claude: llm !== null, llm, model: llmModel(), stt: sttProvider() });
}
