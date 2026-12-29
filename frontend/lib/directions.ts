export type MapsProvider = "Apple Maps" | "Google Maps" | "Yandex";
export type MapMode = "walking" | "transit";

// Yandex's documented rtt=mt handoff requires two sets of coordinates.
// Don't geocode or share a location just to convert a transit request.
export const supportsTransit = (provider: MapsProvider) => provider !== "Yandex";

export function requestedTransit(raw: string): string | null {
  const text = raw.trim().replace(/\s+/g, " ").replace(/[.!?]+$/, "").replace(/,? please$/i, "")
    .replace(/^(?:(?:hey )?vi[ck]a[,!]? |(?:please|can you|could you) )+/i, "");
  const direct = text.match(/^(?:(?:get|show|give|use|plan|take|find)(?: me)? )?(?:a |the )?(?:public (?:transit|transport|transportation)|transit|bus|train|subway|metro)(?: directions| route| mode)?(?: to (.+))?$/i);
  if (direct) return direct[1]?.trim() || "";
  return text.match(/^(?:take me|go|navigate|directions|how (?:do|can) i get) to (.+) by (?:public (?:transit|transport|transportation)|transit|bus|train|subway|metro)$/i)?.[1].trim() ?? null;
}


// Ask for a one-time position only for an explicit nearby search. A plain
// category, named business or search near a different address stays manual.
export function wantsNearestPharmacy(raw: string): boolean {
  const request = raw.trim().replace(/\s+/g, " ").replace(/[.!?]+$/, "").replace(/,? please$/i, "")
    .replace(/^(?:(?:hey )?vi[ck]a[,!]? |(?:please|can you|could you) )+/i, "");
  const destination = (requestedDestination(request) ?? request).replace(/^(?:a |the )/i, "");
  const match = destination.match(/^(?:(nearest|closest|nearby) )?(?:pharmac(?:y|ies)|chemist|drug ?store)(?: (.+))?$/i);
  if (!match) return false;
  const hint = match[2];
  if (!hint) return !!match[1];
  if (/^(?:nearby|near me|around me|close to me|(?:near|closest to) my (?:current )?location|within walking distance)$/i.test(hint)) return true;
  if (match[1] && /^(?:to|from) (?:me|here|my (?:current )?location)$/i.test(hint)) return true;
  return /^(?:(?:within|about|a|an) )?(?:a )?(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty)[ -]min(?:ute)?s?[’']?(?: walk| walking| on foot)?(?: away)?(?: (?:from|of) (?:me|here))?$/i.test(hint);
}

// General categories use a place picker. An explicit nearest-pharmacy
// request can preview a route, but never starts live tracking by itself.
export function isPlaceSearch(destination: string) {
  const text = destination.trim().replace(/[.?!]+$/, "");
  return /\b(near me|nearby|nearest|closest)\b/i.test(text) ||
    /^(?:(?:a|an|the) )?(?:pharmac(?:y|ies)|chemist|drugstore|shops?|grocery(?: store| shop)?|groceries|supermarkets?|hospital|clinic|doctor|bus stop|train station|bus station|park|bank|atm|restaurants?|caf[eé]|food|restroom|toilet|gas station|police station|airport|library|post office|store|school|hotel|church|mosque|parking)$/i.test(text);
}

export function mapLink(provider: MapsProvider, destination: string, mode: MapMode = "walking"): string {
  const name = destination.trim();
  if (!name) throw new Error("Missing destination");
  const search = isPlaceSearch(name);
  // Tilde separates route waypoints in Yandex Maps.
  const q = encodeURIComponent(name).replace(/~/g, "%7E");
  if (mode === "transit") {
    if (search) throw new Error("Transit needs a named destination or address.");
    if (!supportsTransit(provider)) throw new Error("Choose another map for transit.");
    return provider === "Apple Maps"
      ? `https://maps.apple.com/directions?destination=${q}&mode=transit`
      : `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=transit`;
  }
  switch (provider) {
    case "Apple Maps":
      return search ? `https://maps.apple.com/?q=${q}` : `https://maps.apple.com/?daddr=${q}&dirflg=w`;
    case "Google Maps":
      return search
        ? `https://www.google.com/maps/search/?api=1&query=${q}`
        : `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=walking`;
    case "Yandex":
      return search ? `https://yandex.com/maps/?text=${q}` : `https://yandex.com/maps/?rtext=~${q}&rtt=pd`;
  }
}

// Preserve names and house numbers. An empty string opens the destination picker,
// while null lets other tools handle the request.
export function requestedDestination(raw: string): string | null {
  const request = raw.trim().replace(/\s+/g, " ")
    .replace(/^(?:(?:hey )?vica[,!]? |(?:please|can you|could you) )+/i, "")
    .replace(/[.!?]+$/, "").replace(/,? please$/i, "");
  if (/^(?:let[’']?s (?:walk|go)(?: together)?|(?:plan|start) (?:a |my |the )?(?:walk|walking route|walking directions|navigation|guidance)|walk with me)$/i.test(request)) return "";
  if (/^(?:(?:open|show) )?(?:navigation|navigate|maps?|directions|walking directions|take me|guide me|where to)$/i.test(request)) return "";
  if (/^(?:go|take me|walk me|navigate|guide me) (?:back )?home$/i.test(request)) return "home";
  if (/^(?:the )?(?:nearest|closest)\b/i.test(request)) return request;
  const match = request.match(/^(?:(?:take me|walk me|walk|guide me|navigate|go|let[’']?s (?:go|walk)(?: together)?|(?:plan|start) (?:a |my |the )?(?:walk|walking route|navigation)|i (?:want|need) to (?:go|walk|get)|how (?:do|can) i get) to|(?:(?:get|show|give)(?: me)? )?(?:walking )?directions to|where (?:is|are)|find(?: me)?|search for) (.+)$/i);
  if (!match) return null;
  const dest = match[1].trim().replace(/ (?:on foot|by walking)$/i, "");
  if (/^home screen$/i.test(dest)) return null;
  return isPlaceSearch(dest) ? dest.replace(/^(?:the|a|an) /i, "") : dest;
}

// Hand off a private address once, without putting it into URLs, navigation
// history or persisted preferences. Only an explicit Save home persists it.
let pending: { destination: string; mode: MapMode } | null = null;
export function queueDestination(destination: string, mode: MapMode = "walking") {
  pending = { destination, mode };
}
export function takeNavigationRequest() {
  const request = pending;
  pending = null;
  return request;
}
export function takeDestination() {
  return takeNavigationRequest()?.destination ?? null;
}

type WalkRequest = { destination: string; provider: MapsProvider };
let walkRequest: WalkRequest | undefined;
export function resetDirections() {
  pending = null;
  walkRequest = undefined;
}
export function prepareWalk(destination: string, provider: MapsProvider) {
  walkRequest = { destination, provider };
}
export function takeWalkRequest() {
  const request = walkRequest;
  walkRequest = undefined;
  return request;
}

export function directionsBetween(provider: MapsProvider, from: string, to: string) {
  const a = encodeURIComponent(from);
  const b = encodeURIComponent(to);
  switch (provider) {
    case "Apple Maps": return `https://maps.apple.com/?saddr=${a}&daddr=${b}&dirflg=w`;
    case "Google Maps": return `https://www.google.com/maps/dir/?api=1&origin=${a}&destination=${b}&travelmode=walking`;
    case "Yandex": return `https://yandex.com/maps/?rtext=${a}~${b}&rtt=pd`;
  }
}
