// Metro selects scene.web.ts in browsers. Native descriptions require
// explicit confirmation in Detect and use the configured analysis service.
export async function detectLocal(
  _uri: string, _signal: AbortSignal, _onProgress: (status: string) => void,
): Promise<{ class_name: string; confidence: number; position: string }[]> {
  throw new Error("Local scene detection is only supported in a browser.");
}
