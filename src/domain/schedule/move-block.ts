import { Temporal } from "temporal-polyfill";
import type { TimeInterval } from "@/domain/records";

export type MovedInterval = { kind: "ok"; start: string; end: string } | { kind: "invalid"; reason: string };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function plainDate(date: string): Temporal.PlainDate | undefined {
  try {
    return Temporal.PlainDate.from(date, { overflow: "reject" });
  } catch {
    return undefined;
  }
}

// A block moved to a local date and "HH:MM" start in the user's time zone, keeping its length (#15 T7). The
// length is kept in real time, so a block moved onto a DST day still lasts as long as before.
export function movedInterval(block: TimeInterval, date: string, time: string, timeZone: string): MovedInterval {
  const day = plainDate(date);
  if (day === undefined) return { kind: "invalid", reason: "Pick a real date." };
  if (!TIME.test(time)) return { kind: "invalid", reason: "Pick a start time such as 09:30." };
  const length = Temporal.Instant.from(block.start).until(Temporal.Instant.from(block.end));
  const start = day.toZonedDateTime({ timeZone, plainTime: Temporal.PlainTime.from(time) }).toInstant();
  return { kind: "ok", start: start.toString(), end: start.add(length).toString() };
}

// The block's start as a local date and "HH:MM" time, the values the editor starts from.
export function localStart(block: TimeInterval, timeZone: string): { date: string; time: string } {
  const start = Temporal.Instant.from(block.start).toZonedDateTimeISO(timeZone);
  return {
    date: start.toPlainDate().toString(),
    time: start.toPlainTime().toString({ smallestUnit: "minute" }),
  };
}
