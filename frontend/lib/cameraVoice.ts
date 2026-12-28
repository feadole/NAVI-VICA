// Only a focused camera can receive controls. Voice never authorizes an upload.
export type CameraCommand = "start" | "stop" | "in" | "out" | "reset" | "on" | "off" | "toggle" | "describe" | "profiles" | "auto" | "pause" | "repeat" | "read" | "quiet" | CareProfile;
type Handler = (action: CameraCommand) => void;
let listener: Handler | undefined;
let pendingUntil = 0;

export function resetCameraCommands() {
  pendingUntil = 0;
  const previous = listener;
  listener = undefined;
  previous?.("quiet");
}

export function queueCamera() {
  if (listener) listener("start");
  else pendingUntil = Date.now() + 5000;
}

export function quietCamera() {
  listener?.("quiet");
}

export function registerCamera(handler: Handler) {
  listener = handler;
  const launch = Date.now() < pendingUntil;
  pendingUntil = 0;
  if (launch) handler("start");
  return () => { if (listener === handler) listener = undefined; };
}

// Only explicit vision requests can start a new camera session.
export const sceneRequest = /^(?:please )?(?:look around|see for me|describe (?:my surroundings|what you see|(?:this|the) (?:scene|view|room))|what (?:do|can) you see|what(?: is|['’]s) (?:around me|in front of me)|what am i looking at)\??$/i;

const commands: [RegExp, CameraCommand][] = [
  [/^(?:(?:list|show|which|what|what are the) )?(?:care |camera |detect )?(?:profiles|priorities|modes)$/, "profiles"],
  [/^(?:(?:start|open|turn on|enable) (?:the )?(?:camera|magnifier)|(?:camera|magnifier) on|turn (?:the )?camera on)$/, "start"],
  [/^(?:(?:stop|close|turn off|disable) (?:the )?(?:camera|magnifier)|(?:camera|magnifier) off|turn (?:the )?camera off)$/, "stop"],
  [/^(?:zoom in|closer|magnify|increase zoom)$/, "in"],
  [/^(?:zoom out|further away|decrease zoom)$/, "out"],
  [/^(?:reset zoom|zoom reset|normal zoom)$/, "reset"],
  [/^(?:turn )?(?:on (?:the )?(?:flash ?light|torch|light)|(?:the )?(?:flash ?light|torch|light) on)$/, "on"],
  [/^(?:turn )?(?:off (?:the )?(?:flash ?light|torch|light)|(?:the )?(?:flash ?light|torch|light) off)$/, "off"],
  [/^(?:toggle (?:the )?)?(?:flash ?light|torch)$/, "toggle"],
  [sceneRequest, "describe"],
  [/^(?:keep describing|keep looking|(?:enable|start|turn on) (?:auto |continuous )?descriptions)$/, "auto"],
  [/^(?:(?:stop|pause|disable|turn off) (?:auto |continuous )?descriptions|stop describing)$/, "pause"],
  [/^(?:repeat(?: that| it)?|say (?:it|that) again|repeat description)$/, "repeat"],
  [/^(?:read (?:this|text|it|(?:the |this )?(?:label|sign|document|page))|scan (?:this|text)|what does (?:this|that) say)$/, "read"],
  [/^(?:detect|scan again|describe(?: again| this| (?:the |my )?surroundings)?|what(?: is|['’]s) this|(?:send|take) (?:a |the )?(?:photo|picture))$/, "describe"],
];

export function handleCameraCommand(raw: string): boolean {
  if (!listener) return false;
  const text = raw.toLowerCase().trim().replace(/\s+/g, " ")
    .replace(/^(?:hey )?(?:navi[- ]?)?vica[, ]+/, "")
    .replace(/^please /, "").replace(/[.!?]+$/, "").replace(/,? please$/, "");
  const choice = text.match(/^(?:(?:use|choose|select|set|switch to|change to) )?(?:the )?(?:detect |camera |care )?(?:(?:profile|priority|mode) (?:to )?)?(mobility|vision|cognitive|health)(?: (?:care )?(?:profile|priority|mode))?$/)?.[1];
  if (choice && isCareProfile(choice) && text !== "health") {
    listener(choice);
    return true;
  }
  const action = commands.find(([pattern]) => pattern.test(text))?.[1];
  if (!action) return false;
  listener(action);
  return true;
}

export const careProfiles = {
  mobility: { name: "Mobility", detail: "Possible obstacles and seating first." },
  vision: { name: "Vision", detail: "More detail, from left to right in the photo." },
  cognitive: { name: "Cognitive", detail: "Two short clues about the room." },
  health: { name: "Health", detail: "Equipment and bottles first. Always check labels." },
};
export type CareProfile = keyof typeof careProfiles;

export function isCareProfile(value: unknown): value is CareProfile {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(careProfiles, value);
}

type Detection = { class_name: string; confidence: number; position: string };

const positions = ["left", "center", "right"];
const priority = {
  mobility: /\b(car|truck|bus|motorcycle|bicycle|person|dog|stairs?|steps?|curb|suitcase|backpack|bag|bench|chair|couch|sofa|table|stool|bed|barrier|wheelchair)\b/,
  cognitive: /\b(door|window|chair|table|bed|couch|sofa|sink|toilet|refrigerator|desk|bench)\b/,
  health: /\b(bottle|equipment|medicine|medication|pill|inhaler|thermometer|monitor|crutch|walker|wheelchair|syringe|kit|vial|medical)\b/,
};

// Only report detected labels and their positions in the image. The optional
// server's free-form text may contain unsafe movement or distance advice.
export function describeObjects(scene: { detections: Detection[] } | null, profile: CareProfile) {
  if (!Array.isArray(scene?.detections)) return "Photo analysis is unavailable. You can still zoom or say read this.";
  const rank = (d: Detection) => profile === "vision"
    ? positions.indexOf(d.position) : Number(!priority[profile].test(d.class_name.toLowerCase()));
  const limit = profile === "vision" ? 6 : profile === "cognitive" ? 2 : 4;
  const items = scene.detections.filter(d => d && typeof d.class_name === "string" &&
    /^[a-z][a-z0-9 -]{0,44}$/i.test(d.class_name) && positions.includes(d.position) &&
    Number.isFinite(d.confidence) && d.confidence >= .5 && d.confidence <= 1)
    .sort((a, b) => rank(a) - rank(b) || b.confidence - a.confidence)
    .slice(0, limit);
  if (!items.length) return "I couldn’t identify anything clearly. Hold still or try more light. I can miss hazards.";
  const labels = items.map(d => {
    const name = d.class_name.toLowerCase();
    const article = /^(scissors|skis|stairs|steps|equipment|broccoli)$/.test(name)
      ? "" : /^[aeiou]/.test(name) ? "an " : "a ";
    return article + name + (d.position === "center" ? " in the center" : " on the " + d.position);
  });
  if (profile === "cognitive") return "Possibly " + labels.join(". Also, ") + ".";
  const list = labels.length === 1 ? labels[0] : labels.slice(0, -1).join(", ") + " and " + labels.at(-1);
  return "I think I see " + list +
    (profile === "health" ? ". Check labels. I can’t identify medicines." : ". I can miss hazards.");
}

// Match the centered, cover-fit preview, including the current digital zoom.
export function cropFrame(videoW: number, videoH: number, viewW: number, viewH: number, zoom: number) {
  if (![videoW, videoH, viewW, viewH, zoom].every(n => Number.isFinite(n) && n > 0) || zoom < 1) {
    throw new Error("Wait for a clear camera image, then try again.");
  }
  const scale = Math.max(viewW / videoW, viewH / videoH) * zoom;
  const w = viewW / scale, h = viewH / scale;
  return { x: (videoW - w) / 2, y: (videoH - h) / 2, w, h };
}

type Located = Detection & {box?: [number,number,number,number]};

// Only announce a local object if it recurs in the same part of a second
// frame. Match each prior object once. Geometry is never used for distance.
export function confirmedObjects(before: Located[], after: Located[]) {
  const prior = before.filter(a=>a.confidence >= .5 && a.confidence <= 1);
  return after.filter(b=>{
    const box = b.box;
    if (!box || !(b.confidence >= .5 && b.confidence <= 1)) return false;
    const index = prior.findIndex(a=>{
      if (a.class_name !== b.class_name || a.position !== b.position || !a.box) return false;
      const [x,y,w,h] = a.box;
      const [u,v,width,height] = box;
      if (!(w>0 && h>0 && width>0 && height>0)) return false;
      const area = Math.max(0,Math.min(x+w,u+width)-Math.max(x,u)) * Math.max(0,Math.min(y+h,v+height)-Math.max(y,v));
      return area/(w*h+width*height-area) >= .35;
    });
    if (index < 0) return false;
    prior.splice(index,1);
    return true;
  });
}
