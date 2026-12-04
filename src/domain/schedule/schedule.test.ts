import { describe, expect, it } from "vitest";
import { itemsForDay, type ScheduleItem } from "@/domain/schedule/day-items";
import { assignLanes } from "@/domain/schedule/lanes";
import { localDate, parseLocalDate, weekOf } from "@/domain/schedule/week-range";

const LA = "America/Los_Angeles";

const item = (id: string, start: string, end: string, kind: ScheduleItem["kind"] = "task"): ScheduleItem => ({
  id,
  kind,
  title: id,
  start,
  end,
});

describe("itemsForDay (T1)", () => {
  // December 2, 2026: Los Angeles is UTC-8.
  it("lists the day's items in start order with local times", () => {
    const items = [
      item("late", "2026-12-02T22:00:00Z", "2026-12-02T23:00:00Z"),
      item("early", "2026-12-02T17:00:00Z", "2026-12-02T18:30:00Z", "fixed"),
      item("other-day", "2026-12-04T17:00:00Z", "2026-12-04T18:00:00Z"),
    ];
    const day = itemsForDay(items, "2026-12-02", LA);
    expect(day.map((entry) => [entry.id, entry.startLabel, entry.endLabel])).toEqual([
      ["early", "09:00", "10:30"],
      ["late", "14:00", "15:00"],
    ]);
  });

  it("shows an item that crosses midnight on both days", () => {
    // 23:00 on December 2 to 01:00 on December 3, local.
    const items = [item("night", "2026-12-03T07:00:00Z", "2026-12-03T09:00:00Z")];
    const first = itemsForDay(items, "2026-12-02", LA)[0];
    const second = itemsForDay(items, "2026-12-03", LA)[0];
    expect(first).toMatchObject({ startLabel: "23:00", endLabel: "24:00", continuesToNextDay: true });
    expect(second).toMatchObject({ startLabel: "00:00", endLabel: "01:00", continuesFromPreviousDay: true });
  });

  it("uses clock times on the day DST ends", () => {
    // November 1, 2026: clocks go from 02:00 PDT back to 01:00 PST. 09:00 PST is 17:00 UTC.
    const day = itemsForDay([item("a", "2026-11-01T17:00:00Z", "2026-11-01T18:00:00Z")], "2026-11-01", LA);
    expect(day[0]).toMatchObject({ startLabel: "09:00", endLabel: "10:00" });
  });

  it("returns nothing for an empty day", () => {
    expect(itemsForDay([], "2026-12-02", LA)).toEqual([]);
  });
});

describe("assignLanes (T3)", () => {
  const span = (id: string, startMinute: number, endMinute: number) => ({ id, startMinute, endMinute });

  it("uses one lane when nothing overlaps, and touching edges share it", () => {
    const lanes = assignLanes([span("a", 540, 600), span("b", 600, 660)]);
    expect(lanes.laneCount).toBe(1);
    expect(lanes.placed.map((entry) => entry.lane)).toEqual([0, 0]);
  });

  it("puts overlapping items side by side and reuses a free lane", () => {
    const lanes = assignLanes([span("a", 540, 660), span("b", 570, 600), span("c", 600, 630)]);
    expect(lanes.laneCount).toBe(2);
    expect(lanes.placed.map((entry) => [entry.item.id, entry.lane])).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 1],
    ]);
  });

  it("has one lane for an empty day", () => {
    expect(assignLanes([]).laneCount).toBe(1);
  });
});

describe("weekOf (T3)", () => {
  it("starts on Monday from any weekday", () => {
    // Sunday, December 6, 2026.
    const week = weekOf("2026-12-06", LA);
    expect(week.dates[0]).toBe("2026-11-30");
    expect(week.dates[6]).toBe("2026-12-06");
    expect(week.previousWeek).toBe("2026-11-23");
    expect(week.nextWeek).toBe("2026-12-07");
  });

  it("covers a week across a DST change with local midnights", () => {
    // Monday, October 26 to Sunday, November 1, 2026: starts in PDT, ends after the change to PST.
    const week = weekOf("2026-10-28", LA);
    expect(week.range).toEqual({ start: "2026-10-26T07:00:00Z", end: "2026-11-02T08:00:00Z" });
  });

  it("finds today's local date and checks dates from the URL", () => {
    // 06:00 UTC on December 3 is still December 2 in Los Angeles.
    expect(localDate("2026-12-03T06:00:00Z", LA)).toBe("2026-12-02");
    expect(parseLocalDate("2026-12-07")).toBe("2026-12-07");
    expect(parseLocalDate("2026-02-30")).toBeUndefined();
    expect(parseLocalDate("next week")).toBeUndefined();
    expect(parseLocalDate(["2026-12-07"])).toBeUndefined();
  });
});
