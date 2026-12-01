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
