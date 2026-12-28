import { requireOptionalNativeModule } from "expo";
import { CryptoDigestAlgorithm, digest, randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { createDownloadResumable, FileSystemSessionType } from "expo-file-system/legacy";
import { decodeNative, type NativeCandidates, type LocalObject } from "./sceneDecode";

const runtime = requireOptionalNativeModule<{
  detect(model: string, jpeg: string, aspect: number): Promise<NativeCandidates>;
  release(): Promise<void>;
}>("VicaObjects");

export const nativeDetectionAvailable = !!runtime;
const weights = "https://huggingface.co/Kalray/yolov9/resolve/main/yolov9t.onnx";
const sha256 = "619a8a29990018fc6faf7f7a7bdafa19994f3ee1d312223b1eda9a5d00edf3ba";
let model: string | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;
let active: AbortController | undefined;

async function verified(file: File) {
  if (!file.exists || file.size !== 8735041) return false;
  const bytes = await file.bytes();
  const hash = new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, bytes));
  return Array.from(hash, n => n.toString(16).padStart(2, "0")).join("") === sha256;
}

// No image or other user data enters the download path. Cache only the
// validated weights, and keep the first-use transfer interruptible.
async function prepare(signal: AbortSignal, progress: (text: string) => void) {
  const target = new File(Paths.cache, "vica-yolov9t-619a8a29.onnx");
  if (await verified(target)) return target.uri;
  if (signal.aborted) throw new Error("Cancelled");
  progress("Preparing object recognition. First use downloads about 9 MB.");
  const part = new File(Paths.cache, "vica-model-" + randomUUID() + ".part");
  const task = createDownloadResumable(weights, part.uri, { sessionType: FileSystemSessionType.FOREGROUND });
  const cancel = () => { void task.cancelAsync().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  let moved = false;
  try {
    if (signal.aborted) throw new Error("Cancelled");
    const result = await task.downloadAsync();
    if (result?.status !== 200 || signal.aborted || !(await verified(part)) || signal.aborted) {
      throw new Error("Model unavailable");
    }
    if (target.exists) target.delete();
    part.move(target);
    moved = true;
    return target.uri;
  } finally {
    signal.removeEventListener("abort", cancel);
    // File.move updates the source object's URI to the destination.
    if (!moved && part.exists) part.delete();
  }
}

export async function detectLocal(
  uri: string, signal: AbortSignal, onProgress: (status: string) => void, aspect = 0,
): Promise<LocalObject[]> {
  const engine = runtime;
  if (!engine) throw new Error("Object descriptions need the updated mobile build.");
  if (!uri.startsWith("data:image/jpeg;base64,") || uri.length < 30) throw new Error("Local camera photo required.");
  if (signal.aborted) throw new Error("Scan cancelled");
  if (active) throw new Error("A scan is already running.");
  clearTimeout(idle);
  const job = active = new AbortController();
  const cancel = () => job.abort();
  const timer = setTimeout(cancel, 60000);
  signal.addEventListener("abort", cancel, { once: true });
  const blocked = new Promise<never>((_, reject) => {
    job.signal.addEventListener("abort", () => reject(new Error("Cancelled")), { once: true });
  });
  const run = async () => {
    const path = model ?? await prepare(job.signal, onProgress);
    if (job.signal.aborted) throw new Error("Cancelled");
    model = path;
    onProgress("Looking for objects…");
    if (job.signal.aborted) throw new Error("Cancelled");
    const result = await engine.detect(path, uri.slice(uri.indexOf(",")+1), aspect);
    if (job.signal.aborted) throw new Error("Cancelled");
    return decodeNative(result);
  };
  try {
    return await Promise.race([run(), blocked]);
  } catch {
    if (job.signal.aborted) throw new Error(signal.aborted ? "Scan cancelled" : "Object detection timed out. Try again.");
    throw new Error(model ? "I couldn’t analyze this image. Try again." :
      "Object recognition needs a verified download. Check your connection and try again.");
  } finally {
    signal.removeEventListener("abort", cancel);
    clearTimeout(timer);
    active = undefined;
    idle = setTimeout(() => {
      model = undefined;
      void engine.release().catch(() => {});
    }, 60000);
  }
}
