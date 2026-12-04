import { describe, expect, it } from "vitest";
import { applyEffortAnswers } from "@/domain/clarification/effort-questions";
import type { OpenQuestion, Task } from "@/domain/records";

const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id,
  userId: "alice",
  version: 1,
  title: `Task ${id}`,
  category: "School",
  priority: "medium",
  status: "not-started",
  remindersEnabled: false,
  acceptance: "accepted",
  deadline: { at: "2026-12-05T07:59:00Z", source: "external" },
  ...extra,
});

const question = (taskId: string, extra: Partial<OpenQuestion> = {}): OpenQuestion => ({
  id: `${taskId}:effort`,
  userId: "alice",
  version: 1,
  taskId,
  topic: "effort",
  question: `How long will ${taskId} take?`,
  status: "open",
  ...extra,
});

const context = (questions: OpenQuestion[]) => ({ questions, tasks: [task("t1")] });
const NONE = { tasks: [], questions: [], followUps: [] };

describe("applyEffortAnswers: an estimate is saved only when the user states it or agrees (T1)", () => {
  it("saves a duration the user states as the user's estimate and answers the question", () => {
    const changes = applyEffortAnswers(
      [{ questionIndex: 0, reply: "gave-duration", minutes: 90, statedByUser: true }],
      context([question("t1")]),
    );
    expect(changes.tasks).toEqual([task("t1", { estimatedMinutes: 90, estimateSource: "user" })]);
    expect(changes.questions).toEqual([question("t1", { status: "answered" })]);
    expect(changes.followUps).toEqual([]);
  });

  it("does not save a duration the user did not state, or one that is not a positive whole number of minutes", () => {
    for (const answer of [
      { minutes: 90, statedByUser: false },
      { minutes: 0, statedByUser: true },
      { minutes: 12.5, statedByUser: true },
      { minutes: 60 * 24 + 1, statedByUser: true },
    ]) {
      const changes = applyEffortAnswers(
        [{ questionIndex: 0, reply: "gave-duration", ...answer }],
        context([question("t1")]),
      );
      expect(changes.tasks).toEqual([]);
      expect(changes.followUps).toEqual([question("t1")]);
    }
  });

  it("stores the assistant's estimate as a proposal when the user is not sure", () => {
    const changes = applyEffortAnswers(
      [{ questionIndex: 0, reply: "not-sure", suggestedMinutes: 120 }],
      context([question("t1")]),
    );
    expect(changes.tasks).toEqual([]);
    expect(changes.questions).toEqual([question("t1", { proposedMinutes: 120 })]);
    expect(changes.followUps).toEqual(changes.questions);
  });

  it("saves the proposal as the assistant's estimate when the user agrees", () => {
    const changes = applyEffortAnswers(
      [{ questionIndex: 0, reply: "agrees" }],
      context([question("t1", { proposedMinutes: 120 })]),
    );
    expect(changes.tasks).toEqual([task("t1", { estimatedMinutes: 120, estimateSource: "assistant" })]);
    expect(changes.questions).toEqual([question("t1", { status: "answered" })]);
  });

  it("changes nothing when the user agrees but no estimate was suggested", () => {
    expect(applyEffortAnswers([{ questionIndex: 0, reply: "agrees" }], context([question("t1")]))).toEqual(NONE);
  });

  it("clears the proposal when the user declines, and keeps the question open", () => {
    const changes = applyEffortAnswers(
      [{ questionIndex: 0, reply: "declines" }],
      context([question("t1", { proposedMinutes: 120 })]),
    );
    expect(changes.questions).toEqual([question("t1")]);
    expect(changes.followUps).toEqual([question("t1")]);
  });

  it("ignores answers to unknown, answered or non-effort questions", () => {
    const changes = applyEffortAnswers(
      [
        { questionIndex: 2, reply: "gave-duration", minutes: 60, statedByUser: true },
        { questionIndex: 0, reply: "gave-duration", minutes: 60, statedByUser: true },
        { questionIndex: 1, reply: "gave-duration", minutes: 60, statedByUser: true },
      ],
      context([question("t1", { status: "answered" }), question("t1", { topic: "deadline", id: "t1:deadline" })]),
    );
    expect(changes).toEqual(NONE);
  });
});
