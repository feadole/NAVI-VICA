export type MapsProvider = "Apple Maps" | "Google Maps" | "Yandex";

// A category needs a place picker. Never choose a particular business on the
// user's behalf. An address or a named place can go straight to route review.
export function isPlaceSearch(destination: string) {
  const text = destination.trim().replace(/[.?!]+$/, "");
  return /\b(near me|nearby|nearest|closest)\b/i.test(text) ||
    /^(?:(?:a|an|the) )?(?:pharmac(?:y|ies)|chemist|drugstore|shops?|grocery(?: store| shop)?|groceries|supermarkets?|hospital|clinic|doctor|bus stop|train station|bus station|park|bank|atm|restaurants?|caf[eé]|food|restroom|toilet|gas station|police station|airport|library|post office|store|school|hotel|church|mosque|parking)$/i.test(text);
}

export function mapLink(provider: MapsProvider, destination: string): string {
  const name = destination.trim();
  if (!name) throw new Error("Missing destination");
  const search = isPlaceSearch(name);
  // Tilde separates route waypoints in Yandex Maps.
  const q = encodeURIComponent(name).replace(/~/g, "%7E");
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
  if (/^(?:(?:open|show) )?(?:navigation|navigate|maps?|directions|walking directions|take me|guide me|where to)$/i.test(request)) return "";
  if (/^(?:go|take me|walk me|navigate|guide me) (?:back )?home$/i.test(request)) return "home";
  if (/^(?:the )?(?:nearest|closest)\b/i.test(request)) return request;
  const match = request.match(/^(?:(?:take me|walk me|guide me|navigate|go|how (?:do|can) i get) to|(?:(?:get|show|give)(?: me)? )?(?:walking )?directions to|where (?:is|are)|find(?: me)?|search for) (.+)$/i);
  if (!match) return null;
  const dest = match[1].trim();
  if (/^home screen$/i.test(dest)) return null;
  return isPlaceSearch(dest) ? dest.replace(/^(?:the|a|an) /i, "") : dest;
}

// Hand off a private address once, without putting it into URLs, navigation
// history or persisted preferences. Only an explicit Save home persists it.
let pending: string | null = null;
export function queueDestination(destination: string) {
  pending = destination;
}
export function takeDestination() {
  const destination = pending;
  pending = null;
  return destination;
}

type WalkRequest = { destination: string; provider: MapsProvider };
let walkRequest: WalkRequest | undefined;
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
