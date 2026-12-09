import { describe, expect, it } from "vitest";
import type { Message, OpenQuestion, Task, TimeBlock } from "@/domain/records";
import { chatAnswers, EARLIER_LIMIT } from "@/server/chat/chat-answers";

const USER = "user-1";
const TZ = "America/Los_Angeles";
const TODAY = "2026-12-08";

const task = (id: string, title: string, extra: Partial<Task> = {}): Task => ({
  id,
  userId: USER,
  version: 1,
  title,
  category: "School",
  priority: "medium",
  status: "not-started",
  remindersEnabled: false,
  acceptance: "accepted",
  ...extra,
});

const message = (id: string, role: Message["role"], createdAt: string, text = "..."): Message => ({
  id,
  userId: USER,
  version: 1,
  chatDate: TODAY,
  role,
  text,
  createdAt,
});

const question = (id: string, taskId: string, askedIn: string, extra: Partial<OpenQuestion> = {}): OpenQuestion => ({
  id,
  userId: USER,
  version: 1,
  taskId,
  topic: "deadline",
  question: "When is it due?",
  status: "open",
  askedIn,
  ...extra,
});

const tasks = [
  task("lab", "Lab 5"),
  task("essay", "Write the essay"),
  task("resume", "Update my resume"),
  task("blog", "Finish the blog post"),
  task("slides", "Make the slides"),
];

// A morning chat: the user sent two messages, and each got a reply.
const morning = [
  message("m1", "user", "2026-12-08T16:00:00Z"),
  message("m1:reply", "assistant", "2026-12-08T16:00:05Z"),
  message("m2", "user", "2026-12-08T16:10:00Z"),
  message("m2:reply", "assistant", "2026-12-08T16:10:05Z"),
];

const select = (input: Partial<Parameters<typeof chatAnswers>[0]>) =>
  chatAnswers({ messages: morning, questions: [], tasks, timeBlocks: [], timeZone: TZ, ...input });

const titles = (asked: { taskTitle: string }[]) => asked.map((entry) => entry.taskTitle);

describe("chatAnswers (#22)", () => {
  it("offers the latest reply's open questions as now, with their answers", () => {
    const answers = select({
      questions: [
        question("q-lab", "lab", "m2:reply", {
          topic: "availability",
          answerOptions: ["Weekdays 9:00 to 17:00", "Every day 9:00 to 22:00"],
        }),
      ],
    });

    expect(answers.asked).toEqual([
      {
        id: "q-lab",
        topic: "availability",
        taskTitle: "Lab 5",
        options: ["Weekdays 9:00 to 17:00", "Every day 9:00 to 22:00"],
      },
    ]);
    expect(answers.earlier).toEqual([]);
  });

  it("brings back an open question an earlier reply asked, after the latest reply asked something else", () => {
    const answers = select({
      questions: [question("q-essay", "essay", "m1:reply"), question("q-lab", "lab", "m2:reply")],
    });

    expect(titles(answers.asked)).toEqual(["Lab 5"]);
    expect(titles(answers.earlier)).toEqual(["Write the essay"]);
  });

  it("lists earlier questions earliest asked first, starting with ones from earlier days, at most three", () => {
    const answers = select({
      questions: [
        question("q-slides", "slides", "m2:reply"),
        question("q-essay", "essay", "m1:reply"),
        question("q-blog", "blog", "yesterday:reply"),
        question("q-resume", "resume", "m1:reply", { topic: "effort", proposedMinutes: 90 }),
      ],
      messages: [
        ...morning,
        message("m3", "user", "2026-12-08T17:00:00Z"),
        message("m3:reply", "assistant", "2026-12-08T17:00:05Z"),
      ],
    });

    expect(EARLIER_LIMIT).toBe(3);
    expect(titles(answers.earlier)).toEqual(["Finish the blog post", "Write the essay", "Update my resume"]);
    expect(answers.earlier[2]).toMatchObject({ topic: "effort", proposed: "1 hour 30 minutes" });
  });

  it("leaves out answered questions", () => {
    const answers = select({
      questions: [question("q-essay", "essay", "m1:reply", { status: "answered" })],
    });
    expect(answers.asked).toEqual([]);
    expect(answers.earlier).toEqual([]);
  });

  it("brings back every open question after a check-in message, which asks none itself", () => {
    const answers = select({
      questions: [question("q-essay", "essay", "m1:reply"), question("q-lab", "lab", "m2:reply")],
      messages: [...morning, message("u1:check-in:2026-12-08T09:00:message", "assistant", "2026-12-08T17:00:00Z")],
    });

    expect(answers.asked).toEqual([]);
    expect(titles(answers.earlier)).toEqual(["Write the essay", "Lab 5"]);
  });

  it("keeps showing the questions when the latest message is the user's, as after a failed reply", () => {
    const answers = select({
      questions: [question("q-lab", "lab", "m2:reply")],
      messages: [...morning, message("m3", "user", "2026-12-08T17:00:00Z", "Every day 9:00 to 22:00")],
    });

    expect(titles(answers.earlier)).toEqual(["Lab 5"]);
  });

  it("brings back open questions on a new day, before any message", () => {
    const answers = select({ questions: [question("q-essay", "essay", "yesterday:reply")], messages: [] });
    expect(titles(answers.earlier)).toEqual(["Write the essay"]);
  });

  it("offers proposed time blocks whatever the latest message is", () => {
    const block: TimeBlock = {
      id: "lab:block",
      userId: USER,
      version: 1,
      taskId: "lab",
      start: "2026-12-08T22:00:00Z",
      end: "2026-12-08T23:00:00Z",
      status: "proposed",
    };
    const accepted: TimeBlock = { ...block, id: "essay:block", taskId: "essay", status: "accepted" };

    const answers = select({
      timeBlocks: [block, accepted],
      messages: [...morning, message("m3", "user", "2026-12-08T17:00:00Z")],
    });

    expect(answers.blocks).toEqual([
      { id: "lab:block", start: block.start, taskTitle: "Lab 5", when: "Tue, Dec 8, 2:00 PM to 3:00 PM" },
    ]);
  });
});
