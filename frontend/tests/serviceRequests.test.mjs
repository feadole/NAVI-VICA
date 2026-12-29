import test from "node:test";
import assert from "node:assert/strict";
import {
  handleServiceRequest, handleServiceAnswer, newDraft, parseServiceRequest, registerServiceCommands,
  resetServiceRequests, serviceAction, serviceLink, takeServiceRequest,
} from "../lib/serviceRequests.ts";
import { conversationRequest } from "../lib/voiceCommands.ts";

const place={lat:51.5,lon:-0.125,name:"Westminster",address:"London, UK"};
const other={lat:51.49,lon:-0.14,name:"Victoria",address:"London, UK"};

test("ride requests accept either pickup order, keep case and never infer coordinates",()=>{
  for (const phrase of [
    "Hey VICA, can you book me a ride from Victoria to Westminster?",
    "Call me a cab to Westminster from Victoria",
    "Order an Uber ride from Victoria to Westminster",
    "I want to request a taxi to Westminster from Victoria please.",
  ]) {
    const draft=parseServiceRequest(conversationRequest(phrase));
    assert.deepEqual(draft,{kind:"ride",provider:"Uber",query:"Westminster",pickup:"Victoria"});
    assert.equal(serviceLink(draft),null);
  }
  assert.equal(parseServiceRequest("get a ride from here to the park").pickup,"");
  assert.deepEqual(parseServiceRequest("Open rides and food"),newDraft("ride"));
  assert.deepEqual(parseServiceRequest("Call me an Uber"),newDraft("ride"));
});

test("emergency, contact, navigation, medicine and dictated messages do not start provider drafts",()=>{
  for (const phrase of ["order me an ambulance","call the paramedics","emergency","call Mom",
    "Find the nearest pharmacy","order my prescription","open Google Maps","Don't order pizza",
    "Read: Order pizza","How can I order food?","Tell me about Uber","Order 2 pills"]) {
    assert.equal(parseServiceRequest(phrase),undefined,phrase);
  }
});

test("Uber receives both selected place records, with pickup omitted when left to Uber",()=>{
  const draft=parseServiceRequest("Ride from Victoria to Westminster");
  const url = new URL(serviceLink(draft,{destination:place,pickup:other}));
  assert.equal(url.origin,"https://m.uber.com");
  assert.equal(url.pathname,"/looking");
  const to=JSON.parse(url.searchParams.get("drop[0]"));
  assert.deepEqual(to,{latitude:51.5,longitude:-0.125,addressLine1:"Westminster",addressLine2:"London, UK"});
  assert.equal(JSON.parse(url.searchParams.get("pickup")).addressLine1,other.name);
  assert.equal(serviceLink(draft,{destination:place}),null);
  assert.equal(serviceLink(draft,{destination:place,pickup:{...other,lat:NaN}}),null);
  const automatic={...draft,pickup:""};
  assert.equal(serviceLink(automatic,{destination:place,pickup:other}),null);
  assert.equal(new URL(serviceLink(automatic,{destination:place})).searchParams.has("pickup"),false);
});

test("food commands preserve the request and format an encoded provider search",()=>{
  assert.deepEqual(parseServiceRequest("Order me food"),newDraft("food"));
  assert.deepEqual(parseServiceRequest("Order food for me"),newDraft("food"));
  assert.equal(parseServiceRequest("Order from Uber Eats").query,"");
  const meal=parseServiceRequest("Order fish & chips on DoorDash");
  assert.equal(meal.query,"fish & chips");
  assert.equal(serviceLink(meal),"https://www.doordash.com/search/store/fish%20%26%20chips/");
  const restaurant=parseServiceRequest("Order food from Big A on Uber Eats");
  assert.equal(serviceLink(restaurant),"https://www.ubereats.com/search?q=Big%20A");
  assert.equal(serviceLink({...meal,query:".."}),null);
  assert.equal(serviceLink({...meal,provider:"Uber"}),null);
  assert.equal(serviceLink({...meal,query:""}),"https://www.doordash.com/");
  const replacement=new URL(serviceLink({...meal,provider:"Google Maps",query:"Lunch & dinner?x=1#test"}));
  assert.equal(replacement.origin,"https://www.google.com");
  assert.equal(replacement.searchParams.get("query"),"Lunch & dinner?x=1#test food delivery near me");
  assert.equal(replacement.hash,"");
});

test("Maps taxi search shares only the selected pickup area",()=>{
  const draft=parseServiceRequest("Get a ride from Victoria to Westminster");
  const link=serviceLink({...draft,provider:"Google Maps"},{destination:place,pickup:other});
  assert.equal(new URL(link).searchParams.get("query"),"taxi service near Victoria");
  assert.ok(!link.includes("Westminster"));
});

test("edits, address selections and generic confirmations cannot trigger a provider handoff",()=>{
  const ride=newDraft("ride");
  for (const text of ["yes","confirm","go ahead","order it","do it","book it"]) {
    assert.equal(serviceAction(text,ride).type,"repeat",text);
  }
  assert.deepEqual(serviceAction("Pick me up at King's Cross",ride),{type:"pickup",value:"King's Cross"});
  assert.deepEqual(serviceAction("Destination Euston",ride),{type:"query",value:"Euston"});
  assert.equal(serviceAction("Check addresses",ride).type,"check");
  assert.deepEqual(serviceAction("choose three",ride),{type:"choose",index:2});
  assert.equal(serviceAction("Cancel ride",ride).type,"cancel");
  assert.equal(serviceAction("Use Uber",ride).type,"provider");
  assert.equal(serviceAction("Open Uber",ride).type,"open");
  assert.equal(serviceAction("Don't open Uber",ride),undefined);
  assert.equal(serviceAction("Order food",ride).draft.kind,"food");
  assert.equal(serviceAction("Open Uber Eats",newDraft("food")).provider,"Uber Eats");
});

test("drafts are consumed once, expire, and cannot be approved after screen blur or sign-out",t=>{
  t.mock.timers.enable({apis:["Date"],now:100});
  t.after(resetServiceRequests);
  assert.equal(handleServiceRequest("Order pizza","/chat"),"open");
  assert.equal(takeServiceRequest().query,"pizza");
  assert.equal(takeServiceRequest(),undefined);
  handleServiceRequest("Order pizza","/home");
  t.mock.timers.tick(10001);
  assert.equal(takeServiceRequest(),undefined);
  const seen=[];
  const old=registerServiceCommands(()=>{throw Error("old handler")});
  const release=registerServiceCommands((raw,answer)=>{seen.push([raw,answer]);return true;});
  old();
  assert.equal(handleServiceRequest("Open Uber","/services"),"handled");
  assert.equal(handleServiceAnswer("London","/services"),true);
  assert.equal(handleServiceAnswer("London","/home"),false);
  release();
  assert.equal(handleServiceAnswer("London","/services"),false);
  handleServiceRequest("Ride to the pier","/home");
  registerServiceCommands(()=>true);
  resetServiceRequests();
  assert.equal(takeServiceRequest(),undefined);
  assert.equal(handleServiceAnswer("London","/services"),false);
  assert.deepEqual(seen,[["Open Uber",undefined],["London",true]]);
});
