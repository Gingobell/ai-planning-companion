import { Temporal } from "temporal-polyfill";
import type { TimeInterval } from "@/domain/records";

export interface WeekRange {
  // Seven local dates, Monday first, as "YYYY-MM-DD".
  dates: string[];
  // The UTC range covering those days, for loading records.
  range: TimeInterval;
  previousWeek: string;
  nextWeek: string;
}

// The local week (Monday to Sunday) that contains a date.
export function weekOf(date: string, timeZone: string): WeekRange {
  const day = Temporal.PlainDate.from(date);
  const monday = day.subtract({ days: day.dayOfWeek - 1 });
  const dates = Array.from({ length: 7 }, (_, index) => monday.add({ days: index }).toString());
  return {
    dates,
    range: {
      start: monday.toZonedDateTime({ timeZone }).toInstant().toString(),
      end: monday.add({ days: 7 }).toZonedDateTime({ timeZone }).toInstant().toString(),
    },
    previousWeek: monday.subtract({ days: 7 }).toString(),
    nextWeek: monday.add({ days: 7 }).toString(),
  };
}

// The local date of an instant, for "today" in the user's time zone.
export const localDate = (now: string, timeZone: string): string =>
  Temporal.Instant.from(now).toZonedDateTimeISO(timeZone).toPlainDate().toString();

// A "YYYY-MM-DD" from the URL, or undefined when it is not a real date.
export function parseLocalDate(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  try {
    return Temporal.PlainDate.from(value, { overflow: "reject" }).toString();
  } catch {
    return undefined;
  }
}
