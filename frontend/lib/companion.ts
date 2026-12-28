// The six presets follow the NAVI-BI design report, table 7. Nothing here
// opens a radio, sends a message or attempts to direct a physical aircraft.
export const setups = [
  { label:"Deaf or hard of hearing", mode:"both", audio:false, buzz:false, aliases:/^(?:deaf|hard of hearing|hearing|deaf or hard of hearing)$/ },
  { label:"Blind or low vision", mode:"face", audio:true, buzz:false, aliases:/^(?:blind|low vision|vision|blind or low vision)$/ },
  { label:"Deafblind", mode:"text", audio:false, buzz:true, aliases:/^deaf[ -]?blind$/ },
  { label:"Limited mobility", mode:"face", audio:true, buzz:false, aliases:/^(?:limited mobility|mobility|hands free)$/ },
  { label:"Cognitive support", mode:"text", audio:true, buzz:false, aliases:/^(?:cognitive(?: support)?|simple|short text)$/ },
  { label:"All channels", mode:"both", audio:true, buzz:true, aliases:/^(?:elderly|all options|all channels|older adults)$/ },
] as const;
export const modes = [
  ["face","Face"], ["text","Text"], ["hands","Hands"], ["both","Text + hands"],
] as const;
export type Face = typeof modes[number][0];
export type Action = {setup:number}|{mode:Face}|{channel:"voice"|"vibration"; enabled:boolean}|"list"|"check"|"okay"|"help"|"model"|"medication";
let receiver: ((action: Action)=>void)|undefined;
export function resetCompanionCommands() {
  receiver = undefined;
}
export function registerCompanion(fn:(action: Action)=>void) {
  receiver = fn;
  return () => { if (receiver === fn) receiver = undefined; };
}
export function companionAction(raw:string):Action|undefined {
  const command = raw.toLowerCase().trim().replace(/[.!?]+$/,"").replace(/^please /,"");
  if (/^(?:try |start |test |show )?(?:a |the )?(?:check[ -]?in|help prompt|fall check)$/.test(command)) return "check";
  if (/^(?:try |test |show )(?:a )?(?:medicine|medication) reminder$/.test(command)) return "medication";
  if (/^(?:i am |i.m )?(ok|okay|fine|safe)$|^(dismiss|cancel check[ -]?in)$/.test(command)) return "okay";
  if (/^(i need help|help me|get help)$/.test(command)) return "help";
  if (/^(?:show|describe|open) (?:the )?(?:3d )?(?:model|design|drone)$/.test(command)) return "model";
  if (/^(?:(?:list|show|read) )?(?:the )?(?:profiles|setups|options)$/.test(command)) return "list";
  const channel = command.match(/^(?:turn )?(voice|vibration) (on|off)$/);
  if (channel) return {channel:channel[1] === "voice" ? "voice" : "vibration", enabled:channel[2] === "on"};
  const name = command.replace(/^(?:choose|select|use|switch to|show) (?:the )?/,"").replace(/ (?:setup|profile|mode)$/,"");
  if (/^(face|text|hands|text and hands|captions|both)$/.test(name)) {
    const mode = modes.find(([key])=>key===name)?.[0] || (name==="captions" ? "text" : "both");
    return {mode};
  }
  const index = setups.findIndex((setup,i)=>setup.aliases.test(name) || ["one","two","three","four","five","six"][i]===name || name===String(i+1));
  if (index >= 0) return {setup:index};
}
export function handleCompanionCommand(raw:string) {
  const action = companionAction(raw);
  if (!receiver || action === undefined) return false;
  receiver(action);
  return true;
}
