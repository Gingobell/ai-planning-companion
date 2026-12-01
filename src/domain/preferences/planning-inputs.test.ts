import { describe, expect, it } from "vitest";
import type { Preference, TemporaryContext } from "@/domain/records";
import { activeContexts, preferencesForPlanning } from "@/domain/preferences/planning-inputs";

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
