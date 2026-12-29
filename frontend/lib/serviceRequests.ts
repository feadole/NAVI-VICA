import type { Place } from "./walking";

export type Service = "ride" | "food";
export type Provider = "Uber" | "Uber Eats" | "DoorDash" | "Google Maps";
export type Draft = { kind: Service; provider: Provider; query: string; pickup: string };
export type Stops = { destination: Place; pickup?: Place };
export const providers: Record<Service, Provider[]> = {
  ride: ["Uber", "Google Maps"],
  food: ["DoorDash", "Uber Eats", "Google Maps"],
};

export function newDraft(kind: Service): Draft {
  return { kind, provider: providers[kind][0], query:"", pickup:"" };
}

const clean = (raw:string) => raw.trim().replace(/\s+/g," ").replace(/[.!?]+$/, "").replace(/,? please$/i,"").trim();
const pickup = (value:string) => /^(?:here|my (?:current )?location|current location)$/i.test(value) ? "" : value;
const providerName = (name:string) => providers.food.concat("Uber")
  .find(item=>item.toLowerCase().replace(/ /g,"")===name.toLowerCase().replace(/ /g,""));

// Only user input handled by the signed-in conversation can start a draft.
// A request to order creates an editable form, never a transaction.
export function parseServiceRequest(raw:string): Draft | undefined {
  const text = clean(raw).replace(/^(?:i (?:need|want|would like) to |i['’]d like to |help me (?:to )?)(?=order|book|request|arrange|get|find|call|reserve|open|hail|place )/i,"");
  if (!text || text.length>275 || /\b(?:ambulances?|emergency|paramedics?|prescriptions?|medication|medicine|pills?)\b/i.test(text)) return;
  if (/^(?:(?:open|show|go to) )?(?:services|rides? (?:&|and) food|rides?|ride booking)$/i.test(text)) return newDraft("ride");
  if (/^(?:(?:open|show|go to) )?(?:food|food orders?|food delivery|order food|delivery)$/i.test(text)) return newDraft("food");

  const ride = text.match(/^(?:(?:order|book|request|arrange|get|find|call|reserve|open|hail)(?: me)? |i (?:need|want|would like) |i['’]d like )?(?:(?:a|an|my) )?(?:ride|taxi|cab|uber(?: ride)?|rideshare)(?: for me)?(?: (?:with|on|via) uber)?(?: (from|to) (.+))?$/i);
  if (ride) {
    const draft=newDraft("ride");
    const from = ride[1]?.toLowerCase()==="from";
    const places=(ride[2] || "").replace(/ (?:with|on|via) uber$/i,"").split(from ? / to /i : / from /i,2);
    draft.pickup=pickup(places[from?0:1] || "");
    draft.query=places[from?1:0] || "";
    return draft;
  }

  if (/^order(?: me)? (?:(?:a|an|my) )?(?:taxi|cab|ride|rideshare|it|uber(?! ?eats))\b/i.test(text)) return;
  const food = text.match(/^(?:order(?: me)?|place (?:an? |my )?(?:food )?order(?: for)?|(?:get|bring|deliver|find|buy)(?: me)? (?:some )?food|i (?:need|want|would like) (?:some )?food|i(?:['’]m| am) hungry|(?:open |use )?(?:uber ?eats|door ?dash))(?: (.+))?$/i);
  if (!food) return;
  const draft=newDraft("food");
  const provider=text.match(/(?:^| )(uber ?eats|door ?dash)$/i)?.[1];
  if (provider) draft.provider=providerName(provider) || draft.provider;
  const item=(food[1] || "").replace(/(?:^| )for me$/i,"")
    .replace(/(?:^| )(?:with|on|via|through|using|from) (?:uber ?eats|door ?dash)$/i,"")
    .replace(/^(?:(?:some |my )?food )(?:from |for )?/i,"").replace(/^(?:from|for) /i,"").trim();
  draft.query=/^(?:some |my |the )?(?:food|foods|food delivery|meal|a meal|something to eat)$/i.test(item) ? "" : item;
  return draft;
}

export type ServiceAction =
  | { type:"draft"; draft:Draft }
  | { type:"provider" | "open"; provider:Provider }
  | { type:"pickup" | "query"; value:string }
  | { type:"check" | "repeat" | "edit" | "cancel" | "choices" | "emptyUber" }
  | { type:"choose"; index:number };

export function serviceAction(raw:string, draft:Draft): ServiceAction | undefined {
  const text=clean(raw);
  if (/^(?:cancel(?: (?:the |my )?(?:ride|order|request|draft|taxi|food order))?|never ?mind|discard(?: draft)?|start over|no)$/i.test(text)) return {type:"cancel"};
  if (/^(?:read (?:it|that) back|repeat(?: that)?|review(?: my)?(?: ride| order| request| details)?|yes|confirm|go ahead|do it|book it|order it)$/i.test(text)) return {type:"repeat"};
  if (/^(?:change|show|choose|list)(?: the| my)? (?:provider|providers|services|other options|apps)$/i.test(text)) return {type:"choices"};
  if (/^(?:stop search|(?:edit|change)(?: my| the)?(?: details| ride| order| addresses)?)$/i.test(text)) return {type:"edit"};
  const match=text.match(/^(?:(open|continue (?:with|to|in)|use|choose|select|switch to) )?(uber|uber ?eats|door ?dash|google maps|nearby taxis|local taxis|nearby restaurants)$/i);
  if (match) {
    const provider=providerName(match[2]) || "Google Maps";
    const open=match[1] && /^(?:open|continue)/i.test(match[1]);
    return {type:open?"open":"provider",provider};
  }
  const next=parseServiceRequest(text);
  if (next) return {type:"draft",draft:next};
  if (draft.kind==="ride") {
    if (/^(?:check|search|look up|find|verify)(?: the| my| these)? (?:addresses|address|stops|destination|locations)$/i.test(text)) return {type:"check"};
    if (/^open uber without (?:the |my )?(?:addresses|stops)$/i.test(text)) return {type:"emptyUber"};
    const choice=text.match(/^(?:(?:choose|pick|select|use|option|number) )?(?:number )?(1|2|3|4|5|one|two|three|four|five)$/i)?.[1];
    if (choice) return {type:"choose",index:/^\d$/.test(choice)?Number(choice)-1:["one","two","three","four","five"].indexOf(choice.toLowerCase())};
    if (/^(?:use (?:my )?(?:current )?location|clear (?:the )?pick[ -]?up|set pick[ -]?up in uber)$/i.test(text)) return {type:"pickup",value:""};
    const from=text.match(/^(?:pick me up (?:at|from)|from|(?:change |set )?(?:my )?pick[ -]?up(?: address)?(?: is| at| to)?) (.+)$/i);
    if (from) return {type:"pickup",value:pickup(from[1])};
    const to=text.match(/^(?:to|(?:change |set )?(?:my )?(?:destination|drop[ -]?off)(?: is| at| to)?) (.+)$/i);
    if (to) return {type:"query",value:to[1]};
  } else {
    const query=text.match(/^(?:i (?:would like|want)|i['’]d like|change (?:my |the )?order to|food|dish|restaurant|search for) (.+)$/i);
    if (query) return {type:"query",value:query[1]};
  }

}

export const addressLabel=(place:Place)=>[place.name,place.address].filter(Boolean).join(", ");
const encode=encodeURIComponent;
export const emptyUber="https://m.uber.com/";
function uberPlace(place:Place) {
  if (!Number.isFinite(place.lat) || !Number.isFinite(place.lon) || Math.abs(place.lat)>90 || Math.abs(place.lon)>180 || !place.name.trim()) return null;
  return encode(JSON.stringify({latitude:place.lat,longitude:place.lon,addressLine1:place.name,addressLine2:place.address}));
}

// https://developer.uber.com/docs/riders/ride-requests/tutorials/deep-links/introduction
// Uber needs actual coordinates. No ambiguous address-only pins and no automatic
// selection of a pickup, fare, payment method, or ride product.
export function serviceLink(draft:Draft, stops?:Stops): string | null {
  const {provider,kind}=draft;
  const query=draft.query.trim(), from=draft.pickup.trim();
  if (!providers[kind].includes(provider) || query.length>180 || from.length>180) return null;
  try {
    let url:string;
    if (provider==="Uber") {
      if (!query || !stops || !!from!==!!stops.pickup) return null;
      const end=uberPlace(stops.destination);
      const start=stops.pickup && uberPlace(stops.pickup);
      if (!end || start===null) return null;
      url=emptyUber+"looking?"+(start?"pickup="+start+"&":"")+"drop[0]="+end;
    } else if (provider==="Google Maps") {
      const term=kind==="food" ? (query+" food delivery near me").trim() : "taxi service near "+(from||"me");
      url="https://www.google.com/maps/search/?api=1&query="+encode(term);
    } else {
      if (!query) return provider==="DoorDash" ? "https://www.doordash.com/" : "https://www.ubereats.com/";
      if (/^\.+$/.test(query)) return null;
      url=provider==="DoorDash" ? "https://www.doordash.com/search/store/"+encode(query)+"/"
        : "https://www.ubereats.com/search?q="+encode(query);
    }
    return url.length<=2048 ? url : null;
  } catch { return null; }
}

let pending: {draft:Draft; expires:number} | undefined;
type Command = (text:string,answer?:boolean)=>boolean;
let active: Command | undefined;

export function resetServiceRequests() { pending=undefined; active=undefined; }

export function registerServiceCommands(handler:Command) {
  active=handler;
  return ()=>{if(active===handler) active=undefined;};
}

export function takeServiceRequest() {
  const request=pending;
  pending=undefined;
  return request && request.expires>Date.now() ? request.draft : undefined;
}

export function handleServiceRequest(text:string,path:string):"handled"|"open"|undefined {
  if (path==="/services" && active?.(text)) return "handled";
  const draft=parseServiceRequest(text);
  if (!draft) return;
  pending={draft,expires:Date.now()+10000};
  return "open";
}


// Called only after regular commands (including emergency help) have had
// priority. Keep answers to the focused request out of the AI fallback.
export function handleServiceAnswer(raw:string,path:string):boolean {
  const text=clean(raw);
  return path==="/services" && !!text && !!active?.(text,true);
}
