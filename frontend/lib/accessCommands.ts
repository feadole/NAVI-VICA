// The signed-out assistant has a deliberately small vocabulary. It can run
// enrollment and verification but cannot reach authenticated tools or records.
export type AccessState = {
  step: "welcome" | "name" | "checkName" | "address" | "checkAddress" | "verify" | "password";
  creating: boolean;
  method: "device" | "email";
  name: string;
  email: string;
};
export const initialAccess: AccessState = {step:"welcome",creating:false,method:"email",name:"",email:""};
export type AccessOptions = { available:boolean; enrolled:boolean; native:boolean; google:boolean };
export type AccessTurn = { next:AccessState; reply:string; action?:"stop"|"verify"|"private"|"google"|"phone" };

function addressOf(raw:string) {
  return raw.toLowerCase().trim().replace(/^(?:(?:my )?e-?mail(?: address)?(?: is)?|it's|it is)\s+/,"")
    .replace(/[.,!?]+$/,"").replace(/\s+(?:at sign|at symbol|at)\s+/g,"@")
    .replace(/\s+(?:dot|period)\s+/g,".").replace(/\s+underscore\s+/g,"_")
    .replace(/\s+(?:dash|hyphen)\s+/g,"-").replace(/\s+plus\s+/g,"+").replace(/\s+/g,"");
}
const promptName = "What name would you like me to use?";
const promptAddress = "What’s your email address? You can say “at” and “dot”. Keep your password private.";
const hint = "Type or say “sign me in” or “create an account”.";
const yes = /^(?:yes|yeah|yep|ok|okay|sure|correct|that(?:'s| is) (?:it|right|correct)|continue|confirm|go ahead|do it|please do)(?: please)?$/;
const no = /^(?:no|nope|incorrect|change it|try again|start over|that's wrong|that is wrong)$/;
export function accessCommand(state:AccessState, raw:string, options:AccessOptions):AccessTurn {
  const clean = raw.trim().replace(/[’‘]/g,"'").replace(/[.!?,]+$/,"");
  const words = clean.toLowerCase().replace(/[,?!.:]/g," ").replace(/\s+/g," ").trim()
    .replace(/^(?:(?:hey|hello|hi) )?(?:(?:navi[ -]|navy[ -])?(?:vica|vika|vicky|vicar|ve{2,3}[ -]?[ck]a|vai[ -]?[ck]a|vy[ -]?[ck]a|vicka))\b */,"")
    .replace(/^(?:please |could you |can you |would you )/,"").trim();
  const turn = (reply:string,patch:Partial<AccessState> = {},action?:AccessTurn["action"]):AccessTurn =>
    ({reply,next:{...state,...patch},action});
  const device = options.native ? "device biometrics" : "a passkey";
  const repeat = state.step === "name" ? promptName : state.step === "address" ? promptAddress
    : state.step === "checkName" ? "Is the name on the screen correct? Choose yes or no."
    : state.step === "checkAddress" ? "Is the email on the screen correct? Choose yes or no."
    : state.step === "verify" ? "Choose Continue for device verification." : hint;
  if (/^(?:stop|stop listening|mute|turn off (?:the )?mic(?:rophone)?|be quiet)$/.test(words))
    return turn("Microphone off. You can still type.",{}, "stop");
  if (/^(?:never mind|nevermind|cancel|go back|reset|start over|back|close)$/.test(words))
    return turn("Let’s start again. " + hint,initialAccess);
  if (/\b(?:password|passcode|secret|pin code)\b/.test(words) && !/^(?:use (?:a )?password|(?:sign|log) in with (?:a )?password|forgot (?:my )?password)$/.test(words))
    return turn("Keep passwords out of voice and chat. Use the private password field only.",{}, "stop");
  if (/\b(?:emergency|immediate danger|ambulance|hurt|call for help|can't breathe)\b/.test(words))
    return turn("If you’re in danger, use your phone’s Emergency SOS or call local emergency services now. I haven’t placed a call.");
  if (/^(?:forgot (?:my )?password|reset (?:my )?password)$/.test(words))
    return turn("Device passwords can’t be reset by email. Try your password manager or a device sign-in you’ve already set up.");
  if (/\bgoogle maps?\b/.test(words)) return turn("Sign in first, then ask me to open Google Maps.");
  if (words==="google" || /\bgoogle\b/.test(words) && /\b(?:use|with|through|sign|log|continue|google login)\b/.test(words))
    return options.google ? turn("Opening Google sign-in.",initialAccess,"google")
      : turn("Google sign-in isn’t connected here. " + hint);
  if (/\b(?:repeat|say that again|what did you say)\b/.test(words)) return turn(repeat);
  const register = /\b(?:sign ?(?:me )?up|register|create (?:me )?(?:(?:a|an|my|a new|my new|new) )?(?:profile|account)|new (?:profile|account)|get started|set (?:me |it )?up|i'm new|i am new)\b/.test(words);
  const login = /\b(?:sign ?(?:me )?in|log ?(?:me )?(?:in|on)|open my (?:account|profile)|access my (?:account|profile)|unlock (?:my )?(?:account|profile))\b/.test(words);
  if (/\b(?:phone(?: number)?|mobile(?: number)?|sms|text message)\b/.test(words) &&
      (register || login || /^(?:(?:use|with|by|via|switch to) (?:my )?)?(?:mobile|phone|sms|text message)(?: number)?$/.test(words))) {
    return turn("Choose a country code and enter your phone number. The microphone is off.",
      {...initialAccess,name:state.name,creating:register||(!login&&state.creating),step:"password"},"phone");
  }
  const email = /\b(?:by email|use (?:my |an? )?(?:e ?mail|password)|with (?:my |an? )?(?:e ?mail|password)|email (?:instead|login)|switch to email)\b/.test(words);
  const key = /\b(?:pass ?key|fingerprint|face id|biometrics|touch id)\b/.test(words);
  if (state.step === "verify" && yes.test(words)) return turn("Confirm your identity on this device.",{},"verify");
  if (register || login || email || key) {
    const creating = register || (!login && (state.creating || (key && !options.enrolled)));
    const offer = options.available && !(options.native && options.enrolled && creating);
    const useKey = !email && offer && (creating || options.enrolled);
    const next:AccessState = {...initialAccess,creating,method:useKey?"device":"email",step:creating?"name":"address"};
    if (creating) return turn((useKey ? "We can create your profile with " + device + ". " : "Let’s create your account. ") + promptName,next);
    if (useKey) return turn("Please confirm your identity on this device.",{...next,step:"verify"},"verify");
    return turn((key ? "I can’t find a device sign-in here. " : "") + promptAddress,next);
  }
  if (/\b(?:(?:live )?captions?|hard of hearing|deaf|show (?:a )?message|communicat(?:e|ion)|(?:can.t|cannot) (?:hear|speak)|text only)\b/.test(words))
    return turn("You can type here without a microphone. After sign-in, choose Live captions to follow speech or show someone a message. " + repeat);
  if (/\b(help|help me|i need help|assist me|what can you do|what do i do|how does this work|what should i say|i'm stuck)\b/.test(words))
    return turn("I’m here to help. " + repeat + (state.step==="welcome"?" Once signed in, you can use live captions, read text or plan a route.":""));
  if (!words || /^(?:(?:hey|hello|hi|hiya|hey there|hello there|hi there|good morning|good evening|are you there|can you hear me|how are you) ?)+$/.test(words))
    return turn(state.step==="welcome"?"Hi, I’m VICA. Would you like to sign in or create an account?":"I’m here. " + repeat);
  if (/\b(?:navigate|navigation|directions|pharmacy|read this|read text|open|camera|look around|medicines|reminders|chat|navi ?b[iy]?)\b/.test(words))
    return turn("I can help with that once you sign in. " + repeat);
  if (state.step === "checkName") {
    if (no.test(words)) return turn(promptName,{step:"name",name:""});
    if (yes.test(words)) {
      if (state.method === "device") return turn("Confirm the new profile on your device.",{step:"verify"},"verify");
      return turn(promptAddress,{step:"address"});
    }
  }
  if (state.step === "checkAddress") {
    if (no.test(words)) return turn(promptAddress,{step:"address",email:""});
    if (yes.test(words)) return turn("I’ve switched off the microphone. Use your password manager or the private password field. Press Go when you’re ready.",{step:"password"},"private");
  }
  if (state.step === "name" || (state.step==="checkName" && /^(?:my name is|call me|no )/.test(words))) {
    const name=clean.replace(/^(?:no[, ]+)?(?:my name is|my name's|call me|i am|i'm|it is|it's)\s+/i,"").trim();
    if (yes.test(words) || no.test(words) || !/^[\p{L}][\p{L}\p{M} .’'\-]{0,39}$/u.test(name) || name.split(/\s+/).length>5)
      return turn("Please tell me just the name you’d like me to use.");
    return turn("Should I call you " + name + "? Choose yes or no.",{name,step:"checkName"});
  }
  if (state.step === "address" || state.step === "checkAddress") {
    const address=addressOf(clean);
    if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(address) && address.length<=254)
      return turn("Is " + address + " correct?",{email:address,step:"checkAddress"});
    return turn("I didn’t catch that address. " + promptAddress);
  }
  return turn("I’m here. " + repeat);
}
