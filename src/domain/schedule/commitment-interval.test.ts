import { describe, expect, it } from "vitest";
import { commitmentInterval } from "@/domain/schedule/commitment-interval";

const ZONE = "America/Los_Angeles";
// 08:00 on Tuesday, December 8, 2026 in Los Angeles.
const NOW = "2026-12-08T16:00:00Z";

describe("commitmentInterval (#104)", () => {
  it("turns a local date, start and end into instants in the user's time zone", () => {
    expect(commitmentInterval({ date: "2026-12-15", start: "14:00", end: "16:00" }, ZONE, NOW)).toEqual({
      kind: "ok",
      start: "2026-12-15T22:00:00Z",
      end: "2026-12-16T00:00:00Z",
    });
  });

  it("lets an end before the start run past midnight", () => {
    expect(commitmentInterval({ date: "2026-12-15", start: "22:00", end: "01:00" }, ZONE, NOW)).toEqual({
      kind: "ok",
      start: "2026-12-16T06:00:00Z",
      end: "2026-12-16T09:00:00Z",
    });
  });

  it("refuses the same start and end", () => {
    expect(commitmentInterval({ date: "2026-12-15", start: "14:00", end: "14:00" }, ZONE, NOW)).toEqual({
      kind: "invalid",
      reason: "The end must be after the start.",
    });
  });

  it("refuses a date or time that does not exist", () => {
    expect(commitmentInterval({ date: "2026-02-30", start: "14:00", end: "16:00" }, ZONE, NOW)).toMatchObject({
      kind: "invalid",
      reason: "Pick a real date.",
    });
    expect(commitmentInterval({ date: "2026-12-15", start: "2pm", end: "16:00" }, ZONE, NOW)).toMatchObject({
      kind: "invalid",
      reason: "Pick times such as 09:30.",
    });
  });

  it("refuses a commitment that has already ended, since it blocks nothing", () => {
    expect(commitmentInterval({ date: "2026-12-07", start: "14:00", end: "16:00" }, ZONE, NOW)).toEqual({
      kind: "invalid",
      reason: "That time has already ended.",
    });
  });

  it("accepts one that has started but not ended", () => {
    expect(commitmentInterval({ date: "2026-12-08", start: "07:00", end: "09:00" }, ZONE, NOW)).toMatchObject({
      kind: "ok",
    });
  });
});
