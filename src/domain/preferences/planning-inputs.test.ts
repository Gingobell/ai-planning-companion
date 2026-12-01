import { describe, expect, it } from "vitest";
import type { Preference } from "@/domain/records";
import { preferencesForPlanning } from "@/domain/preferences/planning-inputs";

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
