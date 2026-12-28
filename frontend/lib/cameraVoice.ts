// Only the focused magnifier handles these commands. Describing a photo
// requires the separate on-screen upload button, even with voice enabled.
export type CameraCommand = "start" | "stop" | "in" | "out" | "reset" | "on" | "off" | "toggle" | "describe" | "profiles" | CareProfile;
type Handler = (action: CameraCommand) => void;
let listener: Handler | undefined;
let pendingUntil = 0;

export function queueCamera() {
  if (listener) listener("start");
  else pendingUntil = Date.now() + 5000;
}

export function registerCamera(handler: Handler) {
  listener = handler;
  const launch = Date.now() < pendingUntil;
  pendingUntil = 0;
  if (launch) handler("start");
  return () => { if (listener === handler) listener = undefined; };
}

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
  [/^(?:detect|look around|what do you see|what can you see|what is around me|describe(?: .+)?|(?:send|take) (?:a |the )?(?:photo|picture))$/, "describe"],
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
  const limit = profile === "vision" ? 8 : profile === "cognitive" ? 2 : 4;
  const items = scene.detections.filter(d => d && typeof d.class_name === "string" &&
    /^[a-z][a-z0-9 -]{0,44}$/i.test(d.class_name) && positions.includes(d.position) &&
    Number.isFinite(d.confidence) && d.confidence >= .5 && d.confidence <= 1)
    .sort((a, b) => rank(a) - rank(b) || b.confidence - a.confidence)
    .slice(0, limit);
  if (!items.length) return "I couldn’t identify objects in the photo. I can miss hazards.";
  const labels = items.map(d => d.class_name + " on the " + d.position).map(s => s.replace("on the center", "in the center"));
  if (profile === "cognitive") return "Possibly " + labels.join(". Also, ") + ".";
  return "In the photo, I may see " + labels.join(", ") +
    (profile === "health" ? ". Check labels. I can’t identify medicines." : ". I can miss hazards.");
}
