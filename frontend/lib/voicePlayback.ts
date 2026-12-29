// Display text and recognition stay unchanged. These fixed English prompts
// ship with the web app, without sending profile data or requests for narration.
export const welcomeText = "Hello, I’m VICA. It’s good to have you here. You can sign in or create an account.";
export const clips = new Map([
  [welcomeText,"welcome"],
  ["Hi, I’m VICA. I’m here, and I’m listening.","welcome-mic"],
  ["I’m here. How can I help?","help"],
  ["Hey, what’s on your mind?","hey"],
  ["Hi there. How can I help today?","hi"],
  ["I’m listening.","listen"],
  ["I’ve turned the mic off.","stopped"],
  ["What name would you like me to use?","name"],
  ["Where would you like to go?","ride"],
  ["What would you like to order?","food"],
  ["Stay still for a moment, and hold the camera steady.","steady"],
  ["I’ll check which pharmacy is quickest to walk to.","pharmacy"],
  ["I’ve stopped the directions.","end-walk"],
  ["You can talk to me, or type a message in chat.","chat"],
  ["Hi, I’m VICA. Would you like to sign in or create an account?","account"],
]);

export function voiceText(text:string, name = "Veeka") {
  return text.replace(/\bNAVI[- ]VICA\b/gi, "Navi " + name).replace(/\bVICA\b/gi, name);
}

// Respect a chosen language, accent and local speech. Don't silently switch a
// private message to a remote-only voice if a local one exists.
export function preferredVoice(voices:SpeechSynthesisVoice[], locale:string, selected?:string) {
  const language = locale.toLowerCase().replace(/_/g,"-");
  const matches = voices.filter(v=>v.lang.toLowerCase().split(/[-_]/)[0]===language.split("-")[0]);
  const choice = matches.find(v=>v.voiceURI===selected);
  if(choice)return choice;
  const score = (v:SpeechSynthesisVoice) =>
    (v.localService?100:0) + (v.lang.toLowerCase().replace(/_/g,"-")===language?15:0)
    + (/natural|premium|neural|enhanced/i.test(v.name)?35:0) + (v.default?8:0)
    - (/espeak|compact|eloquence|novelty/i.test(v.name)?28:0);
  return matches.sort((a,b)=>score(b)-score(a))[0];
}
