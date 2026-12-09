import { describe, expect, it } from "vitest";
import { statedPreferences } from "@/domain/clarification/stated-preferences";
import { statePreference } from "@/domain/preferences/preference-state";

const context = { userId: "alice", messageId: "m1", existing: [] };
const evening = {
  description: "Interview practice in the evening",
  scope: "interview practice",
  preferredWindow: { start: "18:00", end: "21:00" },
};

describe("statedPreferences: a window with an impossible time is never saved (review of #20)", () => {
  it.each([
    { start: "18:00", end: "24:00" },
    { start: "18:60", end: "21:00" },
    { start: "21:00", end: "18:00" },
    { start: "18:00", end: "18:00" },
  ])("drops a preference with the window $start to $end", (preferredWindow) => {
    expect(statedPreferences([{ ...evening, preferredWindow }], context)).toEqual([]);
  });

  it("keeps a valid preference next to a dropped one, with its own position in the id", () => {
    const kept = statedPreferences(
      [{ ...evening, preferredWindow: { start: "18:00", end: "24:00" } }, evening],
      context,
    );
    expect(kept.map((p) => [p.id, p.status])).toEqual([["m1:preference:1", "confirmed"]]);
  });

  it("keeps a preference without a window", () => {
    const { preferredWindow, ...noWindow } = evening;
    void preferredWindow;
    expect(statedPreferences([noWindow], context)).toHaveLength(1);
  });
});

describe("statedPreferences: restating a preference with a new window corrects it (review of #87)", () => {
  const saved = { ...statePreference({ id: "m0:preference:0", userId: "alice", ...evening }), version: 1 };
  const later = { ...evening, preferredWindow: { start: "19:00", end: "22:00" } };

  it("marks the open preference corrected and saves the new window in its place", () => {
    const changes = statedPreferences([later], { ...context, existing: [saved] });
    expect(changes).toEqual([
      { ...saved, status: "corrected", supersededBy: "m1:preference:0" },
      { ...statePreference({ id: "m1:preference:0", userId: "alice", ...later }) },
    ]);
  });

  it("saves nothing again when the same window is restated, or when no window is given", () => {
    const { preferredWindow, ...noWindow } = evening;
    void preferredWindow;
    expect(statedPreferences([evening, noWindow], { ...context, existing: [saved] })).toEqual([]);
  });

  it("saves nothing again on a retry after the correction was saved", () => {
    const [old, replacement] = statedPreferences([later], { ...context, existing: [saved] });
    if (old === undefined || replacement === undefined) throw new Error("expected a correction");
    const existing = [old, { ...replacement, version: 1 }];
    expect(statedPreferences([later], { ...context, existing })).toEqual([]);
  });
});
