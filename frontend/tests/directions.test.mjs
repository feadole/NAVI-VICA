import test from "node:test";
import assert from "node:assert/strict";
import {
  googleMap, requestedGoogleMaps, queueGoogleMaps, mapReviewCommand, validMapUrl,
  directionsBetween, mapLink, queueDestination, requestedDestination, wantsNearestPharmacy,
  takeDestination, prepareWalk, takeWalkRequest, requestedTransit, takeNavigationRequest,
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

test("transit voice requests preserve destinations and do not turn bus stop searches into routes", () => {
  assert.equal(requestedTransit("Transit"), "");
  assert.equal(requestedTransit("Hey Vica, take me to Central Park by bus."), "Central Park");
  assert.equal(requestedTransit("Show me public transport directions to 112 North Rd"), "112 North Rd");
  assert.equal(requestedTransit("Train to King's Cross"), "King's Cross");
  for (const phrase of ["Find a bus stop", "Walk me to Oxford", "Book a cab", "Open Google Maps"]) {
    assert.equal(requestedTransit(phrase), null);
  }
  queueDestination("Central Park", "transit");
  assert.deepEqual(takeNavigationRequest(), { destination: "Central Park", mode: "transit" });
  assert.equal(takeNavigationRequest(), null);
});

test("transit shares only a named destination with a supported provider, excluding the user's location", () => {
  const name = "Café & Library #3?origin=unwanted&mode=walking";
  const google = new URL(mapLink("Google Maps", name, "transit"));
  assert.equal(google.origin + google.pathname, "https://www.google.com/maps/dir/");
  assert.deepEqual(Object.fromEntries(google.searchParams), { api: "1", destination: name, travelmode: "transit" });
  const apple = new URL(mapLink("Apple Maps", name, "transit"));
  assert.equal(apple.origin + apple.pathname, "https://maps.apple.com/directions");
  assert.deepEqual(Object.fromEntries(apple.searchParams), { destination: name, mode: "transit" });
  assert.throws(() => mapLink("Google Maps", "nearest pharmacy", "transit"));
  assert.throws(() => mapLink("Apple Maps", "", "transit"));
  assert.throws(() => mapLink("Yandex", "Central Park", "transit"));
});

test("everyday walking requests preserve the actual place and leave other commands untouched", () => {
  assert.equal(requestedDestination("Let's walk together to Central Station"), "Central Station");
  assert.equal(requestedDestination("I want to go to 24 Pine Street on foot!"), "24 Pine Street");
  assert.equal(requestedDestination("Plan a walk to the hospital"), "hospital");
  assert.equal(requestedDestination("Let's go together"), "");
  assert.equal(requestedDestination("Stop guidance"), null);
  assert.equal(requestedDestination("How far to the next turn?"), null);
});

test("only explicit nearby pharmacy requests use an immediate location lookup", () => {
  for (const command of [
    "Find the nearest pharmacy to me.", "Pharmacy near me", "Take me to the closest pharmacy",
    "Find a pharmacy within five minutes", "Hey VICA, can you find a pharmacy a 5-minute walk away?",
    "Nearest chemist", "Find nearby pharmacies", "Please find the nearest drugstore, please.",
    "Where is the closest pharmacy to my current location?",
  ]) assert.equal(wantsNearestPharmacy(command), true, command);
  for (const command of [
    "Find a pharmacy", "Find the nearest hospital", "What did I ask about the nearest pharmacy?",
    "Don’t find a pharmacy near me", "Nearest pharmacy to Union Square", "Nearest pharmacy in Madrid",
    "Take me to the Pharmacy Museum", "Open Google Maps", "Find a pharmacy in five minutes",
  ]) assert.equal(wantsNearestPharmacy(command), false, command);
});

test("explicit Google Maps requests preserve mode and destination for a single review", () => {
  for (const [command, destination, mode, google] of [
    ["Open Google Maps", "", "walking", "map"],
    ["Google maps to 112 North Road", "112 North Road", "walking", "directions"],
    ["Navigate to Tower Bridge with Google Maps", "Tower Bridge", "walking", "directions"],
    ["Navigate home using Google Maps", "home", "walking", "directions"],
    ["Hey Veeka, find the nearest pharmacy on Google Maps", "pharmacy near me", "walking", "search"],
    ["Search Google Maps for an Italian restaurant", "an Italian restaurant", "walking", "search"],
    ["Find Café One & Two in Google Maps", "Café One & Two", "walking", "search"],
    ["Take me to King's Cross by train via Google Maps", "King's Cross", "transit", "directions"],
    ["Use Google Maps for driving directions to Lagos", "Lagos", "driving", "directions"],
    ["Drive me to 15 Rose Road", "15 Rose Road", "driving", "directions"],
    ["Hey Vaika, open Google Maps and show me transit directions to Oxford", "Oxford", "transit", "directions"],
  ]) {
    assert.equal(queueGoogleMaps(command), true, command);
    assert.deepEqual(takeNavigationRequest(), {destination, mode, google}, command);
    assert.equal(takeNavigationRequest(), null);
  }
  for (const command of ["Find the nearest pharmacy", "Call an ambulance", "Don't open Google Maps",
    "Read this aloud in Google Maps", "Book me a ride", "Can you explain Google Maps?", "Confirm map"]) {
    assert.equal(requestedGoogleMaps(command), null, command);
  }
});

test("Google Maps links encode only approved parameters and use the selected service", () => {
  const name = "Café #3?origin=London&travelmode=transit";
  assert.equal(googleMap, "https://www.google.com/maps/@?api=1&map_action=map");
  const search = new URL(mapLink("Google Maps", name, "walking", true));
  assert.equal(search.pathname, "/maps/search/");
  assert.deepEqual(Object.fromEntries(search.searchParams), {api:"1", query:name});
  const drive = new URL(mapLink("Google Maps", name, "driving"));
  assert.equal(drive.pathname, "/maps/dir/");
  assert.deepEqual(Object.fromEntries(drive.searchParams), {api:"1", destination:name, travelmode:"driving"});
  assert.ok(validMapUrl("Google Maps", drive.href));
  assert.ok(validMapUrl("Google Maps", googleMap));
  for (const other of ["http://www.google.com/maps/", "https://www.google.com.evil.example/maps/",
    "https://www.google.com/url", "https://www.google.com/maps/../url", mapLink("Apple Maps", name), mapLink("Google Maps", name.repeat(60))]) {
    assert.equal(validMapUrl("Google Maps", other), false);
  }
});

test("opening a map requires an explicit confirmation, separate from a search or route request", () => {
  for (const word of ["Confirm map", "Confirm Google Maps", "Yes, open Google Maps", "Open here"])
    assert.equal(mapReviewCommand(word), "confirm");
  for (const word of ["Cancel", "Go back", "No", "Never mind"]) assert.equal(mapReviewCommand(word), "cancel");
  assert.equal(mapReviewCommand("Repeat"), "repeat");
  for (const word of ["Yes", "Open Google Maps", "Do not confirm map", "Read confirm map", "Start guidance", "Take me there"])
    assert.equal(mapReviewCommand(word), null);
});
