import assert from "node:assert/strict";
import test from "node:test";
import { findPlaces, getWalk, rankWalks, walkingMinutes } from "../lib/walking.ts";

const start = { lat: 51.5073, lon: -0.1276 };
const end = { lat: 51.5083, lon: -0.1247 };
const signal = new AbortController().signal;
const from = [start.lon, start.lat];
const to = [end.lon, end.lat];

function stub(t, body, status = 200) {
  return t.mock.method(globalThis, "fetch", async () => Response.json(body, { status }));
}

function sample() {
  return { code: "Ok", routes: [{
    distance: 284.6, duration: 227.8,
    geometry: { coordinates: [from, to] },
    legs: [{ steps: [
      { mode: "walking", distance: 25, maneuver: { location: from, type: "depart", bearing_after: 45 } },
      { mode: "walking", distance: 259.6, name: "Strand", maneuver: { location: [-0.127, 51.508], type: "turn", modifier: "right" } },
      { mode: "walking", distance: 0, maneuver: { location: to, type: "arrive" } },
    ] }],
  }] };
}

test("nearby search looks for a tagged pharmacy, including names without the word pharmacy", async t => {
  const fetch = stub(t, { features: [
    { geometry: { coordinates: to }, properties: { name: "Boots", street: "Strand", city: "London" } },
    { geometry: { coordinates: [99, 130] }, properties: { name: "Invalid" } },
  ] });
  assert.deepEqual(await findPlaces("Pharmacy near me", start, signal),
    [{ ...end, name: "Boots", address: "Strand, London" }]);
  const [url, opts] = fetch.mock.calls[0].arguments;
  const parsed = new URL(url);
  assert.equal(parsed.pathname, "/reverse");
  assert.equal(parsed.searchParams.get("osm_tag"), "amenity:pharmacy");
  assert.equal(Number(parsed.searchParams.get("lat")), start.lat);
  assert.equal(Number(parsed.searchParams.get("lon")), start.lon);
  assert.equal(opts.signal, signal);
});

test("named searches encode the full name and omit coordinates without a supplied point", async t => {
  const fetch = stub(t, { features: [] });
  const name = "Museum & Gallery #2";
  assert.deepEqual(await findPlaces(name, undefined, signal), []);
  const url = new URL(fetch.mock.calls[0].arguments[0]);
  assert.equal(url.searchParams.get("q"), name);
  assert.equal(url.searchParams.has("lat"), false);
  assert.equal(url.searchParams.has("lon"), false);
});

test("the foot service returns a north-east start, named turn, endpoint and metric totals", async t => {
  const fetch = stub(t, sample());
  const walk = await getWalk(start, end, signal);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.match(url, /routed-foot\/route\/v1\/driving\/-0\.127600,51\.507300;-0\.124700,51\.508300/);
  assert.equal(options.signal, signal);
  assert.equal(walk.distance, 284.6);
  assert.equal(walk.duration, 227.8);
  assert.deepEqual(walk.path, [start, end]);
  assert.deepEqual(walk.steps.map(s => s.instruction), ["Head northeast", "Turn right onto Strand", "End of the walking route"]);
  assert.deepEqual(walk.steps[2].point, end);
});

test("missing points for nearby searches and invalid input never send a request", async t => {
  const fetch = stub(t, {});
  await assert.rejects(findPlaces("Nearest hospital", undefined, signal));
  await assert.rejects(findPlaces("   ", end, signal));
  await assert.rejects(getWalk({ ...start, lon: Infinity }, end, signal));
  assert.equal(fetch.mock.callCount(), 0);
});

test("an unusable response cannot produce a partial or driving route", async t => {
  for (const invalidate of [
    r => { r.distance = -1; },
    r => { r.duration = null; },
    r => { r.geometry.coordinates = [[0, 120], to]; },
    r => { r.legs[0].steps[1].mode = "driving"; },
    r => { r.legs[0].steps[1].distance = -3; },
    r => { r.legs[0].steps.pop(); },
  ]) {
    const data = sample();
    invalidate(data.routes[0]);
    const fetch = stub(t, data);
    await assert.rejects(getWalk(start, end, signal), /No usable walking route/);
    fetch.mock.restore();
  }
});

test("network and provider failures are not treated as empty search results", async t => {
  stub(t, {}, 503);
  await assert.rejects(findPlaces("Station", start, signal), /unavailable/);
  await assert.rejects(getWalk(start, end, signal), /unavailable/);
});

test("nearby searches stay local and sort candidates by actual straight-line distance", async t => {
  const fetch = stub(t, { features: [
    { geometry: { coordinates: [0.2, 53] }, properties: { name: "Another town" } },
    { geometry: { coordinates: to }, properties: { name: "Second" } },
    { geometry: { coordinates: [-0.127, 51.5073] }, properties: { name: "First" } },
  ] });
  for (const search of ["nearest clinic", "Central Coffee near me"]) {
    assert.deepEqual((await findPlaces(search, start, signal)).map(place => place.name), ["First", "Second"]);
  }
  assert.equal(new URL(fetch.mock.calls[0].arguments[0]).searchParams.get("osm_tag"), "amenity:clinic");
  assert.equal(new URL(fetch.mock.calls[1].arguments[0]).searchParams.get("q"), "Central Coffee");
  assert.equal((await findPlaces("Central Coffee", start, signal)).length, 3);
});

test("walking directions reject a route returned far from the chosen start or destination", async t => {
  stub(t, sample());
  const distant = { lat: 51.6, lon: -0.126 };
  await assert.rejects(getWalk(start, distant, signal), /misses one of the selected places/);
  await assert.rejects(getWalk(distant, end, signal), /misses one of the selected places/);
});

test("an invalid map service response gives accessible recovery guidance", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response("<html>Temporarily offline</html>"));
  await assert.rejects(findPlaces("Museum", start, signal), /Try again or open Maps/);
  await assert.rejects(getWalk(start, end, signal), /Try again or open Maps/);
});

test("pharmacies are ranked by walking time and unreachable routes are omitted", async t => {
  const fetch = stub(t, { code: "Ok", durations: [[420, null, 305, 0, "40"]] });
  const places = Array.from({ length: 5 }, (_, i) => ({...end, lon: end.lon + i / 1000, name: "P" + i, address: ""}));
  const ranked = await rankWalks(start, places, signal);
  assert.deepEqual(ranked.map(p => [p.name, p.walkingSeconds]), [["P2", 305], ["P0", 420]]);
  assert.equal(walkingMinutes(ranked[0].walkingSeconds), "5 minutes");
  assert.equal(walkingMinutes(62), "1 minute");
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(options.signal, signal);
  const target = new URL(url);
  assert.match(target.pathname, /^\/routed-foot\/table\/v1\/driving\/-0.127600,51.507300;/);
  assert.equal(target.searchParams.get("sources"), "0");
  assert.equal(target.searchParams.get("destinations"), "1;2;3;4;5");
  assert.equal(target.searchParams.get("radiuses"), "100;100;100;100;100;100");
});

test("incomplete results do not become guessed walking times", async t => {
  const fetch = stub(t, { code: "Ok", durations: [[230]] });
  const p = { ...end, name: "Boots", address: "" };
  assert.deepEqual(await rankWalks(start, [p], signal), [p]);
  assert.equal(fetch.mock.callCount(), 0);
  await assert.rejects(rankWalks(start, [p,p], signal), /compare walking times/);
});
