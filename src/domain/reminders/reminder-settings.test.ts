import { describe, expect, it } from "vitest";
import type { User } from "@/domain/records";
import {
  addCheckInTime,
  pauseReminders,
  removeCheckInTime,
  resumeReminders,
  setQuietHours,
} from "@/domain/reminders/reminder-settings";

const user: User = {
  id: "user-1",
  version: 2,
  timeZone: "America/Los_Angeles",
  availability: {},
  checkInTimes: ["09:00"],
};

// 08:00 on Tuesday, December 1, 2026 in Los Angeles.
const NOW = "2026-12-01T16:00:00Z";

describe("check-in times", () => {
  it("adds a time and keeps the list in order", () => {
    expect(addCheckInTime(user, "07:30")).toEqual({
      kind: "updated",
      user: { ...user, checkInTimes: ["07:30", "09:00"] },
    });
  });

  it("ignores a time the user already has", () => {
    expect(addCheckInTime(user, "09:00")).toEqual({ kind: "unchanged", user });
  });

  it.each(["9:00", "24:00", "12:60", "noon", ""])("rejects %j as a time", (time) => {
    expect(addCheckInTime(user, time)).toEqual({ kind: "invalid", reason: "bad-time" });
  });

  it("removes a time", () => {
    expect(removeCheckInTime(user, "09:00")).toEqual({ kind: "updated", user: { ...user, checkInTimes: [] } });
  });
});

describe("quiet hours", () => {
  it("sets a window that crosses midnight", () => {
    expect(setQuietHours(user, { start: "22:00", end: "07:00" })).toEqual({
      kind: "updated",
      user: { ...user, quietHours: { start: "22:00", end: "07:00" } },
    });
  });

  it("rejects an empty window and a bad time", () => {
    expect(setQuietHours(user, { start: "22:00", end: "22:00" })).toEqual({ kind: "invalid", reason: "empty-window" });
    expect(setQuietHours(user, { start: "22", end: "07:00" })).toEqual({ kind: "invalid", reason: "bad-time" });
  });

  it("clears quiet hours", () => {
    const quiet = { ...user, quietHours: { start: "22:00", end: "07:00" } };
    expect(setQuietHours(quiet, undefined)).toEqual({ kind: "updated", user });
  });
});

describe("pausing", () => {
  it("pauses until the start of a local date", () => {
    // Midnight in Los Angeles is 08:00 UTC in December.
    expect(pauseReminders(user, "2026-12-05", NOW)).toEqual({
      kind: "updated",
      user: { ...user, remindersPause: { until: "2026-12-05T08:00:00Z" } },
    });
  });

  it("pauses with no end until the user resumes", () => {
    expect(pauseReminders(user, undefined, NOW)).toEqual({ kind: "updated", user: { ...user, remindersPause: {} } });
  });

  it("rejects a date that is not in the future or not a date", () => {
    expect(pauseReminders(user, "2026-12-01", NOW)).toEqual({ kind: "invalid", reason: "not-in-future" });
    expect(pauseReminders(user, "2026-02-30", NOW)).toEqual({ kind: "invalid", reason: "bad-date" });
  });

  it("resumes a paused user and leaves an unpaused one unchanged", () => {
    expect(resumeReminders({ ...user, remindersPause: {} })).toEqual({ kind: "updated", user });
    expect(resumeReminders(user)).toEqual({ kind: "unchanged", user });
  });
});
