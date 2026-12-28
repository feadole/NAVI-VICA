import test from "node:test";
import assert from "node:assert/strict";
import {
  directionsBetween, mapLink, queueDestination, requestedDestination,
  takeDestination, prepareWalk, takeWalkRequest,
} from "../lib/directions.ts";

test("speech and typing preserve a destination, even when it contains an emergency number", () => {
  assert.equal(requestedDestination("Hey VICA, take me to the pharmacy."), "pharmacy");
  assert.equal(requestedDestination("Walk me to 112 North Road, please."), "112 North Road");
  assert.equal(requestedDestination("Find a pharmacy"), "pharmacy");
  assert.equal(requestedDestination("Where is the nearest hospital?"), "nearest hospital");
  assert.equal(requestedDestination("Take me home!"), "home");
  assert.equal(requestedDestination("Open navigation"), "");
  assert.equal(requestedDestination("Go to home screen"), null);
  assert.equal(requestedDestination("Have I taken my medicine?"), null);
});

test("requests are handed off once without adding addresses to navigation history", () => {
  queueDestination("112 North Road");
  assert.equal(takeDestination(), "112 North Road");
  assert.equal(takeDestination(), null);
  prepareWalk("112 North Road", "Apple Maps");
  assert.deepEqual(takeWalkRequest(), { destination: "112 North Road", provider: "Apple Maps" });
  assert.equal(takeWalkRequest(), undefined);
});

test("categories go to search and named places go to a walking route", () => {
  assert.match(mapLink("Google Maps", "pharmacy"), /maps\/search/);
  assert.match(mapLink("Yandex", "Grocery store near me"), /\?text=/);
  assert.match(mapLink("Apple Maps", "Park"), /\?q=/);
  const name = "Café One & Two #1";
  const google = new URL(mapLink("Google Maps", name));
  assert.equal(google.searchParams.get("destination"), name);
  assert.equal(google.searchParams.get("travelmode"), "walking");
  assert.match(mapLink("Apple Maps", name), /dirflg=w/);
  assert.match(mapLink("Yandex", "A~B"), /rtext=~A%7EB&rtt=pd/);
  assert.throws(() => mapLink("Apple Maps", " "));
});

test("map handoff includes both confirmed endpoints", () => {
  const from = "51.5,-0.1", to = "51.6,-0.2";
  for (const provider of ["Apple Maps", "Google Maps", "Yandex"]) {
    const decoded = decodeURIComponent(directionsBetween(provider, from, to));
    assert.ok(decoded.includes(from) && decoded.includes(to));
    assert.match(decoded, /dirflg=w|travelmode=walking|rtt=pd/);
  }
});
