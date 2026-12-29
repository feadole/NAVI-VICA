import { classes } from "./sceneLabels.js";

// Only a focused camera can receive controls. Voice never authorizes an upload.
export type CameraCommand = "start" | "stop" | "in" | "out" | "reset" | "on" | "off" | "toggle" | "describe" | "profiles" | "auto" | "pause" | "repeat" | "read" | "quiet" | CareProfile;
// An empty target requests the whole scene. Omit it to repeat the previous scan.
type Handler = (action: CameraCommand, target?: string) => void;
let listener: Handler | undefined;
let pending: { until: number; target: string } | undefined;

export function resetCameraCommands() {
  pending = undefined;
  const previous = listener;
  listener = undefined;
  previous?.("quiet");
}

export function queueCamera(raw = "") {
  const target = cameraTarget(raw);
  if (listener) listener("start", target);
  else pending = { until: Date.now() + 5000, target };
}

export function quietCamera() {
  listener?.("quiet");
}

export function registerCamera(handler: Handler) {
  listener = handler;
  const launch = pending;
  pending = undefined;
  if (launch && Date.now() < launch.until) handler("start", launch.target);
  return () => { if (listener === handler) listener = undefined; };
}

// Restrict hands-free activation to explicit requests. Never treat arbitrary
// dictated text (such as "detect a scam") as a camera request or object name.
const aliases = new Map([
  ["people", "person"], ["bike", "bicycle"], ["sofa", "couch"],
  ["plant", "potted plant"], ["table", "dining table"], ["phone", "cell phone"],
  ["mobile phone", "cell phone"], ["television", "tv"], ["fridge", "refrigerator"],
  ["knives", "knife"], ["buses", "bus"], ["hair dryer", "hair drier"],
]);
const targets = new Map<string,string>();
for (const name of [...classes, ...aliases.keys()]) {
  const canonical = aliases.get(name) || name;
  targets.set(name, canonical);
  if (!name.endsWith("s")) targets.set(name + "s", canonical);
}
const general = /look around(?: me)?|see for me|(?:start )?object detection|detect(?: this| that| it)?|(?:scan|describe|detect|check) (?:my |the |this |these |a |an |any )?(?:surroundings?|objects?|obstacles?|hazards?|something|anything|everything|scene|view|room|area|what you see|what(?: is|['’]s) (?:around me|in front of me))|what (?:do|can) you see|what(?: is|['’]s) (?:around me|in front of me)|what am i looking at/;
export const sceneRequest = new RegExp(
  "^(?:(?:can|could|would) you )?(?:please )?(?:" + general.source +
  "|(?:detect|look for|scan for) (?:a |an |the |my |any )?(" + [...targets.keys()].join("|") +
  "))(?: around me| in front of me| for me)?(?:,? please)?[.!?]*$", "i");

function cameraTarget(raw: string) {
  const name = raw.toLowerCase().trim().match(sceneRequest)?.[1];
  return name ? targets.get(name) || "" : "";
}

const commands: [RegExp, CameraCommand][] = [
  [/^(?:(?:list|show|which|what|what are the) )?(?:care |camera |detect )?(?:profiles|priorities|modes)$/, "profiles"],
  [/^(?:(?:start|open|turn on|enable) (?:the )?(?:camera|magnifier)|(?:camera|magnifier) on|turn (?:the )?camera on)$/, "start"],
  [/^(?:(?:stop|close|turn off|disable) (?:the )?(?:camera|magnifier|detection|detecting|scanning)|(?:camera|magnifier) off|turn (?:the )?camera off)$/, "stop"],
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
  if (text === "all objects" || text === "clear target") {
    listener("describe", "");
    return true;
  }
  const action = commands.find(([pattern]) => pattern.test(text))?.[1];
  if (!action) return false;
  listener(action, sceneRequest.test(text) ? cameraTarget(text) : undefined);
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

// No free-form model responses, instructions, or unknown class names are
// passed to speech. Some servers also recognize mobility and health labels.
const labels = new Set([...classes, ...aliases.keys(),
  "stairs","steps","curb","bag","stool","barrier","wheelchair","door","window","desk",
  "equipment","medicine","medication","pill","inhaler","thermometer","monitor","crutch","walker","syringe","kit","vial"]);
const road = /^(?:bus|car|motorcycle|truck|train|bicycle|traffic light|stop sign)$/;
type Scene = { detections: Detection[] } | null;

function reliable(d: Detection) {
  return d && typeof d.class_name === "string" && labels.has(d.class_name.toLowerCase())
    && positions.includes(d.position) && Number.isFinite(d.confidence)
    && d.confidence >= .5 && d.confidence <= 1;
}

function objectName(name: string) {
  const article = /^(scissors|skis|stairs|steps|equipment|broccoli|people)$/.test(name)
    ? "" : /^[aeiou]/.test(name) ? "an " : "a ";
  return article + name;
}

function describeItems(items: Detection[], profile: CareProfile) {
  if (!items.length) return "I couldn’t identify anything clearly. Hold still or try more light. I can miss hazards.";
  const names = items.map(d => objectName(d.class_name.toLowerCase()) +
    (d.position === "center" ? " in the center" : " on the " + d.position));
  if (profile === "cognitive") return "Possibly " + names.join(". Also, ") + ".";
  const list = names.length === 1 ? names[0] : names.slice(0, -1).join(", ") + " and " + names.at(-1);
  return "I think I see " + list +
    (profile === "health" ? ". Check labels. I can’t identify medicines." : ". I can miss hazards.");
}

function rankObjects(items: Detection[], profile: CareProfile) {
  const rank = (d: Detection) => profile === "vision"
    ? positions.indexOf(d.position) : Number(!priority[profile].test(d.class_name.toLowerCase()));
  const limit = profile === "vision" ? 6 : profile === "cognitive" ? 2 : 4;
  return items.sort((a, b) => rank(a) - rank(b) || b.confidence - a.confidence).slice(0, limit);
}

const unavailable = "Photo analysis is unavailable. You can still zoom or say read this.";

export function describeObjects(scene: Scene, profile: CareProfile) {
  if (!Array.isArray(scene?.detections)) return unavailable;
  return describeItems(rankObjects(scene.detections.filter(reliable), profile), profile);
}

// Always orient the user to the camera image. Even two matching frames
// cannot establish distance, a clear path, right of way, or travel direction.
export function sceneReport(scene: Scene, profile: CareProfile, target = "") {
  if (!Array.isArray(scene?.detections)) return { key: "unavailable", text: unavailable };
  const all = scene.detections.filter(reliable);
  const roadObject = all.find(d => road.test(d.class_name));
  const centered = all.find(d => d.position === "center" && priority.mobility.test(d.class_name));
  const targetName = classes.includes(target) ? target : "";
  const matches = targetName ? all.filter(d => d.class_name === targetName) : [];
  const ranked = rankObjects(all, profile);
  const focus = [matches[0], roadObject, centered, ...matches.slice(1)].filter((d): d is Detection => !!d);
  const items = [...new Set([...focus, ...ranked])].slice(0, profile === "cognitive" ? 2 : 4);
  // A confidence change or order change alone should never restart speech.
  const key = [profile, targetName, ...items.map(d => d.class_name + "/" + d.position).sort()].join("|");
  const missing = targetName && !matches.length ? "I couldn’t confirm " + objectName(targetName) + ". " : "";
  const observation = items.length ? "In the camera view, " + describeItems(items, profile).replace(/^Possibly/, "possibly")
    : missing ? "I can miss hazards." : describeItems([], profile);
  const advice = roadObject ? "Stay still. I can’t judge traffic or crossings. Ask for help if unsure."
    : centered ? "Pause. Check ahead with your mobility aid or ask for help before moving."
    : "Stay in place. Pan slowly and hold the camera steady.";
  return { key, text: missing + observation + " " + advice };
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
