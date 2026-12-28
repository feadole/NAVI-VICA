/** Profile-scoped, user-entered records. Dates and times are local wall time. */
export type JournalEntry = { id: string; text: string; createdAt: number };
export type Appointment = { id: string; title: string; date: string; time: string };
export type HealthCard = {
  bloodGroup?: string; allergies?: string; conditions?: string; medications?: string;
};
export type CareData = {
  notes?: JournalEntry[];
  symptoms?: JournalEntry[];
  appointments?: Appointment[];
  health?: HealthCard;
};

const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const entry = (text: string): JournalEntry => ({ id: id(), text: text.trim(), createdAt: Date.now() });

export function addNote(care: CareData = {}, text: string): CareData {
  return text.trim() ? { ...care, notes: [entry(text), ...(care.notes || [])] } : care;
}

export function addSymptom(care: CareData = {}, text: string): CareData {
  return text.trim() ? { ...care, symptoms: [entry(text), ...(care.symptoms || [])] } : care;
}

export function validAppointment(date: string, time: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return false;
  const [year, month, day] = date.split("-").map(Number);
  const local = new Date(year, month - 1, day, +time.slice(0, 2), +time.slice(3));
  return local.getFullYear() === year && local.getMonth() === month - 1 && local.getDate() === day
    && local.getHours() === +time.slice(0, 2) && local.getMinutes() === +time.slice(3);
}

export function byTime(a: Appointment, b: Appointment) {
  return (a.date + a.time).localeCompare(b.date + b.time);
}

export function addAppointment(care: CareData = {}, title: string, date: string, time: string): CareData {
  if (!title.trim() || !validAppointment(date, time)) return care;
  const appointment = { id: id(), title: title.trim(), date, time };
  return { ...care, appointments: [...(care.appointments || []), appointment].sort(byTime) };
}

export const healthFields: readonly [keyof HealthCard, string][] = [
  ["bloodGroup", "Blood group"], ["allergies", "Allergies"],
  ["conditions", "Health conditions"], ["medications", "Medicines"],
];

export function healthLines(card: HealthCard = {}) {
  return healthFields.flatMap(([field, label]) => {
    const value = card[field]?.trim();
    return value ? [label + ": " + value] : [];
  });
}

/** Only export fields the user previews, never private notes, contacts or identity. */
export function careSummary(care: CareData = {}) {
  const sections: string[] = [];
  const health = healthLines(care.health);
  if (health.length) sections.push(["Health card", ...health].join("\n"));
  if (care.symptoms?.length) {
    sections.push(["Symptom log", ...care.symptoms.map(s => new Date(s.createdAt).toLocaleString() + " — " + s.text)].join("\n"));
  }
  if (care.appointments?.length) {
    sections.push(["Appointments (local time)", ...[...care.appointments].sort(byTime)
      .map(a => a.date + " " + a.time + " — " + a.title)].join("\n"));
  }
  return sections.length ? ["NAVI-VICA care summary (self-reported)", ...sections].join("\n\n") : "";
}
