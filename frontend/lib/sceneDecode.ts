// Match the exact output channel order of the pinned detector. The native
// runtime returns only candidate coordinates, classes and unmodified scores.
// Never infer distance, physical size, or walkability from a bounding box.
const classes = ["person","bicycle","car","motorcycle","airplane","bus","train","truck","boat","traffic light","fire hydrant","stop sign","parking meter","bench","bird","cat","dog","horse","sheep","cow","elephant","bear","zebra","giraffe","backpack","umbrella","handbag","tie","suitcase","frisbee","skis","snowboard","sports ball","kite","baseball bat","baseball glove","skateboard","surfboard","tennis racket","bottle","wine glass","cup","fork","knife","spoon","bowl","banana","apple","sandwich","orange","broccoli","carrot","hot dog","pizza","donut","cake","chair","couch","potted plant","bed","dining table","toilet","tv","laptop","mouse","remote","keyboard","cell phone","microwave","oven","toaster","sink","refrigerator","book","clock","vase","scissors","teddy bear","hair drier","toothbrush"];

export type NativeCandidates = {
  // Padding offset and visible area inside the 640x640 letterboxed input.
  frame: number[];
  // Each row is [class index, confidence, midpoint x, midpoint y, width, height].
  rows: number[][];
};

type Box = [number, number, number, number];
export type LocalObject = {
  class_name: string; confidence: number; position: string; box: Box;
};

function overlap([x,y,w,h]: Box, [u,v,a,b]: Box) {
  const intersection = Math.max(0, Math.min(x+w,u+a) - Math.max(x,u)) *
    Math.max(0, Math.min(y+h,v+b) - Math.max(y,v));
  return intersection / (w*h + a*b - intersection);
}

export function decodeNative({ frame, rows }: NativeCandidates): LocalObject[] {
  const [left, top, width, height] = frame;
  if (frame.length !== 4 || !frame.every(Number.isFinite) || !(width > 0 && height > 0) ||
    left < 0 || top < 0 || left + width > 640 || top + height > 640 || rows.length > 8400) {
    throw new Error("Unusable detector output");
  }
  const clip = (v: number) => Math.max(0, Math.min(1, v));
  const candidates: LocalObject[] = [];
  for (const row of rows) {
    const [label, confidence, mx, my, bw, bh] = row;
    if (row.length !== 6 || !row.every(Number.isFinite) || !Number.isInteger(label) ||
        !classes[label] || confidence < .30 || confidence > 1) continue;
    const cx = (mx-left)/width, cy = (my-top)/height;
    const hw = bw / (2*width), hh = bh / (2*height);
    const x = clip(cx - hw), y = clip(cy - hh);
    const w = clip(cx + hw) - x, h = clip(cy + hh) - y;
    if (!(w > 0 && h > 0)) continue;
    const middle = x + w/2;
    candidates.push({
      class_name: classes[label], confidence, box: [x,y,w,h],
      position: middle < 1/3 ? "left" : middle > 2/3 ? "right" : "center",
    });
  }
  const selected: LocalObject[] = [];
  for (const item of candidates.sort((a,b) => b.confidence - a.confidence)) {
    if (!selected.some(other => other.class_name === item.class_name && overlap(item.box,other.box) > .45)) {
      selected.push(item);
      if (selected.length === 25) break;
    }
  }
  return selected;
}
