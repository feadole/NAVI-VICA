export type MapsProvider = "Apple Maps" | "Google Maps" | "Yandex";
export type MapMode = "walking" | "transit" | "driving";
type NavigationRequest = { destination: string; mode: MapMode; google?: "map" | "search" | "directions" };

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

// https://developers.google.com/maps/documentation/urls/get-started
// A Maps URL works with the Google app and the browser. The service chooses
// its starting point. Only directionsBetween explicitly shares an origin.
export const googleMap = "https://www.google.com/maps/@?api=1&map_action=map";

export function mapLink(provider: MapsProvider, destination: string, mode: MapMode = "walking", find = false): string {
  const name = destination.trim();
  if (!name) throw new Error("Missing destination");
  const search = find || isPlaceSearch(name);
  // Tilde separates route waypoints in Yandex Maps.
  const q = encodeURIComponent(name).replace(/~/g, "%7E");
  if (mode === "transit" && !find) {
    if (search) throw new Error("Transit needs a named destination or address.");
    if (!supportsTransit(provider)) throw new Error("Choose another map for transit.");
    return provider === "Apple Maps"
      ? `https://maps.apple.com/directions?destination=${q}&mode=transit`
      : `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=transit`;
  }
  switch (provider) {
    case "Apple Maps":
      return search ? `https://maps.apple.com/?q=${q}` : `https://maps.apple.com/?daddr=${q}&dirflg=${mode === "driving" ? "d" : "w"}`;
    case "Google Maps":
      return search
        ? `https://www.google.com/maps/search/?api=1&query=${q}`
        : `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=${mode}`;
    case "Yandex":
      return search ? `https://yandex.com/maps/?text=${q}` : `https://yandex.com/maps/?rtext=~${q}&rtt=${mode === "driving" ? "auto" : "pd"}`;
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

// A Google Maps request must reach the review screen before any nearby
// pharmacy lookup or location request. Avoid interpreting ordinary dictation,
// negatives or unrelated provider names as navigation commands.
export function requestedGoogleMaps(raw: string): NavigationRequest | null {
  const text = raw.trim().replace(/\s+/g, " ").replace(/[.?!]+$/, "").replace(/,? please$/i, "")
    .replace(/^(?:(?:hey )?(?:vi[ck]a|veeka|vaika)[,!]? |(?:please|can you|could you) )+/i, "");
  const search = text.match(/^(?:search|look on|look in) google maps? for (.+)$/i);
  if (search) return {destination:search[1], mode:"walking", google:"search"};
  const prefix = text.match(/^(?:(?:open(?: in)?|launch|use|show(?: me)?|go to|switch to) )?google maps?(?:[,.:]? (?:and |to |for )?(.+))?$/i);
  const suffix = text.match(/^(.+?) (?:with|on|in|using|via|through|by) google maps?$/i);
  if (prefix && !prefix[1]) return { destination:"", mode:"walking", google:"map" };
  const query = (prefix?.[1] || suffix?.[1] || text).replace(/^(?:show me |give me |get me |get |find )(?=(?:(?:walking|driving|transit) )?directions)/i, "");
  const drive = query.match(/^(?:drive(?: me)?|driving (?:directions|route)|car directions) to (.+)$/i)
    ?? query.match(/^(?:navigate|go|take me|directions) to (.+?) (?:by car|driving)$/i);
  if (drive) return {destination:drive[1], mode:"driving", google:"directions"};
  if (!prefix && !suffix) return null;
  if (/^(?:on foot|walking(?: directions)?|directions|driving(?: directions)?|by car)$/i.test(query))
    return {destination:"", mode:/^(?:driving|by car)/i.test(query) ? "driving" : "walking", google:"directions"};
  const transit = requestedTransit(query);
  if (transit !== null) return {destination:transit, mode:"transit", google:"directions"};
  const find = /^(?:find|look (?:up|for)|search(?: for)?|where (?:is|are)|show(?: me)?) /i.test(query);
  const destination = requestedDestination(query) ??
    query.match(/^(?:look (?:up|for)|search|show(?: me)?|direct me to|route to) (.+)$/i)?.[1] ??
    (prefix ? query : null);
  if (destination === null || /^(?:don['’]t|do not|never|cancel)\b/i.test(destination)) return null;
  const nearby = wantsNearestPharmacy(destination);
  return {
    destination:nearby ? "pharmacy near me" : destination,
    mode:"walking",
    google:find || nearby || isPlaceSearch(destination) ? "search" : "directions",
  };
}

export function queueGoogleMaps(text: string) {
  const request = requestedGoogleMaps(text);
  if (!request) return false;
  pending = request;
  return true;
}

// Hand off a private address once, without putting it into URLs, navigation
// history or persisted preferences. Only an explicit Save home persists it.
let pending: NavigationRequest | null = null;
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

// Restrict every confirmed handoff to a known map host. Keep route or
// destination text as encoded data and reject oversized links before opening.
export function validMapUrl(provider: MapsProvider, url: string) {
  if (url.length > 2048) return false;
  const paths = {
    "Google Maps": ["https://www.google.com/maps/dir/?api=1&", "https://www.google.com/maps/search/?api=1&", googleMap],
    "Apple Maps": ["https://maps.apple.com/?", "https://maps.apple.com/directions?"],
    "Yandex": ["https://yandex.com/maps/?"],
  };
  return paths[provider].some(prefix=>url.startsWith(prefix));
}

export function mapReviewCommand(text: string) {
  if (/^(?:confirm (?:the )?(?:google )?maps?|yes,? open (?:the )?(?:google )?maps?|open here)$/i.test(text)) return "confirm";
  if (/^(?:no|no thanks|cancel(?: map)?|never ?mind|go back|back)$/i.test(text)) return "cancel";
  if (/^(?:repeat|repeat that|say that again|what can i say)$/i.test(text)) return "repeat";
  return null;
}
