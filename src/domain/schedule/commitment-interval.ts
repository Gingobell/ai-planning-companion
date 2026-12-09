import { Temporal } from "temporal-polyfill";
import type { MovedInterval } from "@/domain/schedule/move-block";

// A fixed commitment as the user types it on Today or Week: a local date with "HH:MM" start and end times.
export interface CommitmentTimes {
  date: string;
  start: string;
  end: string;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function plainDate(date: string): Temporal.PlainDate | undefined {
  try {
    return Temporal.PlainDate.from(date, { overflow: "reject" });
  } catch {
    return undefined;
  }
}

// The commitment's start and end as instants in the user's time zone (#104). An end before the start runs past
// midnight, such as a shift from 22:00 to 01:00. One that has already ended blocks nothing, so it is refused.
export function commitmentInterval(times: CommitmentTimes, timeZone: string, now: string): MovedInterval {
  const day = plainDate(times.date);
  if (day === undefined) return { kind: "invalid", reason: "Pick a real date." };
  if (!TIME.test(times.start) || !TIME.test(times.end)) return { kind: "invalid", reason: "Pick times such as 09:30." };
  if (times.start === times.end) return { kind: "invalid", reason: "The end must be after the start." };
  const endDay = times.end < times.start ? day.add({ days: 1 }) : day;
  const at = (date: Temporal.PlainDate, time: string) =>
    date.toZonedDateTime({ timeZone, plainTime: Temporal.PlainTime.from(time) }).toInstant();
  const start = at(day, times.start);
  const end = at(endDay, times.end);
  if (Temporal.Instant.compare(end, Temporal.Instant.from(now)) <= 0) {
    return { kind: "invalid", reason: "That time has already ended." };
  }
  return { kind: "ok", start: start.toString(), end: end.toString() };
}
