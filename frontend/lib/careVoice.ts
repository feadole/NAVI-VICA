import { router } from "expo-router";
import { addAppointment, addNote, addSymptom, validAppointment } from "./care";
import { setState } from "./store";

type Section = "notes" | "appointments" | "symptoms" | "health";
function open(section: Section) {
  // Keep the text of notes, symptoms and appointments out of browser history.
  router.navigate({ pathname: "/care", params: { section } });
}

const pad = (value: number) => String(value).padStart(2, "0");

// Avoid an ambiguous date order, missing year or 12-hour time. A request
// without a complete date and time opens the form without changing the list.
export function appointmentDetails(raw: string, now = new Date()) {
  const parsed = raw.match(/^(.+?) (?:on |for )?(today|tomorrow|\d{4}-\d\d-\d\d) at (\d{1,2})(?::(\d\d))?\s*([ap]\.?m\.?)?[.!?]*$/i);
  if (!parsed) return;
  const [, title, day, hours, minutes, meridiem] = parsed;
  let date = day;
  if (/^(today|tomorrow)$/i.test(day)) {
    const local = new Date(now);
    if (/^tomorrow$/i.test(day)) local.setDate(local.getDate() + 1);
    date = [local.getFullYear(), pad(local.getMonth() + 1), pad(local.getDate())].join("-");
  }
  let hour = Number(hours);
  if (meridiem) {
    if (hour < 1 || hour > 12) return;
    hour = hour % 12 + (/^p/i.test(meridiem) ? 12 : 0);
  } else if (minutes === undefined || hours.length !== 2) return;
  const time = pad(hour) + ":" + (minutes || "00");
  if (title.trim() && validAppointment(date, time)) return { title: title.trim(), date, time };
}

export function handleCareRequest(text: string): string | undefined {
  const command = text.toLowerCase().replace(/[.!?]+$/, "");
  const note = text.match(/^((?:take|make|save|write|add|create) (?:a |the )?(?:new )?note|note down|note(?=:)|(?:record|log|add|save) (?:a |my )?symptoms?)(?=$|[\s,:.!?])[\s,:]*(.*)$/i);
  if (note) {
    const isSymptom = /symptoms?$/i.test(note[1]);
    const entry = note[2].trim();
    open(isSymptom ? "symptoms" : "notes");
    if (!/[\p{L}\d]/u.test(entry)) return isSymptom
      ? "Symptom log. Say “log a symptom” followed by what you’re feeling."
      : "Notes. Say “add a note” followed by your text.";
    setState(s => ({ profile: { ...s.profile, care: (isSymptom ? addSymptom : addNote)(s.profile.care, entry) } }));
    return isSymptom ? "I added that to your symptom log." : "Note saved.";
  }
  const appointment = text.match(/^(?:add|create|save|schedule|set) (?:an? |my )?(?:new )?appointment\b(?: for| with)?[\s,:]*(.*)$/i);
  if (appointment) {
    const details = appointmentDetails(appointment[1]);
    open("appointments");
    if (!details) return "I haven’t saved an appointment. Try “add appointment for dentist tomorrow at 3 PM”.";
    const { title, date, time } = details;
    setState(s => ({ profile: { ...s.profile, care: addAppointment(s.profile.care, title, date, time) } }));
    return "Added to your appointments for " + date + " at " + time + ". This doesn’t book a visit.";
  }
  if (/^(?:my )?(?:notes|notebook)$/.test(command)) {
    open("notes"); return "Notes. Say “add a note” followed by your text.";
  }
  if (/^(?:my )?(?:appointments?|calendar)$/.test(command)) {
    open("appointments"); return "Appointments. Say “add appointment for dentist tomorrow at 3 PM”.";
  }
  if (/^(?:my )?(?:symptoms?|symptom log)$/.test(command)) {
    open("symptoms"); return "Symptom log. Say “log a symptom” followed by what you’re feeling.";
  }
  if (/^(?:my )?(?:health|medical) card$/.test(command)) {
    open("health"); return "Health card. Review and edit your details here.";
  }
}
