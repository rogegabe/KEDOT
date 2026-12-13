import type { CalendarEvent, Routine } from "../types";

export const WEEKDAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;

/** Dia da semana (0 = domingo) de uma data AAAA-MM-DD, sem depender do fuso do processo. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

export function formatWeekdays(days: number[]): string {
  const set = [...new Set(days)].sort();
  if (set.length === 7) return "todos os dias";
  if (set.join() === "1,2,3,4,5") return "seg a sex";
  if (set.join() === "0,6") return "fins de semana";
  return set.map((d) => WEEKDAY_SHORT[d]).join(", ");
}

export type Commitment = Pick<CalendarEvent, "date" | "start_time" | "end_time" | "title"> & {
  id: string;
  source: "event" | "routine";
};

/** Compromissos de um dia: os avulsos daquela data mais a rotina ativa daquele dia da semana. */
export function commitmentsOn(
  date: string,
  events: Pick<CalendarEvent, "id" | "date" | "start_time" | "end_time" | "title">[],
  routines: Pick<Routine, "id" | "title" | "weekdays" | "start_time" | "end_time" | "active">[],
): Commitment[] {
  const wd = weekdayOf(date);
  return [
    ...events.filter((e) => e.date === date).map((e) => ({ ...e, source: "event" as const })),
    ...routines
      .filter((r) => r.active && r.weekdays.includes(wd))
      .map((r) => ({ id: r.id, title: r.title, date, start_time: r.start_time, end_time: r.end_time, source: "routine" as const })),
  ].sort((a, b) => a.start_time.localeCompare(b.start_time));
}
