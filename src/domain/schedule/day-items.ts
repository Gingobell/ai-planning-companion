import { Temporal } from "temporal-polyfill";
import type { Id, TimeInterval } from "@/domain/records";

// One thing on the schedule: a task block or a fixed commitment, with the words the views show.
export interface ScheduleItem extends TimeInterval {
  id: Id;
  kind: "task" | "proposed" | "fixed";
  title: string;
  // Task blocks and fixed commitments: the saved version, sent back with an edit so a stale page never overwrites
  // a newer change.
  version?: number;
}

// The part of an item that falls on one local date. Times are "HH:MM" in the user's time zone; an item that
// starts on an earlier day shows "00:00", and one that runs past midnight shows "24:00".
export interface DayItem extends ScheduleItem {
  startLabel: string;
  endLabel: string;
  // Minutes from local midnight, for placing the item in the week grid.
  startMinute: number;
  endMinute: number;
  continuesFromPreviousDay: boolean;
  continuesToNextDay: boolean;
}

const label = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

// Minutes on the local clock, which a DST day can make 23 or 25 hours long; the clock time is what users read.
const clockMinute = (time: Temporal.ZonedDateTime) => time.hour * 60 + time.minute;

// Items that touch a local date, clipped to that day and sorted by start, then end.
export function itemsForDay(items: ScheduleItem[], date: string, timeZone: string): DayItem[] {
  const day = Temporal.PlainDate.from(date);
  const dayStart = day.toZonedDateTime({ timeZone }).toInstant();
  const dayEnd = day.add({ days: 1 }).toZonedDateTime({ timeZone }).toInstant();
  return items
    .filter(
      (item) =>
        Temporal.Instant.compare(Temporal.Instant.from(item.start), dayEnd) < 0 &&
        Temporal.Instant.compare(Temporal.Instant.from(item.end), dayStart) > 0,
    )
    .map((item): DayItem => {
      const start = Temporal.Instant.from(item.start);
      const end = Temporal.Instant.from(item.end);
      const fromBefore = Temporal.Instant.compare(start, dayStart) < 0;
      const toAfter = Temporal.Instant.compare(end, dayEnd) > 0;
      const startMinute = fromBefore ? 0 : clockMinute(start.toZonedDateTimeISO(timeZone));
      const endsAtMidnight = toAfter || Temporal.Instant.compare(end, dayEnd) === 0;
      const clockEnd = endsAtMidnight ? 24 * 60 : clockMinute(end.toZonedDateTimeISO(timeZone));
      // In the hour repeated when DST ends, the clock end can read earlier than the start; the grid then uses the
      // real length so the item still runs downward. The label keeps the clock time users read.
      const realMinutes = Math.ceil(start.until(end).total({ unit: "minutes" }));
      const endMinute = clockEnd < startMinute ? Math.min(startMinute + realMinutes, 24 * 60) : clockEnd;
      return {
        ...item,
        startLabel: label(startMinute),
        endLabel: label(clockEnd),
        startMinute,
        endMinute,
        continuesFromPreviousDay: fromBefore,
        continuesToNextDay: toAfter,
      };
    })
    .sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute || a.id.localeCompare(b.id));
}
