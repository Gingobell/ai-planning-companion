import { describe, expect, it } from "vitest";
import {
  applyConditionAnswers,
  conditionQuestions,
  type ConditionAnswerContext,
  type ProposedPreference,
} from "@/domain/clarification/condition-question";
import type { OpenQuestion, Preference } from "@/domain/records";

const userId = "user-1";
const timeZone = "America/Los_Angeles";
// Friday, Dec 4, 14:00 in Los Angeles; the local day ends at Saturday 00:00, 08:00 UTC.
const now = "2026-12-04T22:00:00Z";
const endOfToday = "2026-12-05T08:00:00Z";

const afternoon: ProposedPreference = {
  description: "Focused work in the afternoon",
  scope: "focused work",
  preferredWindow: { start: "13:00", end: "17:00" },
};

const question = (overrides: Partial<OpenQuestion> = {}): OpenQuestion => ({
  id: "m1:condition:0",
  userId,
  version: 0,
  topic: "condition",
  question: "Is this just today, or should focused work move to the afternoon from now on?",
  status: "open",
  condition: "slept badly",
  conditionEndsAt: endOfToday,
  proposedPreference: afternoon,
  ...overrides,
});

const preference = (overrides: Partial<Preference>): Preference => ({
  id: "pref-1",
  userId,
  version: 1,
  ...afternoon,
  status: "confirmed",
  source: "user-stated",
  ...overrides,
});

const context = (overrides: Partial<ConditionAnswerContext> = {}): ConditionAnswerContext => ({
  questions: [question()],
  preferences: [],
  userId,
  now,
  timeZone,
  ...overrides,
});

describe("conditionQuestions", () => {
  it("asks one open question per condition, with the proposal, ending at the end of the local day", () => {
    const questions = conditionQuestions([{ description: "slept badly", proposal: afternoon }], {
      userId,
      messageId: "m1",
      now,
      timeZone,
    });
    expect(questions).toEqual([
      {
        id: "m1:condition:0",
        userId,
        version: 0,
        topic: "condition",
        question: "",
        status: "open",
        condition: "slept badly",
        conditionEndsAt: endOfToday,
        proposedPreference: afternoon,
      },
    ]);
  });

  it("keeps an end the user named when it is later than now, and ignores one that is not", () => {
    const later = "2026-12-07T08:00:00Z";
    const questions = conditionQuestions(
      [
        { description: "busy week", endsAt: later, proposal: afternoon },
        { description: "tired", endsAt: "2026-12-04T21:00:00Z", proposal: afternoon },
      ],
      { userId, messageId: "m1", now, timeZone },
    );
    expect(questions.map((q) => [q.id, q.conditionEndsAt])).toEqual([
      ["m1:condition:0", later],
      ["m1:condition:1", endOfToday],
    ]);
  });
});

describe("conditionQuestions: a proposal with an impossible time is dropped, not saved (review of #20)", () => {
  it.each([
    ["24:00", "an hour past the day"],
    ["12:60", "a minute past the hour"],
  ])("drops a proposal ending at %s (%s)", (end) => {
    const questions = conditionQuestions(
      [{ description: "tired", proposal: { ...afternoon, preferredWindow: { start: "13:00", end } } }],
      { userId, messageId: "m1", now, timeZone },
    );
    expect(questions).toEqual([]);
  });

  it("drops a proposal whose window does not end after it starts, and keeps the valid ones", () => {
    const questions = conditionQuestions(
      [
        { description: "tired", proposal: { ...afternoon, preferredWindow: { start: "17:00", end: "17:00" } } },
        { description: "slept badly", proposal: afternoon },
      ],
      { userId, messageId: "m1", now, timeZone },
    );
    expect(questions.map((q) => [q.id, q.condition])).toEqual([["m1:condition:1", "slept badly"]]);
  });
});

describe("applyConditionAnswers", () => {
  it("saves a temporary answer as a context from now to the question's end, and no preference", () => {
    const changes = applyConditionAnswers([{ questionIndex: 0, reply: "temporary" }], context());
    expect(changes.contexts).toEqual([
      {
        id: "m1:condition:0:context",
        userId,
        version: 0,
        description: "slept badly",
        startsAt: now,
        endsAt: endOfToday,
      },
    ]);
    expect(changes.preferences).toEqual([]);
    expect(changes.rejected).toEqual([]);
    expect(changes.questions).toEqual([{ ...question(), status: "answered" }]);
  });

  it("uses the period the user named in a temporary answer", () => {
    const changes = applyConditionAnswers(
      [{ questionIndex: 0, reply: "temporary", endsAt: "2026-12-06T08:00:00Z" }],
      context(),
    );
    expect(changes.contexts[0]?.endsAt).toBe("2026-12-06T08:00:00Z");
  });

  it("ends a temporary condition at most 14 days ahead, at the end of that day (review of #87)", () => {
    // Now is Friday, Dec 4 in Los Angeles; 14 days later is Friday, Dec 18, which ends at 08:00 UTC on Dec 19.
    const changes = applyConditionAnswers(
      [{ questionIndex: 0, reply: "temporary", endsAt: "2027-06-01T07:00:00Z" }],
      context(),
    );
    expect(changes.contexts[0]?.endsAt).toBe("2026-12-19T08:00:00Z");

    const [asked] = conditionQuestions(
      [{ description: "busy semester", endsAt: "2027-06-01T07:00:00Z", proposal: afternoon }],
      { userId, messageId: "m1", now, timeZone },
    );
    expect(asked?.conditionEndsAt).toBe("2026-12-19T08:00:00Z");
  });

  it("ends a temporary answer given on a later day at the end of that day", () => {
    // Saturday, Dec 5, 10:00 in Los Angeles, after the question's own day ended.
    const changes = applyConditionAnswers(
      [{ questionIndex: 0, reply: "temporary" }],
      context({ now: "2026-12-05T18:00:00Z" }),
    );
    expect(changes.contexts[0]).toMatchObject({ startsAt: "2026-12-05T18:00:00Z", endsAt: "2026-12-06T08:00:00Z" });
  });

  it("confirms the proposal through the preference rules when the user says it happens from now on", () => {
    const changes = applyConditionAnswers([{ questionIndex: 0, reply: "recurring" }], context());
    expect(changes.preferences).toEqual([
      {
        id: "m1:condition:0:preference",
        userId,
        version: 0,
        ...afternoon,
        status: "confirmed",
        source: "confirmed-inference",
      },
    ]);
    expect(changes.contexts).toEqual([]);
    expect(changes.questions).toEqual([{ ...question(), status: "answered" }]);
  });

  it.each(["removed", "corrected"] as const)("never brings back a %s preference", (status) => {
    const closed = preference({ status, scope: "Focused Work ", description: "focused work in the afternoon" });
    const changes = applyConditionAnswers(
      [{ questionIndex: 0, reply: "recurring" }],
      context({ preferences: [closed] }),
    );
    expect(changes.preferences).toEqual([]);
    expect(changes.rejected).toEqual([afternoon]);
    expect(changes.questions).toEqual([{ ...question(), status: "answered" }]);
  });

  it("changes nothing without an answer, for another topic, an answered question or a repeated answer", () => {
    const deadline: OpenQuestion = { ...question(), id: "m1:deadline", topic: "deadline" };
    const none = applyConditionAnswers([], context());
    const others = applyConditionAnswers(
      [
        { questionIndex: 0, reply: "recurring" },
        { questionIndex: 1, reply: "temporary" },
      ],
      context({ questions: [deadline, question({ status: "answered" })] }),
    );
    const twice = applyConditionAnswers(
      [
        { questionIndex: 0, reply: "temporary" },
        { questionIndex: 0, reply: "recurring" },
      ],
      context(),
    );
    const empty = { questions: [], contexts: [], preferences: [], rejected: [] };
    expect(none).toEqual(empty);
    expect(others).toEqual(empty);
    expect(twice.contexts).toHaveLength(1);
    expect(twice.preferences).toEqual([]);
  });
});
