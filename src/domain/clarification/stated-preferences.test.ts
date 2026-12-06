import { describe, expect, it } from "vitest";
import { statedPreferences } from "@/domain/clarification/stated-preferences";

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
