// Look for common requests and pressure tactics on-device. Never visit links.
export function messageWarnings(input:string):string[] {
  const text=input.normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/g,"").toLowerCase();
  const warnings:string[]=[];
  if (/\b(otp|one[ -]time|verification code|security code|pin|password|passcode|recovery phrase|cvv|login details|bank details)\b/.test(text))
    warnings.push("Keep passwords, payment details and verification codes private.");
  if (/\b(pay now|send money|wire transfer|gift cards?|transfer (?:funds|money)|bitcoin|crypto|processing fee|unpaid toll|release fee)\b/.test(text))
    warnings.push("Verify the request independently before sending money.");
  if (/(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|org|net|ru|co|io|ly|me|info|app|xyz)\b|\b(?:click|open|tap|follow) (?:on )?(?:this |the )?link\b)/.test(text))
    warnings.push("Avoid links in the message. Open the official app or type the known address yourself.");
  if (/\b(urgent(?:ly)?|immediately|act now|last chance|suspended|arrest|final notice|within \d+ (?:minutes|hours)|do not tell|keep (?:this|it) secret|account (?:locked|blocked))\b/.test(text))
    warnings.push("Pressure or secrecy can be a warning sign. Take time to check with someone you trust.");
  if (/\b(prize|lottery|you(?:'ve| have)? won|guaranteed return|free money|claim your reward)\b/.test(text))
    warnings.push("An unexpected prize or promise of money can be a scam.");
  return warnings;
}
export function checkMessage(input:string) {
  if(!input.trim()) return "Paste a message first. Remove personal details and codes.";
  const warnings=messageWarnings(input);
  return (warnings.length ? "Possible warning signs. " + warnings.join(" ") :
    "I didn’t spot a familiar warning sign. This message could still be a scam.")+
    " Contact the sender using a number you already trust.";
}
