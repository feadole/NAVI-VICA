export const nativeDetectionAvailable = false;

type Detection = {
  class_name: string;
  confidence: number;
  position: string;
  box?: [number,number,number,number];
};
type Reply = { status?: string; detections?: Detection[]; error?: boolean };

// The worker owns the model and can be terminated during download or inference.
// Never keep image data here across requests.
let engine: Worker | undefined;
let busy = false;
let idle: ReturnType<typeof setTimeout> | undefined;
function dispose() {
  clearTimeout(idle);
  engine?.terminate();
  engine = undefined;
}

export async function detectLocal(
  uri: string, signal: AbortSignal, onProgress: (status: string) => void,
): Promise<Detection[]> {
  if (signal.aborted) throw new Error("Scan cancelled");
  if (!/^(blob:|data:image\/(?:png|webp|jpe?g);base64,)/i.test(uri)) throw new Error("Local image required");
  if (busy) throw new Error("A scan is already running");
  if (typeof Worker === "undefined" || typeof WebAssembly === "undefined" || !globalThis.crypto?.subtle) {
    throw new Error("Object recognition needs a current browser and HTTPS.");
  }
  clearTimeout(idle);
  busy = true;
  return new Promise<Detection[]>((resolve, reject) => {
    const photo = new Image();
    const timer = setTimeout(() => fail("Object recognition timed out. Try again."), 60000);
    const cancel = () => fail("Scan cancelled");
    function clean() {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      photo.onerror = photo.onload = null;
      photo.removeAttribute("src");
      if (engine) engine.onerror = engine.onmessage = engine.onmessageerror = null;
      busy = false;
    }
    function fail(reason = "Object recognition is unavailable. Check your connection and try again.") {
      clean();
      dispose();
      reject(new Error(reason));
    }
    signal.addEventListener("abort", cancel, {once:true});
    photo.onerror = () => fail("Couldn’t open that photo.");
    photo.onload = () => {
      try {
        const size = 640;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx || !photo.naturalWidth || !photo.naturalHeight) return fail("Couldn’t read that photo.");
        const scale = size / Math.max(photo.naturalWidth, photo.naturalHeight);
        const width = Math.round(photo.naturalWidth * scale), height = Math.round(photo.naturalHeight * scale);
        const left = Math.floor((size-width)/2), top = Math.floor((size-height)/2);
        ctx.fillStyle = "#727272";
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(photo, left, top, width, height);
        const pixels = ctx.getImageData(0, 0, size, size).data;
        canvas.width = canvas.height = 0;
        const cold = !engine;
        if (!engine) engine = new Worker("/vica-vision-1.js");
        engine.onerror = engine.onmessageerror = () => fail();
        engine.onmessage = ({data}: MessageEvent<Reply>) => {
          if (signal.aborted) return cancel();
          if (data.status) return onProgress(data.status);
          if (data.error || !Array.isArray(data.detections)) return fail();
          clean();
          idle = setTimeout(dispose, 90000);
          resolve(data.detections);
        };
        engine.postMessage({pixels, left, top, width, height}, [pixels.buffer]);
        if (cold) onProgress("Preparing object recognition. First use downloads about 20 MB.");
      } catch { fail(); }
    };
    photo.src = uri;
  });
}
