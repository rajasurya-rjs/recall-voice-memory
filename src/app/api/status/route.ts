import { claudeConfigured, MODEL } from "@/lib/claude";
import { sttProvider } from "@/lib/transcribe";

export async function GET() {
  return Response.json({ claude: claudeConfigured(), model: MODEL, stt: sttProvider() });
}
