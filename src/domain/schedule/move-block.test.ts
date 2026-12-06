import { describe, expect, it } from "vitest";
import { localStart, movedInterval } from "@/domain/schedule/move-block";

const LA = "America/Los_Angeles";
// Wednesday, December 2, 2026, 9:00 to 10:30 in Los Angeles (UTC-8).
const block = { start: "2026-12-02T17:00:00Z", end: "2026-12-02T18:30:00Z" };

describe("movedInterval (T7)", () => {
  it("moves a block to a new local date and start time and keeps its length", () => {
    expect(movedInterval(block, "2026-12-03", "14:00", LA)).toEqual({
      kind: "ok",
      start: "2026-12-03T22:00:00Z",
      end: "2026-12-03T23:30:00Z",
    });
  });

  it("reads the time in the user's time zone across a DST change", () => {
    // March 8, 2026: Los Angeles moves to UTC-7.
    expect(movedInterval(block, "2026-03-09", "09:00", LA)).toEqual({
      kind: "ok",
      start: "2026-03-09T16:00:00Z",
      end: "2026-03-09T17:30:00Z",
    });
  });

  it("refuses a date or time that does not exist", () => {
    expect(movedInterval(block, "2026-02-30", "09:00", LA)).toEqual({ kind: "invalid", reason: "Pick a real date." });
    expect(movedInterval(block, "2026-12-03", "25:00", LA)).toEqual({
      kind: "invalid",
      reason: "Pick a start time such as 09:30.",
    });
    expect(movedInterval(block, "", "09:00", LA).kind).toBe("invalid");
  });
});

describe("localStart (T7)", () => {
  it("gives the block's start as a local date and time, the editor's starting values", () => {
    expect(localStart(block, LA)).toEqual({ date: "2026-12-02", time: "09:00" });
  });
});
