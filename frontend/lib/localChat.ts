import { requireOptionalNativeModule } from "expo";
import { Platform, TurboModuleRegistry } from "react-native";
import { File, Paths } from "expo-file-system";
import { createDownloadResumable, FileSystemSessionType } from "expo-file-system/legacy";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";
import { createResponder, disableOffline, enableWith, report } from "./localChatSession";
export { clearLocalChat, disableOffline, cancelDownload, getOfflineStatus, subscribeOffline } from "./localChatSession";

// Qwen's official Apache-2.0 GGUF release, pinned to the revision whose
// published Hugging Face LFS metadata supplies the byte count and checksum.
const url = "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf";
const size = 491400032;
const checksum = "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db";
const file = () => new File(Paths.cache, "vica-" + checksum.slice(0, 16) + ".gguf");
const installed = () => file().exists && file().size === size;
const ios = Platform.OS === "ios";
const is64Bit = ios || requireOptionalNativeModule<{is64Bit():boolean}>("VicaSession")?.is64Bit();
export const supportsOffline = () => !!is64Bit && !!TurboModuleRegistry.get("RNLlama");
async function hasMetal() {
  const { getBackendDevicesInfo } = await import("llama.rn");
  return (await getBackendDevicesInfo()).some(device => /metal/i.test(device.deviceName));
}
report({ installed: installed() });

async function verified(part: File, signal: AbortSignal) {
  if (part.size !== size) return false;
  const hash = sha256.create();
  const handle = part.open();
  try {
    let processed = 0;
    while (processed < size) {
      if (signal.aborted) return false;
      const bytes = handle.readBytes(Math.min(512 * 1024, size - processed));
      if (!bytes.length) return false;
      hash.update(bytes);
      processed += bytes.length;
      report({ phase: "verifying", progress: Math.floor(processed * 100 / size) });
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    return bytesToHex(hash.digest()) === checksum;
  } finally {
    handle.close();
  }
}

export function enableOffline() {
  return enableWith(async signal => {
    if (!supportsOffline()) return "Install the native build with on-device chat support.";
    if (ios && !await hasMetal()) return "This iPhone or iPad needs a supported Metal device for local chat.";
    if (installed()) return null;
    if (Paths.availableDiskSpace < size + 128 * 1024 * 1024) return "Free at least 630 MB of space before downloading.";
    // A unique partial file prevents a cancelled request from deleting a new one.
    const part = new File(Paths.cache, "vica-" + Date.now() + ".part");
    const task = createDownloadResumable(url, part.uri, { sessionType: FileSystemSessionType.FOREGROUND }, event => {
      if (!signal.aborted) report({ phase: "downloading", progress: Math.min(100, Math.floor(100 * event.totalBytesWritten / size)) });
    });
    const cancel = () => { void task.cancelAsync().catch(() => {}); };
    signal.addEventListener("abort", cancel, { once: true });
    let moved = false;
    try {
      report({ phase: "downloading", progress: 0 });
      const result = await task.downloadAsync();
      if (!result || result.status !== 200 || signal.aborted || !await verified(part, signal) || signal.aborted) {
        return "Couldn’t verify the model file. The download was discarded.";
      }
      if (file().exists) file().delete();
      part.move(file());
      moved = true;
      report({ installed: true });
      return null;
    } finally {
      signal.removeEventListener("abort", cancel);
      if (!moved && part.exists) part.delete();
    }
  });
}

export function removeOffline() {
  disableOffline();
  try {
    if (file().exists) file().delete();
    report({ installed: false, note: "Model removed from this device." });
  } catch {
    report({ note: "Chat is off. The file couldn’t be removed. Try again after restarting." });
  }
}

export const localReply = createResponder(async (messages, signal) => {
  if (!supportsOffline() || !installed() || (ios && !await hasMetal())) {
    report({ installed: false, note: "The model is unavailable. Turn chat off and set it up again." });
    return null;
  }
  // Lazy load only in a native build and after the user has opted in.
  const { initLlama } = await import("llama.rn");
  if (signal.aborted) return null;
  const context = await initLlama({
    model: file().uri, n_ctx: 1024, n_batch: 128, n_threads: 2, n_gpu_layers: ios ? 99 : 0, use_mmap: true,
  });
  const stop = () => { void context.stopCompletion().catch(() => {}); };
  signal.addEventListener("abort", stop, { once: true });
  try {
    if (signal.aborted || (ios && !context.gpu)) return null;
    const response = await context.completion({
      messages, n_predict: 96, temperature: 0.4, stop: ["<|im_end|>", "<|endoftext|>"],
    });
    if (response.interrupted || response.tool_calls?.length) return null;
    return response.content || response.text;
  } finally {
    signal.removeEventListener("abort", stop);
    await context.release();
  }
});
