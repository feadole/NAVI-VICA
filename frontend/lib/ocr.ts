import { requireOptionalNativeModule } from "expo";

// Expo Go lacks the OCR module. Typed and pasted text still work there.
const extractor = requireOptionalNativeModule<typeof import("expo-text-extractor")>("ExpoTextExtractor");
export const canScan = Boolean(extractor?.isSupported);

export async function scanText(uri: string, _language: string, signal: AbortSignal): Promise<string> {
  if (!extractor || !canScan || signal.aborted) return "";
  // Mirror expo-text-extractor's JS wrapper. It expects a local file path.
  const lines = await extractor.extractTextFromImage(uri.replace(/^file:\/\//, ""));
  return signal.aborted ? "" : lines.join("\n").trim();
}
