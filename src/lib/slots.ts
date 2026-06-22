export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(m: number): string {
  const h = Math.floor(m / 60).toString().padStart(2, "0");
  const mm = (m % 60).toString().padStart(2, "0");
  return `${h}:${mm}:00`;
}

export function formatHHMM(t: string): string {
  // "HH:MM:SS" or "HH:MM" -> "HH:MM"
  return t.slice(0, 5);
}

export interface SlotInput {
  openTime: string; // "HH:MM" or "HH:MM:SS"
  closeTime: string;
  sessionMinutes: number;
}

export function generateSlots({ openTime, closeTime, sessionMinutes }: SlotInput): string[] {
  const start = timeToMinutes(openTime.slice(0, 5));
  const end = timeToMinutes(closeTime.slice(0, 5));
  const slots: string[] = [];
  for (let t = start; t + sessionMinutes <= end; t += sessionMinutes) {
    slots.push(minutesToTime(t));
  }
  return slots;
}

export const DAY_NAMES_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
