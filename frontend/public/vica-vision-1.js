/* global importScripts */
// Classic worker for NAVI-VICA's phone preview. All fetches have fixed asset
// URLs. Only the four verified detector files are eligible for local caching.
"use strict";
const cdn = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.19.2/dist/";
const assets = [
  [cdn + "ort.min.js", "bF6GlqeZPIr2u/dmaorPfzF5Flk52dukWVBqWcF4Bho="],
  [cdn + "ort-wasm-simd-threaded.mjs", "2HCjdzIsMFP7l0MtVIQj8WXdFeKvIylHWS/Aew0vNjk="],
  [cdn + "ort-wasm-simd-threaded.wasm", "G/C57XrQJc+cqIzm2inlTfPxKKFp+CQdcYI+gfB41Xg="],
  ["https://huggingface.co/Kalray/yolov9/resolve/main/yolov9t.onnx", "YZqKKZkAGPxvr396e9r6GZlPPuHTEiI7HtqaXQDt87o="],
];

async function verified(response, expected) {
  if (!response?.ok) return null;
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return btoa(String.fromCharCode(...new Uint8Array(digest))) === expected ? bytes : null;
}

async function readAsset([url, expected], cache) {
  if (cache) {
    try {
      const bytes = await verified(await cache.match(url), expected);
      if (bytes) return bytes;
    } catch { /* A fresh download is still possible when storage is blocked. */ }
  }
  const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
  const bytes = await verified(response, expected);
  if (!bytes) throw new Error("Vision files unavailable");
  if (cache) {
    try { await cache.put(url, new Response(bytes)); } catch { /* Storage may be full. */ }
  }
  return bytes;
}

async function loadDetector() {
  let cache;
  try { cache = await caches.open("navivica-detector-1"); } catch { /* Private browsing. */ }
  const [runtime, glue, binary, model] = await Promise.all(assets.map(asset => readAsset(asset, cache)));
  const url = bytes => URL.createObjectURL(new Blob([bytes], { type: "text/javascript" }));
  const js = url(runtime);
  const mjs = url(glue);
  const wasm = URL.createObjectURL(new Blob([binary], { type: "application/wasm" }));
  try {
    importScripts(js);
    const ort = self.ort;
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = { mjs, wasm };
    return await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ["wasm"] });
  } finally {
    URL.revokeObjectURL(js);
    URL.revokeObjectURL(mjs);
    URL.revokeObjectURL(wasm);
  }
}

// Model-specific COCO class order, as in the original web camera.
const classes = ["person","bicycle","car","motorcycle","airplane","bus","train","truck","boat","traffic light","fire hydrant","stop sign","parking meter","bench","bird","cat","dog","horse","sheep","cow","elephant","bear","zebra","giraffe","backpack","umbrella","handbag","tie","suitcase","frisbee","skis","snowboard","sports ball","kite","baseball bat","baseball glove","skateboard","surfboard","tennis racket","bottle","wine glass","cup","fork","knife","spoon","bowl","banana","apple","sandwich","orange","broccoli","carrot","hot dog","pizza","donut","cake","chair","couch","potted plant","bed","dining table","toilet","tv","laptop","mouse","remote","keyboard","cell phone","microwave","oven","toaster","sink","refrigerator","book","clock","vase","scissors","teddy bear","hair drier","toothbrush"];

function overlap([x,y,w,h], [u,v,a,b]) {
  const intersection = Math.max(0, Math.min(x+w,u+a) - Math.max(x,u)) *
    Math.max(0, Math.min(y+h,v+b) - Math.max(y,v));
  return intersection / (w*h + a*b - intersection);
}

function decode({dims, data}, {left, top, width, height}) {
  const count = dims[2];
  if (dims.length !== 3 || dims[0] !== 1 || dims[1] !== 4 + classes.length ||
      count !== 8400 || data.length !== count * dims[1]) throw new Error("Unexpected YOLO output");
  const clip = v => Math.max(0, Math.min(1, v));
  const candidates = [];
  for (let i = 0; i < count; i++) {
    let classId = -1, confidence = 0;
    for (let c = 0; c < classes.length; c++) {
      const score = data[(4+c)*count+i];
      if (score > confidence) { classId = c; confidence = score; }
    }
    if (confidence < .30 || confidence > 1) continue;
    // Undo the square input's padding and clamp to the original image.
    const cx = (data[i] - left) / width, cy = (data[count+i] - top) / height;
    const hw = data[2*count+i] / (2*width), hh = data[3*count+i] / (2*height);
    const x = clip(cx-hw), y = clip(cy-hh);
    const w = clip(cx+hw)-x, h = clip(cy+hh)-y;
    if (!(w > 0 && h > 0)) continue;
    const middle = x + w/2;
    candidates.push({
      class_name: classes[classId], confidence, box:[x,y,w,h],
      position: middle < 1/3 ? "left" : middle > 2/3 ? "right" : "center",
    });
  }
  // Remove duplicate anchors of the same class. Never increase confidence.
  const selected = [];
  for (const item of candidates.sort((a,b) => b.confidence - a.confidence)) {
    if (!selected.some(other => other.class_name === item.class_name && overlap(item.box,other.box) > .45)) {
      selected.push(item);
      if (selected.length === 25) break;
    }
  }
  return selected;
}

let session;
self.onmessage = async ({data:frame}) => {
  try {
    if (!session) session = await loadDetector();
    self.postMessage({ status:"Looking for objects…" });
    const area = 640*640;
    const rgb = new Float32Array(3*area);
    for (let i = 0; i < area; i++) {
      rgb[i] = frame.pixels[i*4] / 255;
      rgb[i+area] = frame.pixels[i*4+1] / 255;
      rgb[i+2*area] = frame.pixels[i*4+2] / 255;
    }
    const tensor = new self.ort.Tensor("float32", rgb, [1,3,640,640]);
    const result = await session.run({[session.inputNames[0]]:tensor});
    const detections = decode(result[session.outputNames[0]], frame);
    self.postMessage({detections});
  } catch {
    self.postMessage({error:true});
  }
};
