import { describe, expect, it } from "vitest";
import type { Preference, Task } from "@/domain/records";
import { preferredWindowsFor } from "@/domain/scheduling/preferred-windows";

const task = (id: string, preferenceScope?: string): Task => ({
  id,
  userId: "alice",
  version: 1,
  title: id,
  category: "Career",
  priority: "medium",
  status: "not-started",
  remindersEnabled: false,
  acceptance: "accepted",
  ...(preferenceScope === undefined ? {} : { preferenceScope }),
});

const preference = (id: string, scope: string, start: string, end: string, overrides: Partial<Preference> = {}) =>
  ({
    id,
    userId: "alice",
    version: 1,
    description: `${scope} ${start}`,
    scope,
    preferredWindow: { start, end },
    status: "confirmed",
    source: "user-stated",
    ...overrides,
  }) satisfies Preference;

describe("preferredWindowsFor (U1)", () => {
  const evening = preference("p-evening", "interview practice", "18:00", "21:00");
  const afternoon = preference("p-all", "all", "13:00", "17:00");

  it("gives a task the window of the confirmed preference for its scope", () => {
    expect(preferredWindowsFor([task("t1", "Interview Practice ")], [evening, afternoon])).toEqual({
      t1: { start: "18:00", end: "21:00" },
    });
  });

  it("gives a task with no scope, or no preference for its scope, the window of an 'all' preference", () => {
    expect(preferredWindowsFor([task("t1"), task("t2", "writing")], [evening, afternoon])).toEqual({
      t1: { start: "13:00", end: "17:00" },
      t2: { start: "13:00", end: "17:00" },
    });
  });

  it("gives no window when no confirmed preference applies", () => {
    expect(preferredWindowsFor([task("t1"), task("t2", "writing")], [evening])).toEqual({});
  });

  it.each(["tentative", "corrected", "removed"] as const)("never uses a %s preference (U3)", (status) => {
    expect(preferredWindowsFor([task("t1", "interview practice")], [{ ...evening, status }])).toEqual({});
  });
});
