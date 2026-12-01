import { describe, expect, it } from "vitest";
import type { Preference, TemporaryContext } from "@/domain/records";
import { activeContexts, preferencesForPlanning, preferredWindowFor } from "@/domain/preferences/planning-inputs";
import { recommendTimeBlock } from "@/domain/scheduling/recommend-time-block";

function preference(id: string, scope: string, status: Preference["status"]): Preference {
  return {
    id,
    userId: "user-1",
    version: 1,
    description: `Preference ${id}`,
    scope,
    status,
    source: status === "tentative" ? "confirmed-inference" : "user-stated",
  };
}

describe("preferencesForPlanning", () => {
  describe("AC2: only confirmed preferences are used for planning", () => {
    const all = [
      preference("confirmed-interview", "interview practice", "confirmed"),
      preference("tentative-interview", "interview practice", "tentative"),
      preference("removed-interview", "interview practice", "removed"),
      preference("corrected-interview", "interview practice", "corrected"),
      preference("confirmed-everything", "all", "confirmed"),
      preference("confirmed-writing", "writing", "confirmed"),
    ];

    it("returns confirmed preferences for the scope and for every scope", () => {
      expect(preferencesForPlanning(all, "interview practice").map((p) => p.id)).toEqual([
        "confirmed-interview",
        "confirmed-everything",
      ]);
    });

    it("matches the scope regardless of case and surrounding spaces", () => {
      expect(preferencesForPlanning(all, " Interview Practice ").map((p) => p.id)).toContain("confirmed-interview");
    });

    it("never uses a tentative preference, even when it is the only one for the scope", () => {
      expect(preferencesForPlanning([preference("t", "reading", "tentative")], "reading")).toEqual([]);
    });
  });
});

describe("activeContexts", () => {
  describe("AC4: a temporary condition stops applying at its end", () => {
    const lowEnergy: TemporaryContext = {
      id: "context-1",
      userId: "user-1",
      version: 1,
      description: "Low energy today",
      startsAt: "2026-12-01T08:00:00Z",
      endsAt: "2026-12-02T08:00:00Z",
    };

    it("applies from its start", () => {
      expect(activeContexts([lowEnergy], "2026-12-01T08:00:00Z")).toEqual([lowEnergy]);
    });

    it("applies during its period", () => {
      expect(activeContexts([lowEnergy], "2026-12-01T20:00:00Z")).toEqual([lowEnergy]);
    });

    it("no longer applies at its end", () => {
      expect(activeContexts([lowEnergy], "2026-12-02T08:00:00Z")).toEqual([]);
    });

    it("does not apply before it starts", () => {
      expect(activeContexts([lowEnergy], "2026-12-01T07:59:00Z")).toEqual([]);
    });

    it("compares instants, however they are written", () => {
      expect(activeContexts([lowEnergy], "2026-12-02T08:00:00.000Z")).toEqual([]);
    });
  });
});

describe("preferredWindowFor with scheduling", () => {
  describe("AC5: a preference never overrides fixed commitments or deadlines", () => {
    const evening: Preference = {
      ...preference("evening", "interview practice", "confirmed"),
      preferredWindow: { start: "19:00", end: "21:00" },
    };
    // Tuesday, December 1, 2026 in Los Angeles (PST, UTC-8): free 09:00 to 22:00.
    const plan = (deadline: string, fixedCommitments: { start: string; end: string }[]) =>
      recommendTimeBlock({
        now: "2026-12-01T16:00:00Z",
        timeZone: "America/Los_Angeles",
        task: { estimatedMinutes: 60, deadline },
        availability: { 2: [{ start: "09:00", end: "22:00" }] },
        fixedCommitments,
        existingBlocks: [],
        preferredWindow: preferredWindowFor([evening], "interview practice"),
      });

    it("takes the preferred window from a confirmed preference only", () => {
      expect(preferredWindowFor([evening], "interview practice")).toEqual({ start: "19:00", end: "21:00" });
      expect(preferredWindowFor([{ ...evening, status: "tentative" }], "interview practice")).toBeUndefined();
    });

    it("uses the preferred evening when it is free", () => {
      expect(plan("2026-12-02T06:00:00Z", [])).toEqual({
        kind: "scheduled",
        block: { start: "2026-12-02T03:00:00Z", end: "2026-12-02T04:00:00Z" },
        preference: "met",
      });
    });

    it("schedules around a commitment that takes the preferred evening and says the preference was not met", () => {
      // 19:00 to 21:00 local is taken.
      const commitment = { start: "2026-12-02T03:00:00Z", end: "2026-12-02T05:00:00Z" };
      expect(plan("2026-12-02T06:00:00Z", [commitment])).toEqual({
        kind: "scheduled",
        block: { start: "2026-12-01T17:00:00Z", end: "2026-12-01T18:00:00Z" },
        preference: "unavailable",
      });
    });

    it("keeps the deadline when the preferred evening only comes after it", () => {
      // Due 18:00 local, before the evening window opens.
      expect(plan("2026-12-02T02:00:00Z", [])).toEqual({
        kind: "scheduled",
        block: { start: "2026-12-01T17:00:00Z", end: "2026-12-01T18:00:00Z" },
        preference: "unavailable",
      });
    });
  });
});
