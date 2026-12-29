export type Point = { lat: number; lon: number };
export type Place = Point & { name: string; address: string };
export type Walk = {
  distance: number; // metres
  duration: number; // seconds
  path: Point[];
  steps: { instruction: string; distance: number; point: Point }[];
};

const categories = new Map([
  ["pharmacy", "amenity:pharmacy"], ["pharmacies", "amenity:pharmacy"], ["chemist", "amenity:pharmacy"],
  ["bus stop", "highway:bus_stop"], ["hospital", "amenity:hospital"], ["park", "leisure:park"],
  ["groceries", "shop:supermarket"], ["grocery store", "shop:supermarket"], ["supermarket", "shop:supermarket"],
  ["train station", "railway:station"], ["restaurant", "amenity:restaurant"], ["bank", "amenity:bank"],
  ["cafe", "amenity:cafe"], ["café", "amenity:cafe"], ["atm", "amenity:atm"], ["toilet", "amenity:toilets"],
  ["drugstore", "amenity:pharmacy"], ["clinic", "amenity:clinic"], ["doctor", "amenity:doctors"],
  ["bus station", "amenity:bus_station"], ["library", "amenity:library"], ["post office", "amenity:post_office"],
  ["restroom", "amenity:toilets"], ["toilets", "amenity:toilets"], ["public toilet", "amenity:toilets"],
  ["coffee shop", "amenity:cafe"], ["grocery", "shop:supermarket"], ["grocery shop", "shop:supermarket"],
  ["supermarkets", "shop:supermarket"], ["restaurants", "amenity:restaurant"], ["hotel", "tourism:hotel"],
  ["police station", "amenity:police"], ["parking", "amenity:parking"], ["gas station", "amenity:fuel"],
]);

function metersBetween(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const sinHalf = (degrees: number) => Math.sin(degrees * rad / 2) ** 2;
  const h = sinHalf(b.lat - a.lat) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * sinHalf(b.lon - a.lon);
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function valid(p: Point) {
  return Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180;
}

function point(coords: unknown): Point | null {
  if (!Array.isArray(coords)) return null;
  const p = { lon: coords[0], lat: coords[1] };
  return valid(p) ? p : null;
}

async function request(url: string, signal: AbortSignal) {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (typeof navigator !== "undefined" && navigator.product === "ReactNative") {
    headers["User-Agent"] = "NAVI-VICA/2.8 (assistive walking directions)";
  }
  const response = await fetch(url, { headers, signal });
  if (!response.ok) throw new Error("Map service unavailable. Try again later or open Maps.");
  try { return await response.json(); }
  catch { throw new Error("Couldn’t read the map response. Try again or open Maps."); }
}

const clean = (text: unknown): string => typeof text === "string" ? text.trim() : "";

type Feature = { properties?: Record<string, unknown>; geometry?: { coordinates?: unknown } };

function place(feature: Feature, fallback: string): Place[] {
  const location = point(feature?.geometry?.coordinates);
  const props = feature?.properties;
  if (!location || !props) return [];
  const street = [props.housenumber, props.street].map(clean).filter(Boolean).join(" ");
  const name = clean(props.name) || street || fallback;
  if (!name) return [];
  const address = [...new Set([street, props.locality, props.city, props.state, props.postcode, props.country]
    .map(clean).filter(part => part && part !== name))].join(", ");
  return [{ ...location, name, address }];
}

// Only call on explicit submission. Photon uses lon/lat in returned GeoJSON.
// Nearby categories need a tag, otherwise text search misses businesses named
// after a brand instead of the type of place.
export async function findPlaces(text: string, near: Point | undefined, signal: AbortSignal): Promise<Place[]> {
  const input = text.trim().replace(/\s+/g, " ").replace(/[.?!]+$/, "");
  const query = input.replace(/^(?:the )?(?:nearest|closest|nearby) /i, "").replace(/ (?:near me|nearby)$/i, "");
  if (!query) throw new Error("Enter a place or address.");
  if ((near && !valid(near)) || (!near && input !== query)) {
    throw new Error("Choose a starting point for a nearby search.");
  }
  const tag = near && categories.get(query.toLowerCase().replace(/^(?:the|a|an) /, ""));
  const search = tag ? "reverse?radius=5&osm_tag=" + encodeURIComponent(tag) : "api/?q=" + encodeURIComponent(query);
  const bias = near ? "&lat=" + near.lat.toFixed(4) + "&lon=" + near.lon.toFixed(4) : "";
  const result = await request("https://photon.komoot.io/" + search + "&limit=5&lang=en" + bias, signal);
  if (!Array.isArray(result?.features)) throw new Error("Couldn’t read these places. Try another search.");
  const places: Place[] = result.features.flatMap((f: Feature) => place(f, tag ? query : ""));
  // Photon treats the coordinates of a named search as a preference. A
  // "near me" request must not silently return another town or country.
  if (near && (tag || query !== input)) {
    return places.filter(p => metersBetween(near, p) <= 5000)
      .sort((a, b) => metersBetween(near, a) - metersBetween(near, b)).slice(0, 5);
  }
  return places.slice(0, 5);
}

type Step = {
  mode?: string; distance: number; name?: string;
  maneuver: { type: string; modifier?: string; location: unknown; bearing_after?: number; exit?: number };
};

const turns = new Map([
  ["left", "Turn left"], ["right", "Turn right"], ["straight", "Continue straight"],
  ["slight left", "Bear left"], ["slight right", "Bear right"], ["uturn", "Make a U-turn"],
  ["sharp left", "Turn sharply left"], ["sharp right", "Turn sharply right"],
]);

function instruction({ maneuver: m, name }: Step) {
  const street = clean(name);
  if (m.type === "arrive") return "End of the walking route";
  if (m.type === "depart") {
    const heading = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
    const direction = typeof m.bearing_after === "number" && heading[Math.round(m.bearing_after / 45) % 8];
    return (direction ? "Head " + direction : "Start walking") + (street ? " on " + street : "");
  }
  const modifier = m.modifier ?? "";
  let action = turns.get(modifier) ?? "Continue";
  if (m.type === "fork") action += " at the fork";
  if (m.type === "roundabout" || m.type === "rotary") {
    action = m.exit ? "At the roundabout, take exit " + m.exit : "Enter the roundabout";
  }
  if (m.type === "exit roundabout" || m.type === "exit rotary") action = "Leave the roundabout";
  return action + (street ? " onto " + street : "");
}

export async function getWalk(start: Point, end: Point, signal: AbortSignal): Promise<Walk> {
  if (!valid(start) || !valid(end)) throw new Error("Choose valid start and destination points.");
  // This server selects the foot profile by the routed-foot prefix. The OSRM
  // API path still calls the operation driving. Limit how far it snaps a pin.
  const coords = [start, end].map(p => p.lon.toFixed(6) + "," + p.lat.toFixed(6)).join(";");
  const result = await request("https://routing.openstreetmap.de/routed-foot/route/v1/driving/" + coords +
    "?steps=true&geometries=geojson&overview=full&radiuses=100;100", signal);
  const route = result?.routes?.[0];
  const geometry = route?.geometry?.coordinates;
  const maneuvers = route?.legs?.[0]?.steps;
  const unavailable = new Error("No usable walking route. Try a nearby entrance or open Maps.");
  if (result?.code !== "Ok" || !Number.isFinite(route?.distance) || route.distance <= 0 ||
      !Number.isFinite(route.duration) || route.duration <= 0 || !Array.isArray(geometry) || geometry.length < 2 ||
      !Array.isArray(maneuvers) || maneuvers[0]?.maneuver?.type !== "depart" ||
      maneuvers[maneuvers.length - 1]?.maneuver?.type !== "arrive") throw unavailable;
  const path = geometry.map(coords => {
    const p = point(coords);
    if (!p) throw unavailable;
    return p;
  });
  // Check the returned foot geometry independently of the requested snap
  // radius. Allow one meter for rounding of the coordinates in the request.
  if (metersBetween(path[0], start) > 101 || metersBetween(path[path.length - 1], end) > 101) {
    throw new Error("The walking route misses one of the selected places. Try a nearby entrance or open Maps.");
  }
  const steps = maneuvers.map((step: Step) => {
    const p = point(step?.maneuver?.location);
    if (!p || !clean(step.maneuver.type) || (step.mode && step.mode !== "walking") ||
        !Number.isFinite(step.distance) || step.distance < 0) throw unavailable;
    return { instruction: instruction(step), distance: step.distance, point: p };
  });
  return { distance: route.distance, duration: route.duration, path, steps };
}

export type NearbyPlace = Place & { walkingSeconds?: number };

// Compare actual pedestrian network times, not straight-line distance. The
// OSRM table returns null for disconnected walks. Never substitute a speed
// estimate or a driving route in that case.
export async function rankWalks(start: Point, places: Place[], signal: AbortSignal): Promise<NearbyPlace[]> {
  if (!valid(start) || !places.every(valid) || places.length > 5) throw new Error("Choose valid locations.");
  if (places.length < 2) return places;
  const points = [start, ...places];
  const coords = points.map(p => p.lon.toFixed(6) + "," + p.lat.toFixed(6)).join(";");
  const destinations = places.map((_, i) => i + 1).join(";");
  const result = await request("https://routing.openstreetmap.de/routed-foot/table/v1/driving/" + coords +
    "?sources=0&destinations=" + destinations + "&radiuses=" + points.map(() => 100).join(";"), signal);
  const row = result?.durations?.[0];
  if (result?.code !== "Ok" || !Array.isArray(row) || row.length !== places.length) {
    throw new Error("Couldn’t compare walking times. Choose a destination to try its route.");
  }
  return places.flatMap((place, i) => Number.isFinite(row[i]) && row[i] > 0
    ? [{ ...place, walkingSeconds: row[i] as number }] : [])
    .sort((a, b) => a.walkingSeconds - b.walkingSeconds);
}

export const walkingMinutes = (seconds: number) => {
  const count = Math.max(1, Math.round(seconds / 60));
  return count + (count === 1 ? " minute" : " minutes");
};
