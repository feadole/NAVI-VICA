import { makeSurfaceTracker } from "./distance";
import { readCenterDepth, type DepthReading } from "./depthReading";

// Narrow bindings for the WebXR features used here. No RGB frame or estimated
// object size is used to infer distance. Depth can come from ARCore without
// a LiDAR sensor, and WebXR does not expose a per-pixel confidence map.
type Depth = {
  width: number;
  height: number;
  getDepthInMeters(x: number, y: number): number;
};
type Eye = { eye: string };
type Frame = {
  getViewerPose(space: object): { views: Eye[]; emulatedPosition: boolean } | null;
  getDepthInformation(view: Eye): Depth | null;
};
type Session = EventTarget & {
  visibilityState: string;
  environmentBlendMode: string;
  depthUsage: string;
  domOverlayState?: { type: string };
  updateRenderState(state: { baseLayer: Layer }): void;
  requestReferenceSpace(type: string): Promise<object>;
  requestAnimationFrame(fn: (time: number, frame: Frame) => void): number;
  end(): Promise<void>;
};
type Layer = { framebuffer: WebGLFramebuffer };
type XR = {
  isSessionSupported(mode: string): Promise<boolean>;
  requestSession(mode: string, options: object): Promise<Session>;
};
const api = () => typeof navigator !== "undefined" ? (navigator as Navigator & { xr?: XR }).xr : undefined;
const xrWindow = () => window as Window & {
  XRWebGLLayer?: new (session: Session, gl: WebGLRenderingContext) => Layer;
  XRFrame?: { prototype: Frame };
};

export async function webDepthSupported(): Promise<boolean> {
  const xr = api();
  if (!xr || !window.isSecureContext || !xrWindow().XRWebGLLayer ||
      !xrWindow().XRFrame?.prototype.getDepthInformation) return false;
  // Session support alone cannot guarantee depth. Require it at activation.
  try { return await xr.isSessionSupported("immersive-ar"); } catch { return false; }
}

function overlay() {
  const root = document.createElement("section");
  root.setAttribute("aria-label", "Distance camera");
  root.style.cssText = "position:fixed;inset:0;background:transparent;color:#fff;font:700 19px/1.35 system-ui,sans-serif;pointer-events:none";
  const label = document.createElement("div");
  label.style.cssText = "position:absolute;top:calc(18px + env(safe-area-inset-top));left:5%;right:5%;background:#0b1120;border-radius:20px;padding:14px;text-align:center";
  label.textContent = "Hold still for a reading";
  const reticle = document.createElement("div");
  reticle.setAttribute("aria-hidden", "true");
  reticle.style.cssText = "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:28px;height:28px;border:4px solid white;box-shadow:0 0 0 3px #071120,inset 0 0 0 2px #071120;border-radius:50%";
  const controls = document.createElement("div");
  controls.style.cssText = "position:absolute;bottom:calc(16px + env(safe-area-inset-bottom));left:5%;right:5%;background:#0b1120;border-radius:20px;padding:14px;text-align:center";
  controls.textContent = "Center point only. Check your surroundings before moving.";
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "Stop measuring";
  close.style.cssText = "background:#4be8fe;color:#071120;width:100%;margin-top:12px;min-height:54px;border:none;border-radius:16px;pointer-events:auto;font:inherit";
  controls.append(close);
  root.append(label, reticle, controls);
  root.hidden = true;
  document.body.append(root);
  return { root, label, close };
}

function sample(frame: Frame, space: object, timestampMs: number): DepthReading {
  const pose = frame.getViewerPose(space);
  if (!pose || pose.emulatedPosition || pose.views.length !== 1 || pose.views[0].eye !== "none") {
    return { status: "tracking", timestampMs };
  }
  const depth = frame.getDepthInformation(pose.views[0]);
  if (!depth || !(depth.width >= 32 && depth.height >= 32)) return { status: "uncertain", timestampMs };
  // getDepthInMeters consumes normalized *view* coordinates. The browser
  // applies the sensor transform. Sample a small patch around the reticle.
  const samples = [];
  const step = 1 / Math.min(depth.width, depth.height);
  for (let y = -2; y <= 2; y++) {
    for (let x = -2; x <= 2; x++) {
      const value = depth.getDepthInMeters(0.5 + x * step, 0.5 + y * step);
      if (!(value > 0)) return { status: "uncertain", timestampMs };
      samples.push(value);
    }
  }
  return readCenterDepth({ status: "samples", samples, timestampMs }, Date.now());
}

export function beginWebDepth(onReading: (r: DepthReading) => void, onEnded: () => void): () => void {
  const xr = api();
  const LayerClass = xrWindow().XRWebGLLayer;
  const { root, label, close } = overlay();
  const previous = document.activeElement;
  let session: Session | undefined;
  let stopped = false;
  let lastTime = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const track = makeSurfaceTracker();
  const canvas = document.createElement("canvas");
  let gl: WebGLRenderingContext | null = null;

  function finish(notify: boolean, sourceEnded = false) {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", interrupt);
    session?.removeEventListener("visibilitychange", visibility);
    session?.removeEventListener("end", ended);
    canvas.removeEventListener("webglcontextlost", interrupt);
    root.remove();
    const context = gl;
    const release = () => context?.getExtension("WEBGL_lose_context")?.loseContext();
    if (session && !sourceEnded) void session.end().then(release, release);
    else release();
    if (notify) {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll:true});
      onEnded();
    }
  }
  function ended() { finish(true, true); }
  function stop() { finish(true); }
  function fail(status: "interrupted" | "denied" | "unavailable") {
    if (stopped) return;
    onReading({ status, timestampMs: Date.now() });
    finish(true);
  }
  function interrupt() { fail("interrupted"); }
  function visibility() {
    if (document.hidden || (session && session.visibilityState !== "visible")) interrupt();
  }
  function display(reading: DepthReading) {
    if (stopped) return;
    clearTimeout(timer);
    const steady = track(reading, Date.now());
    if (reading.status === "measured") {
      label.textContent = steady ? "Center · " + steady.meters.toFixed(1) + " meters" : "Hold still for a reading";
      timer = setTimeout(() => display({ status: "uncertain", timestampMs: Date.now() }), 750);
    } else {
      label.textContent = reading.status === "tracking" ? "Waiting for tracking" : "No reliable distance";
    }
    onReading(reading);
  }
  async function begin() {
    if (!xr || !LayerClass) throw new Error("WebXR unavailable");
    // No earlier await. requestSession must run in the actual press gesture.
    const active = await xr.requestSession("immersive-ar", {
      requiredFeatures: ["depth-sensing", "dom-overlay", "local"],
      domOverlay: { root },
      depthSensing: {
        usagePreference: ["cpu-optimized"], dataFormatPreference: ["luminance-alpha", "float32"],
        depthTypeRequest: ["raw"], matchDepthView: true,
      },
    });
    if (stopped) { await active.end(); return; }
    session = active;
    active.addEventListener("end", ended);
    active.addEventListener("visibilitychange", visibility);
    if (active.depthUsage !== "cpu-optimized" || active.domOverlayState?.type !== "screen" ||
        active.environmentBlendMode !== "alpha-blend") return fail("unavailable");
    root.hidden = false;
    close.focus({preventScroll:true});
    canvas.addEventListener("webglcontextlost", interrupt);
    gl = canvas.getContext("webgl", { xrCompatible: true, alpha: true } as WebGLContextAttributes);
    if (!gl) return fail("unavailable");
    const context = gl;
    const layer = new LayerClass(active, context);
    active.updateRenderState({ baseLayer: layer });
    const space = await active.requestReferenceSpace("local");
    if (stopped) return;
    function next(time: number, frame: Frame) {
      if (stopped) return;
      try {
        context.bindFramebuffer(context.FRAMEBUFFER, layer.framebuffer);
        context.clearColor(0, 0, 0, 0);
        context.clear(context.COLOR_BUFFER_BIT);
        if (time - lastTime >= 190) {
          lastTime = time;
          display(sample(frame, space, Date.now()));
        }
        if (!stopped) active.requestAnimationFrame(next);
      } catch { fail("unavailable"); }
    }
    active.requestAnimationFrame(next);
  }
  close.addEventListener("click", stop);
  close.addEventListener("beforexrselect", event => event.preventDefault());
  window.addEventListener("pagehide", interrupt);
  document.addEventListener("visibilitychange", visibility);
  void begin().catch(error => fail(["NotAllowedError", "SecurityError"].includes(error?.name) ? "denied" : "unavailable"));
  return () => finish(false);
}
