const wake = /^(?:(?:hey|okay|ok|hi|hello|привет)[,\s]+)?(?:(?:navi|navy|нави)[\s-]*)?(?:vi[ck]a|vee[ -]?ka|вика|вико|vicker|维卡|ヴィカ)(?=$|[\s,.:!?-])[\s,.:!?-]*/i;
export function extractRequest(raw:string, waiting:boolean) {
  const text = raw.trim();
  const match = text.match(wake);
  if (!match) return waiting ? null : text;
  return text.slice(match[0].length).trim();
}

export function parseReminder(text:string) {
  const request = text.trim().replace(/[.!?]+$/, "");
  if (!/^(?:please )?(?:remind me|(?:set|add|create) (?:a |an )?(?:reminder|alarm))\b/i.test(request)) return null;
  const time = request.match(/\b(?:at|for)\s+(\d{1,2})(?::(\d{2}))?\s*([ap]\.?m\.?)?(?=\s|$)/i);
  if (!time || (request.match(/\b(?:at|for)\s+\d/gi)?.length ?? 0) !== 1 || /\b(tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|once|weekly|weekends?|weekdays?|hours?|minutes?|seconds?|next week|tonight|tomorrow morning)\b/i.test(request)) return null;
  let hour = Number(time[1]);
  const minute = Number(time[2] || "0");
  if (minute > 59 || hour > 23 || (time[3] && (hour < 1 || hour > 12))) return null;
  if (time[3]) hour = (hour % 12) + (time[3][0].toLowerCase() === "p" ? 12 : 0);
  const name = request.replace(time[0], " ").replace(/^(?:please )?(?:remind me|(?:set|add|create) (?:a |an )?(?:reminder|alarm))\s*/i, "")
    .replace(/\b(daily|every day)\b/gi,"").trim().replace(/^(?:for |to )?(?:take )?(?:my )?/i,"").trim();
  return name && name.length <= 100 ? {name,hour,minute} : null;
}

// A small set of non-destructive controls remains usable while a foreground
// voice session is waiting for its wake word. Never launch a new sensor,
// share anything, open an external app or approve a selection in this state.
export function focusedControl(raw: string, route: string) {
  const request = raw.trim().toLowerCase().replace(/^please /,"").replace(/[.!?]+$/, "");
  if (route === "/detect") return /^(?:stop camera|close camera|stop describing|pause descriptions|zoom in|zoom out|reset zoom|describe again|repeat description)$/.test(request);
  if (route === "/distance") return /^(?:stop measuring|stop camera|stop distance|how far|repeat distance|pause measurements)$/.test(request);
  if (route === "/walk" || route === "/navigate") return /^(?:stop navigation|stop guidance|pause guidance|pause navigation|how far to the next turn|next turn|repeat directions)$/.test(request);
  return false;
}
