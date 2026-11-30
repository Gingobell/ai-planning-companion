import { describe, expect, it } from "vitest";
import { applyAvailabilityAnswers } from "@/domain/clarification/availability-question";
import type { OpenQuestion, User } from "@/domain/records";

const user: User = { id: "alice", version: 1, timeZone: "America/Los_Angeles", availability: {}, checkInTimes: [] };

const question = (extra: Partial<OpenQuestion> = {}): OpenQuestion => ({
  id: "t1:availability",
  userId: "alice",
  version: 1,
  taskId: "t1",
  topic: "availability",
  question: "When do you usually work?",
  status: "open",
  ...extra,
});

const WEEKDAYS = [1, 2, 3, 4, 5] as const;

describe("applyAvailabilityAnswers: only hours the user states become availability (T2)", () => {
  it("saves the stated hours as the user's weekly availability and answers the question", () => {
    const changes = applyAvailabilityAnswers(
      [
        {
          questionIndex: 0,
          reply: "gave-hours",
          statedByUser: true,
          windows: [
            { days: [...WEEKDAYS], start: "09:00", end: "12:00" },
            { days: [1, 3], start: "14:00", end: "17:30" },
          ],
        },
      ],
      { questions: [question()], user },
    );
    const morning = { start: "09:00", end: "12:00" };
    const afternoon = { start: "14:00", end: "17:30" };
    expect(changes.user?.availability).toEqual({
      1: [morning, afternoon],
      2: [morning],
      3: [morning, afternoon],
      4: [morning],
      5: [morning],
    });
    expect(changes.questions).toEqual([question({ status: "answered" })]);
    expect(changes.followUps).toEqual([]);
  });

  it("saves nothing and asks again when the hours were not stated or any window is invalid", () => {
    for (const answer of [
      { statedByUser: false, windows: [{ days: [1 as const], start: "09:00", end: "17:00" }] },
      { statedByUser: true, windows: [] },
      { statedByUser: true, windows: [{ days: [1 as const], start: "17:00", end: "09:00" }] },
      { statedByUser: true, windows: [{ days: [1 as const], start: "9am", end: "17:00" }] },
      { statedByUser: true, windows: [{ days: [], start: "09:00", end: "17:00" }] },
      { statedByUser: true, windows: [{ days: [8 as never], start: "09:00", end: "17:00" }] },
    ]) {
      const changes = applyAvailabilityAnswers([{ questionIndex: 0, reply: "gave-hours", ...answer }], {
        questions: [question()],
        user,
      });
      expect(changes.user).toBeUndefined();
      expect(changes.followUps).toEqual([question()]);
    }
  });

  it("asks again when the user is not sure", () => {
    const changes = applyAvailabilityAnswers([{ questionIndex: 0, reply: "not-sure" }], {
      questions: [question()],
      user,
    });
    expect(changes).toEqual({ questions: [], followUps: [question()] });
  });

  it("ignores answers to unknown, answered or other-topic questions", () => {
    const stated = {
      reply: "gave-hours" as const,
      statedByUser: true,
      windows: [{ days: [1 as const], start: "09:00", end: "17:00" }],
    };
    const changes = applyAvailabilityAnswers(
      [
        { questionIndex: 5, ...stated },
        { questionIndex: 0, ...stated },
        { questionIndex: 1, ...stated },
      ],
      { questions: [question({ status: "answered" }), question({ topic: "effort", id: "t1:effort" })], user },
    );
    expect(changes).toEqual({ questions: [], followUps: [] });
  });
});
