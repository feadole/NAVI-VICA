import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import { createDeviceAuth, type DeviceAccount } from "./deviceAccountCore";
import { encryption, publishImport, registry } from "./deviceAccount.web";
import { byTime, validAppointment } from "./care";
import type { AppState, Profile } from "./store";

type Row = Record<string,unknown>;
type LegacyAccount = Row & { id:string; salt:string; pwHash:string };
const text = (value:unknown) => typeof value === "string" ? value.trim() : "";
const object = (value:unknown):Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
const hashId = (value:string) => bytesToHex(sha256(utf8ToBytes(value)));
const address = (value:unknown) => {
  const input = text(value).toLowerCase();
  return input.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input) ? input : "";
};
const number = (value:unknown) => {
  const input = text(value);
  const digits = input.replace(/\D/g,"");
  return /^\+?[\d ().-]+$/.test(input) && /^\d{7,15}$/.test(digits) ? digits : "";
};

// A phone-only account gets an internal lookup address. It uses exactly the
// same encrypted envelope and password check as email accounts.
export function loginAddress(identifier:string) {
  const phone = number(identifier);
  return phone ? hashId("navi-vica.phone.v1." + phone) + "@phone.invalid" : identifier;
}

type Failure = "credentials" | "previous" | "password" | "conflict" | "storage" | "data";
class ImportFailure extends Error {
  code: Failure;
  constructor(code: Failure) { super(code); this.code = code; }
}

export function legacyError(error:unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : "";
  switch (code) {
    case "credentials": return "Check your previous email or full phone number and password. Use the same browser and web address.";
    case "previous": return "This profile was already imported. Choose Sign in and use your email, or your full number for a phone-only account.";
    case "weak_password":
    case "password": return "Choose a new password of at least eight characters for your imported account.";
    case "user_already_exists":
    case "conflict": return "A profile with those details already exists. Your data hasn’t been replaced. Try signing in.";
    case "data": return "Couldn’t read this account’s saved records. The original records are unchanged.";
    default: return "Import couldn’t finish. Check browser storage and try again. Your original records are unchanged.";
  }
}

function accounts(): LegacyAccount[] {
  const rows: unknown = JSON.parse(localStorage.getItem("nv.accounts.v2") || "[]");
  if (!Array.isArray(rows)) return [];
  return rows.filter((entry): entry is LegacyAccount=>{
    const row = object(entry);
    return !row.cloud && !row.voiceOnly && typeof row.id === "string" && /^[\w-]{1,128}$/.test(row.id) &&
      row.id !== "guest" && !!(address(row.email) || number(row.phone)) &&
      typeof row.salt === "string" && /^[a-zA-Z0-9+/]{22}==$/.test(row.salt) &&
      typeof row.pwHash === "string" && /^[a-zA-Z0-9+/]{43}=$/.test(row.pwHash);
  });
}
export function legacyAvailable() {
  try { return !!globalThis.crypto?.subtle && accounts().length > 0; }
  catch { return false; }
}

async function verified(identifier:string, password:string) {
  const email = address(identifier), phone = number(identifier);
  const entries = accounts();
  const candidates = entries.filter(row=>email ? address(row.email)===email : phone && number(row.phone)===phone);
  const user = candidates[0];
  if (!password || candidates.length !== 1 || entries.filter(row=>row.id === user.id).length !== 1)
    throw new ImportFailure("credentials");
  // The original website passes the Base64 salt itself as UTF-8 bytes.
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw",encoder.encode(password),"PBKDF2",false,["deriveBits"]);
  const digest = new Uint8Array(await crypto.subtle.deriveBits({
    name:"PBKDF2",hash:"SHA-256",iterations:150000,salt:encoder.encode(user.salt),
  },key,256));
  const result=btoa(String.fromCharCode(...digest));
  digest.fill(0);
  if (result !== user.pwHash) throw new ImportFailure("credentials");
  return user;
}

function savedState(user: LegacyAccount):AppState {
  const get = (field:string) => localStorage.getItem("nv." + user.id + ".nv." + field);
  function json(key:string):unknown {
    const value = get(key);
    if (!value) return null;
    try { return JSON.parse(value); } catch { throw new ImportFailure("data"); }
  }
  function rows(key:string): Row[] {
    const value = json(key);
    if (value === null) return [];
    if (!Array.isArray(value)) throw new ImportFailure("data");
    return value.map(object);
  }
  const timestamp = (value:unknown) => typeof value === "number" && Number.isSafeInteger(value) &&
    value > 0 && value <= 8640000000000000 ? value : null;
  const measurement = (value:unknown) => typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
  const details = object(user.details), emergency = object(user.emergency);
  const card = object(json("mc")), last = object(json("vitals"));
  const language = get("lang") || "en";
  const focus = get("profile");
  const careProfile:Profile["careProfile"] = focus==="mobility" || focus==="cognitive" || focus==="health" ? focus : "vision";
  const rate = Number(get("rate") || 100), scale = Number(get("scale") || 100);
  const contacts:AppState["contacts"]=[];
  function addContact(contact: Row) {
    const name=text(contact.name), phone=text(contact.phone);
    if (!name || !number(phone) || contacts.some(c=>number(c.phone)===number(phone))) return;
    contacts.push({id:"contact-"+contacts.length,name,phone,relation:text(contact.rel)||undefined});
  }
  addContact(emergency);
  rows("sos").forEach(addContact);
  const written = (key:string,field:string) => rows(key).flatMap((item,i)=>{
    const createdAt=timestamp(item.t), body=text(item[field]);
    return body && createdAt ? [{id:key+"-"+i, text:body, createdAt}] : [];
  }).sort((a,b)=>b.createdAt-a.createdAt);
  const appointments = rows("appts").flatMap((item,i)=>{
    const title = text(item.label), when=text(item.when);
    const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::[0-5]\d)?$/.exec(when);
    return title && match && validAppointment(match[1],match[2])
      ? [{id:"appt-"+i,title,date:match[1],time:match[2]}] : [];
  }).sort(byTime);
  const events = rows("log").flatMap(item=>{
    const at = timestamp(item.t), kind = text(item.kind);
    return at && kind ? [{at,kind,detail:text(item.detail)}] : [];
  });
  const vitalsLog = rows("vitlog").flatMap(item=>{
    const at=timestamp(item.at);
    const pulse=measurement(item.pulse),sys=measurement(item.sys),dia=measurement(item.dia);
    // Earlier logs didn't distinguish manual and bracelet readings.
    return at && (pulse || sys || dia) ? [{at,pulse:pulse??undefined,sys:sys??undefined,dia:dia??undefined}] : [];
  });
  return {
    profile:{
      name:text(user.name).slice(0,40), homeAddress:text(details.home),
      language:/^(en|ru|tr|ar|fr|de|es|pt|zh|ja|ko|hi|it|nl|sv|pl|uk|fa)$/.test(language) ? language : "en",
      careProfile, hapticFeedback:get("haptic")!=="0",
      voiceRate:rate<93 ? .85 : rate>107 ? 1.15 : 1,
      textScale:scale>122 ? 1.3 : scale>107 ? 1.15 : 1,
      conditions:Array.isArray(user.conditions) ? user.conditions.map(text).filter(Boolean) : [],
      // Never reinstate old monitoring, location or microphone permissions.
      setupDone:true,permissions:{},
      care:{
        notes:written("notes","text"), symptoms:written("sym","what"), appointments,
        health:{bloodGroup:text(card.blood)||text(details.blood), allergies:text(card.allergy)||text(details.allergy),
          conditions:text(card.cond),medications:text(details.meds)},
      },
    },
    // Import reminder schedules only. A legacy "taken" flag has no reliable
    // dose timestamp, and a web alarm is not a native notification.
    medicines:rows("alarms").flatMap((item,i)=>{
      const name=text(item.label),time=text(item.time);
      if (!name || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return [];
      const [hour,minute]=time.split(":").map(Number);
      return [{id:"medicine-"+i,name,hour,minute}];
    }),
    contacts,events,vitalsLog,
    vitals:{pulse:measurement(last.pulse),sys:measurement(last.sys),dia:measurement(last.dia),
      at:timestamp(last.at),source:last.source==="manual" || last.source==="bracelet" ? last.source : null},
  };
}

export async function importPrevious(identifier:string, password:string, newPassword?:string):Promise<DeviceAccount> {
  const user = await verified(identifier,password);
  const source = "navi-vica.import.v1." + hashId(user.id);
  if (await registry.read(source)) throw new ImportFailure("previous");
  const chosen = newPassword || password;
  if (chosen.trim().length<8) throw new ImportFailure("password");
  const email=address(user.email);
  const state=savedState(user);
  let index="", envelope="";
  // Stage a fresh vault. The account isn't visible to another tab before the
  // ciphertext exists. Publishing the account and source marker is atomic.
  const create=createDeviceAuth({
    read:registry.read,
    async add(key,value){ index=key; envelope=value; return true; },
  },encryption);
  const profile=await create("signUp",email||loginAddress(text(user.phone)),chosen,state.profile.name);
  const key="navi-vica-state-v1.account."+encodeURIComponent(profile.id);
  const sealed=await profile.vault.seal(JSON.stringify(state));
  if (localStorage.getItem(key)!==null) throw new ImportFailure("conflict");
  // Abort rather than importing a profile removed or edited during sign-in.
  if (!accounts().some(row=>JSON.stringify(row)===JSON.stringify(user))) throw new ImportFailure("credentials");
  localStorage.setItem(key,sealed);
  try { await publishImport(index,envelope,source); }
  catch (error) {
    if (localStorage.getItem(key)===sealed) localStorage.removeItem(key);
    if (error instanceof DOMException && error.name==="ConstraintError") throw new ImportFailure("conflict");
    throw new ImportFailure("storage");
  }
  return {...profile,email:email||text(user.phone)};
}
