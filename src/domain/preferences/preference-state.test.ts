import { describe, expect, it } from "vitest";
import type { Preference } from "@/domain/records";
import {
  confirmPreference,
  correctPreference,
  declinePreference,
  removePreference,
  statePreference,
  suggestPreference,
  type NewPreference,
} from "@/domain/preferences/preference-state";

const evening: NewPreference = {
  id: "pref-1",
  userId: "user-1",
  description: "Interview practice in the evening",
  scope: "interview practice",
  preferredWindow: { start: "19:00", end: "21:00" },
};

function saved(status: Preference["status"], source: Preference["source"] = "confirmed-inference"): Preference {
  return { ...evening, version: 1, status, source };
}

describe("preference state", () => {
  describe("AC1: states change only through these functions", () => {
    it("saves a preference the user states as confirmed and user-stated", () => {
      expect(statePreference(evening)).toEqual({ ...evening, version: 0, status: "confirmed", source: "user-stated" });
    });

    it("saves a preference the assistant infers as tentative", () => {
      expect(suggestPreference(evening, [])).toEqual({
        kind: "updated",
        preference: { ...evening, version: 0, status: "tentative", source: "confirmed-inference" },
      });
    });

    it("confirms a tentative preference", () => {
      expect(confirmPreference(saved("tentative"))).toEqual({ kind: "updated", preference: saved("confirmed") });
    });

    it("returns unchanged when the preference is already confirmed", () => {
      expect(confirmPreference(saved("confirmed"))).toEqual({ kind: "unchanged", preference: saved("confirmed") });
    });

    it("removes a tentative preference the user declines", () => {
      expect(declinePreference(saved("tentative"))).toEqual({ kind: "updated", preference: saved("removed") });
    });

    it("removes a confirmed preference", () => {
      expect(removePreference(saved("confirmed"))).toEqual({ kind: "updated", preference: saved("removed") });
    });

    it("marks a corrected preference and returns a confirmed replacement in the user's words", () => {
      const morning: NewPreference = {
        ...evening,
        id: "pref-2",
        description: "Interview practice in the morning",
        preferredWindow: { start: "08:00", end: "10:00" },
      };
      expect(correctPreference(saved("confirmed"), morning)).toEqual({
        kind: "corrected",
        old: { ...saved("confirmed"), status: "corrected", supersededBy: "pref-2" },
        replacement: { ...morning, version: 0, status: "confirmed", source: "user-stated" },
      });
    });
  });
});

describe("closed preferences", () => {
  describe("AC3: a corrected or removed preference is never restored", () => {
    it.each(["corrected", "removed"] as const)("rejects every change to a %s preference", (status) => {
      const closed = saved(status);
      expect(confirmPreference(closed)).toEqual({ kind: "rejected", reason: "closed" });
      expect(declinePreference(closed)).toEqual({ kind: "rejected", reason: "closed" });
      expect(removePreference(closed)).toEqual({ kind: "rejected", reason: "closed" });
      expect(correctPreference(closed, { ...evening, id: "pref-2" })).toEqual({ kind: "rejected", reason: "closed" });
    });

    it.each(["corrected", "removed"] as const)(
      "rejects a new suggestion that matches a %s preference, even written differently",
      (status) => {
        const again: NewPreference = {
          ...evening,
          id: "pref-3",
          description: " interview PRACTICE in the evening ",
          scope: "Interview Practice",
        };
        expect(suggestPreference(again, [saved(status)])).toEqual({ kind: "rejected", reason: "previously-removed" });
      },
    );

    it("allows a suggestion that differs from a removed preference", () => {
      const different: NewPreference = { ...evening, id: "pref-4", description: "Interview practice on weekends" };
      expect(suggestPreference(different, [saved("removed")]).kind).toBe("updated");
    });

    it("lets the user state a removed preference again, since that is a new user fact", () => {
      expect(statePreference({ ...evening, id: "pref-5" }).status).toBe("confirmed");
    });
  });
});
