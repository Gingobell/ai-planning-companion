import { describe, expect, it } from "vitest";
import { planCapture, type ExtractedItem } from "@/domain/capture/plan-capture";

const context = { userId: "alice", messageId: "m1", timeZone: "America/Los_Angeles" };
const item = (estimate?: ExtractedItem["estimate"]): ExtractedItem => ({
  kind: "task",
  title: "Write the lab report",
  category: "School",
  ...(estimate === undefined ? {} : { estimate }),
});

describe("planCapture: a duration the user states is saved as the user's estimate (T1)", () => {
  it("saves a stated duration as the task's estimate from the user", () => {
    const [task] = planCapture({ items: [item({ minutes: 120, statedByUser: true })] }, context).tasks;
    expect(task).toMatchObject({ estimatedMinutes: 120, estimateSource: "user" });
  });

  it("saves no estimate when the model guessed it or the duration is not a positive whole number of minutes", () => {
    for (const estimate of [
      { minutes: 120, statedByUser: false },
      { minutes: 0, statedByUser: true },
      { minutes: 30.5, statedByUser: true },
    ]) {
      const [task] = planCapture({ items: [item(estimate)] }, context).tasks;
      expect(task?.estimatedMinutes).toBeUndefined();
      expect(task?.estimateSource).toBeUndefined();
    }
  });
});

describe("planCapture: a task linked to a confirmed preference keeps its scope (U1)", () => {
  const scopes = ["interview practice", "all"];

  it("saves the scope of the preference the model linked", () => {
    const [task] = planCapture(
      { items: [{ ...item(), preferenceIndex: 0 }] },
      { ...context, preferenceScopes: scopes },
    ).tasks;
    expect(task?.preferenceScope).toBe("interview practice");
  });

  it("ignores an index outside the listed preferences, or a link when no preferences were listed", () => {
    const outside = planCapture(
      { items: [{ ...item(), preferenceIndex: 2 }] },
      { ...context, preferenceScopes: scopes },
    );
    const unlisted = planCapture({ items: [{ ...item(), preferenceIndex: 0 }] }, context);
    expect(outside.tasks[0]).not.toHaveProperty("preferenceScope");
    expect(unlisted.tasks[0]).not.toHaveProperty("preferenceScope");
  });
});
