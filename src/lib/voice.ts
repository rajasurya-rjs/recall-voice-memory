// Short-clip voice transcription used by the recorder (per ~20 s part), the Ask mic and Quick capture.
// Wispr Flow API when its key is set, else Sarvam AI. Both get Recall's memory as vocabulary.

import { memoryDictionary, wisprConfigured, wisprTranscribe } from "./wispr";
import { sarvamConfigured, sarvamTranscribe, type VoiceResult } from "./sarvam";

export type VoiceProvider = "wispr" | "sarvam";

export function voiceProvider(): VoiceProvider | null {
  if (wisprConfigured()) return "wispr";
  if (sarvamConfigured()) return "sarvam";
  return null;
}

export async function transcribeClip(wavBase64: string): Promise<VoiceResult & { provider: VoiceProvider }> {
  const provider = voiceProvider();
  const vocab = memoryDictionary(50);
  if (provider === "wispr") {
    const out = await wisprTranscribe(wavBase64, { dictionary: vocab });
    return { text: out.text, language: out.language, segments: [], provider };
  }
  if (provider === "sarvam") return { ...(await sarvamTranscribe(wavBase64, { keyterms: vocab })), provider };
  throw new Error("No voice provider configured (set SARVAM_API_KEY or WISPR_API_KEY)");
}
