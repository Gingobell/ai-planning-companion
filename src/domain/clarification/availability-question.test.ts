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

describe("applyAvailabilityAnswers: working hours the message states without being asked (#108)", () => {
  const weekdays = [{ days: [...WEEKDAYS], start: "09:00", end: "18:00" }];
  const nineToSix = { start: "09:00", end: "18:00" };
  const WEEKDAYS_9_TO_6 = { 1: [nineToSix], 2: [nineToSix], 3: [nineToSix], 4: [nineToSix], 5: [nineToSix] };

  it("saves stated hours as availability when no working-hours question is open", () => {
    const changes = applyAvailabilityAnswers([], {
      questions: [],
      user,
      statedHours: { windows: weekdays, statedByUser: true },
    });
    expect(changes).toEqual({ user: { ...user, availability: WEEKDAYS_9_TO_6 }, questions: [], followUps: [] });
  });

  it("answers every open working-hours question, and no other question, when the message states the hours", () => {
    const other = question({ id: "t2:availability", taskId: "t2" });
    const effort = question({ id: "t1:effort", topic: "effort" });
    const changes = applyAvailabilityAnswers([], {
      questions: [question(), other, effort, question({ id: "t3:availability", taskId: "t3", status: "answered" })],
      user,
      statedHours: { windows: weekdays, statedByUser: true },
    });
    expect(changes.user?.availability).toEqual(WEEKDAYS_9_TO_6);
    expect(changes.questions).toEqual([question({ status: "answered" }), { ...other, status: "answered" }]);
    expect(changes.followUps).toEqual([]);
  });

  it("ignores hours the model assumed or that are invalid", () => {
    for (const statedHours of [
      { windows: weekdays, statedByUser: false },
      { windows: [], statedByUser: true },
      { windows: [{ days: [1 as const], start: "18:00", end: "09:00" }], statedByUser: true },
    ]) {
      const changes = applyAvailabilityAnswers([], { questions: [question()], user, statedHours });
      expect(changes).toEqual({ questions: [], followUps: [] });
    }
  });

  it("keeps the hours of an answer to the question when both are given", () => {
    const answered = [{ days: [1 as const], start: "10:00", end: "12:00" }];
    const changes = applyAvailabilityAnswers(
      [{ questionIndex: 0, reply: "gave-hours", statedByUser: true, windows: answered }],
      { questions: [question()], user, statedHours: { windows: weekdays, statedByUser: true } },
    );
    expect(changes.user?.availability).toEqual({ 1: [{ start: "10:00", end: "12:00" }] });
    expect(changes.questions).toEqual([question({ status: "answered" })]);
  });
});
