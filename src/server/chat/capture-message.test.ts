import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ExtractedItem } from "@/domain/capture/plan-capture";
import type { Preference, Task, TimeBlock } from "@/domain/records";
import type { DeadlineAnswer } from "@/domain/clarification/deadline-questions";
import { editTask } from "@/domain/editing/edit-task";
import { createPostgresRepositories } from "@/data/postgres/repositories";
import { createTestDb } from "@/data/postgres/test-db";
import { ALICE, BOB, makeUser } from "@/data/repository-contract";
import { scopeToUser, type ScopedRepositories } from "@/data/scoped-repositories";
import { createFakeLanguageModel } from "@/llm/fake-language-model";
import type { GenerateJsonResult } from "@/llm/language-model";
import { captureMessage, templateReply, type CaptureMessageInput } from "@/server/chat/capture-message";
import { captureSystemPrompt } from "@/server/chat/capture-schema";
import type { ReplyFacts } from "@/server/chat/reply-schema";
import { replySystemPrompt } from "@/server/chat/reply-schema";
import { undoLastEdit } from "@/server/editing/apply";
import { loadSchedule } from "@/server/schedule/load";

type CaptureChoice = NonNullable<CaptureMessageInput["choice"]>;
type BlockChoice = NonNullable<CaptureMessageInput["blockChoice"]>;

const NOW = "2026-11-24T18:00:00Z"; // Tuesday 10:00 in Los Angeles
const TZ = "America/Los_Angeles";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let repos: ScopedRepositories;
let bobRepos: ScopedRepositories;

beforeAll(async () => {
  testDb = await createTestDb();
  repos = scopeToUser(createPostgresRepositories(testDb.db), ALICE);
  bobRepos = scopeToUser(createPostgresRepositories(testDb.db), BOB);
});

beforeEach(async () => {
  await testDb.db.execute(sql`truncate table users cascade`);
  await repos.user.save(makeUser(ALICE));
  await bobRepos.user.save(makeUser(BOB));
});

afterAll(async () => {
  await testDb.close();
});

function extracted(...items: ExtractedItem[]): GenerateJsonResult {
  return { kind: "ok", value: { items } };
}

// The reply is phrased by a second model call; when it is unavailable a template reply is used.
const NO_PHRASING: GenerateJsonResult = { kind: "unavailable" };

function capture(text: string, ...results: GenerateJsonResult[]) {
  const fake = createFakeLanguageModel(...results);
  const run = (messageId = "msg-1") =>
    captureMessage({ repos, model: fake.model, userId: ALICE, messageId, text, now: NOW, timeZone: TZ });
  return { run, requests: fake.requests };
}

const blog: ExtractedItem = { kind: "task", title: "Finish the CS6983 blog post", category: "School" };
const BLOG_ID = "msg-1:task:0";
const BLOG_QUESTION = `${BLOG_ID}:deadline`;

function withAnswers(answers: DeadlineAnswer[], ...items: ExtractedItem[]): GenerateJsonResult {
  return { kind: "ok", value: { items, answers } };
}

function phrased(reply: string, ...questions: string[]): GenerateJsonResult {
  return { kind: "ok", value: { reply, questions } };
}

// `choice` is a button press under an open question; the text is then the button's label.
function send(
  messageId: string,
  text: string,
  results: GenerateJsonResult[],
  choice?: CaptureChoice,
  blockChoice?: BlockChoice,
) {
  const fake = createFakeLanguageModel(...results);
  const input = { repos, model: fake.model, userId: ALICE, messageId, text, now: NOW, timeZone: TZ };
  const result = captureMessage({
    ...input,
    ...(choice === undefined ? {} : { choice }),
    ...(blockChoice === undefined ? {} : { blockChoice }),
  });
  return { result, requests: fake.requests };
}

const lab: ExtractedItem = {
  kind: "task",
  title: "Lab 5 for CS6983",
  category: "School",
  deadline: { localDate: "2026-11-26", localTime: "23:59", statedByUser: true },
};

describe("captureMessage", () => {
  describe("C1: a mentioned goal or task is saved before anything is asked", () => {
    it("saves the user's message and the task it mentions", async () => {
      const { run } = capture("Lab 5 for CS6983 is due Thursday at 11:59 pm.", extracted(lab), NO_PHRASING);
      const result = await run();

      expect(result.kind).toBe("captured");
      const tasks = await repos.tasks.list();
      expect(tasks.map((t) => t.title)).toEqual(["Lab 5 for CS6983"]);
      const messages = await repos.messages.listByChatDate("2026-11-24");
      expect(messages[0]).toMatchObject({ role: "user", text: "Lab 5 for CS6983 is due Thursday at 11:59 pm." });
    });

    it("keeps the user's message when the model is unavailable, and saves nothing else", async () => {
      const { run } = capture("Lab 5 for CS6983 is due Thursday.", { kind: "unavailable" });
      expect(await run()).toEqual({ kind: "model-unavailable" });
      expect(await repos.tasks.list()).toEqual([]);
      expect((await repos.messages.listByChatDate("2026-11-24")).map((m) => m.role)).toEqual(["user"]);
    });

    it("stops with save-failed, without asking the model, when the message cannot be saved", async () => {
      // An id another account already uses cannot be saved for this user (PRD Section 7: success only after saving).
      await bobRepos.messages.save({
        id: "msg-1",
        userId: BOB,
        version: 0,
        chatDate: "2026-11-24",
        role: "user",
        text: "Bob's message",
        createdAt: NOW,
      });
      const { run, requests } = capture("Lab 5 for CS6983 is due Thursday.", extracted(lab));
      expect(await run()).toEqual({ kind: "save-failed" });
      expect(requests).toHaveLength(0);
      expect(await repos.tasks.list()).toEqual([]);
    });
  });

  describe("C2: goals and tasks are told apart, and a task can be linked to a goal or stand alone", () => {
    it("saves a goal, a task linked to it and a task on its own", async () => {
      const { run } = capture(
        "I want to land a summer internship, so update my resume this week. Also call the dentist.",
        extracted(
          { kind: "goal", title: "Land a summer internship", category: "Career", horizon: "long" },
          { kind: "task", title: "Update my resume", category: "Career", goalIndex: 0 },
          { kind: "task", title: "Call the dentist", category: "Health" },
        ),
        NO_PHRASING,
      );
      await run();

      const goals = await repos.goals.list();
      expect(goals.map((g) => g.title)).toEqual(["Land a summer internship"]);
      const tasks = await repos.tasks.list();
      const byTitle = Object.fromEntries(tasks.map((t) => [t.title, t]));
      expect(byTitle["Update my resume"].goalId).toBe(goals[0].id);
      expect(byTitle["Call the dentist"].goalId).toBeUndefined();
    });

    it("ignores a goal link that does not point at a goal in the same message", async () => {
      const { run } = capture(
        "Update my resume.",
        extracted({ kind: "task", title: "Update my resume", category: "Career", goalIndex: 3 }),
        NO_PHRASING,
      );
      await run();
      expect((await repos.tasks.list())[0].goalId).toBeUndefined();
    });
  });

  describe("C3: each item gets a suggested category the user can edit", () => {
    it("saves the suggested category as data, and a later edit replaces it", async () => {
      const { run } = capture(
        "I want to run a half marathon; sign up for the April race.",
        extracted(
          { kind: "goal", title: "Run a half marathon", category: "Health", horizon: "long" },
          { kind: "task", title: "Sign up for the April race", category: "Running", goalIndex: 0 },
        ),
        NO_PHRASING,
      );
      await run();

      expect((await repos.goals.list())[0].category).toBe("Health");
      const [task] = await repos.tasks.list();
      expect(task.category).toBe("Running");
      expect(await repos.tasks.save({ ...task, category: "Fitness" })).toMatchObject({ kind: "saved" });
      expect((await repos.tasks.get(task.id))?.category).toBe("Fitness");
    });
  });

  describe("C4: a deadline is saved only when the user stated one; long-term goals need none", () => {
    const task = (deadline: ExtractedItem["deadline"]): ExtractedItem => ({
      kind: "task",
      title: "Lab 5",
      category: "School",
      deadline,
    });

    async function deadlineOf(item: ExtractedItem) {
      await capture("Lab 5", extracted(item), NO_PHRASING).run();
      return (await repos.tasks.list())[0].deadline;
    }

    it("turns a stated local date and time into a UTC instant marked external", async () => {
      expect(await deadlineOf(task({ localDate: "2026-11-26", localTime: "23:59", statedByUser: true }))).toEqual({
        at: "2026-11-27T07:59:00Z",
        source: "external",
      });
    });

    it("uses the end of the stated day when no time is given", async () => {
      expect(await deadlineOf(task({ localDate: "2026-11-26", statedByUser: true }))).toEqual({
        at: "2026-11-27T07:59:00Z",
        source: "external",
      });
    });

    it("drops a deadline the model guessed", async () => {
      expect(await deadlineOf(task({ localDate: "2026-11-26", statedByUser: false }))).toBeUndefined();
    });

    it("drops a date that does not exist instead of failing", async () => {
      expect(await deadlineOf(task({ localDate: "2026-02-30", statedByUser: true }))).toBeUndefined();
    });

    it("saves a long-term goal without a deadline", async () => {
      await capture(
        "I want to get better at public speaking.",
        extracted({ kind: "goal", title: "Get better at public speaking", category: "Growth", horizon: "long" }),
        NO_PHRASING,
      ).run();
      const [goal] = await repos.goals.list();
      expect(goal).toMatchObject({ horizon: "long", status: "active" });
      expect(goal.deadline).toBeUndefined();
    });
  });

  describe("C5: retrying the same message creates no duplicates", () => {
    it("recognizes a finished capture, asks the model only once and saves each record once", async () => {
      const { run, requests } = capture(
        "Lab 5 for CS6983 is due Thursday at 11:59 pm.",
        extracted(lab),
        NO_PHRASING,
        extracted(lab),
      );
      const first = await run();
      const second = await run();

      expect(second).toEqual(first);
      expect(requests).toHaveLength(2);
      expect(await repos.tasks.list()).toHaveLength(1);
      expect((await repos.messages.listByChatDate("2026-11-24")).map((m) => m.role)).toEqual(["user", "assistant"]);
    });

    it("finishes a capture that failed at the model when the same message is sent again", async () => {
      const { run } = capture(
        "Lab 5 for CS6983 is due Thursday.",
        { kind: "unavailable" },
        extracted(lab),
        NO_PHRASING,
      );
      expect(await run()).toEqual({ kind: "model-unavailable" });
      expect((await run()).kind).toBe("captured");
      expect(await repos.tasks.list()).toHaveLength(1);
      expect((await repos.messages.listByChatDate("2026-11-24")).map((m) => m.role)).toEqual(["user", "assistant"]);
    });
  });

  describe("Q4: each question asked is saved as an open question, and answers in later messages count", () => {
    it("asks for the deadline of a new task, saves the question and replies with the phrased text", async () => {
      const { result } = send("msg-1", "Finish the CS6983 blog post", [
        extracted(blog),
        phrased("Saved it. When is the blog post due?", "When is the blog post due?"),
      ]);
      expect(await result).toMatchObject({ kind: "captured", reply: "Saved it. When is the blog post due?" });
      expect(await repos.openQuestions.list()).toEqual([
        {
          id: `${BLOG_ID}:deadline`,
          userId: ALICE,
          version: 1,
          taskId: BLOG_ID,
          topic: "deadline",
          question: "When is the blog post due?",
          status: "open",
          askedIn: "msg-1:reply",
        },
      ]);
    });

    it("asks no deadline question about goals or tasks whose deadline the user stated", async () => {
      // The task with a deadline is asked how long it takes instead (#13).
      const { result } = send("msg-1", "Lab 5 is due Thursday; I want to land an internship.", [
        extracted(lab, { kind: "goal", title: "Land an internship", category: "Career", horizon: "long" }),
        phrased("Saved both. How long will lab 5 take?", "How long will lab 5 take?"),
      ]);
      await result;
      expect((await repos.openQuestions.list()).map((question) => question.topic)).toEqual(["effort"]);
    });

    it("uses a template question when the reply cannot be phrased", async () => {
      const { result } = send("msg-1", "Finish the CS6983 blog post", [extracted(blog), NO_PHRASING]);
      const captured = await result;
      expect(captured.kind === "captured" && captured.reply).toContain('When is "Finish the CS6983 blog post" due?');
      const [question] = await repos.openQuestions.list();
      expect(question.question).toContain('When is "Finish the CS6983 blog post" due?');
    });

    it("does not save a second question when a capture that stopped before its reply is sent again", async () => {
      // Bob owning the reply's id makes the first reply save fail after the question was saved.
      await bobRepos.messages.save({
        id: "msg-1:reply",
        userId: BOB,
        version: 0,
        chatDate: "2026-11-24",
        role: "assistant",
        text: "Bob's reply",
        createdAt: NOW,
      });
      expect(await send("msg-1", "Finish the blog post", [extracted(blog), NO_PHRASING]).result).toEqual({
        kind: "save-failed",
      });
      await bobRepos.messages.remove("msg-1:reply");

      const retry = send("msg-1", "Finish the blog post", [extracted(blog), NO_PHRASING]);
      const captured = await retry.result;
      expect(captured.kind === "captured" && captured.reply).toContain("When is");
      expect(await repos.openQuestions.list()).toHaveLength(1);
    });

    it("keeps an unanswered question open and does not ask it again with every message", async () => {
      await send("msg-1", "Finish the blog post", [extracted(blog), NO_PHRASING]).result;
      const later = send("msg-2", "Call the dentist tomorrow", [
        extracted({ kind: "task", title: "Call the dentist", category: "Health" }),
        phrased("Saved. When should you call?", "When should you call the dentist?"),
      ]);
      await later.result;

      expect(later.requests[0].prompt).toContain("Finish the CS6983 blog post");
      expect(later.requests[1].prompt).not.toContain("Finish the CS6983 blog post");
      const questions = await repos.openQuestions.list();
      expect(questions.map((q) => [q.taskId, q.status]).sort()).toEqual([
        [BLOG_ID, "open"],
        ["msg-2:task:0", "open"],
      ]);
    });

    it("suggests a target date when there is no deadline, and saves it as agreed once the user says yes", async () => {
      await send("msg-1", "Finish the blog post", [extracted(blog), NO_PHRASING]).result;
      const noDeadline = send("msg-2", "There is no fixed date", [
        withAnswers([
          { questionIndex: 0, reply: "no-deadline", suggestedTarget: { localDate: "2026-12-04" }, statedByUser: false },
        ]),
        phrased("How about Friday, Dec 4?", "How about Friday, Dec 4?"),
      ]);
      await noDeadline.result;
      expect(noDeadline.requests[1].prompt).toContain("Dec 4");
      expect((await repos.tasks.get(BLOG_ID))?.deadline).toBeUndefined();

      await send("msg-3", "Yes", [
        withAnswers([{ questionIndex: 0, reply: "agrees", statedByUser: false }]),
        NO_PHRASING,
      ]).result;
      expect((await repos.tasks.get(BLOG_ID))?.deadline).toEqual({ at: "2026-12-05T07:59:00Z", source: "agreed" });
      expect((await repos.openQuestions.get(`${BLOG_ID}:deadline`))?.status).toBe("answered");
    });
  });

  describe("Q5: a button answers an open question in one step, and a closed question ignores it", () => {
    async function withSuggestedTarget() {
      await send("msg-1", "Finish the blog post", [extracted(blog), NO_PHRASING]).result;
      await send("msg-2", "There is no fixed date", [
        withAnswers([
          { questionIndex: 0, reply: "no-deadline", suggestedTarget: { localDate: "2026-12-04" }, statedByUser: false },
        ]),
        NO_PHRASING,
      ]).result;
    }

    it("shows a follow-up under the reply that asked it last", async () => {
      await withSuggestedTarget();
      expect((await repos.openQuestions.get(BLOG_QUESTION))?.askedIn).toBe("msg-2:reply");
    });

    it("saves the suggested target as agreed when Accept is pressed, without asking the model to read it", async () => {
      await withSuggestedTarget();
      const accept = send("msg-3", "Accept Fri, Dec 4", [NO_PHRASING], { questionId: BLOG_QUESTION, reply: "agrees" });
      expect((await accept.result).kind).toBe("captured");

      expect(accept.requests.map((request) => request.system)).toEqual([replySystemPrompt()]);
      expect((await repos.tasks.get(BLOG_ID))?.deadline).toEqual({ at: "2026-12-05T07:59:00Z", source: "agreed" });
      expect((await repos.openQuestions.get(BLOG_QUESTION))?.status).toBe("answered");
      const texts = (await repos.messages.listByChatDate("2026-11-24")).map((message) => message.text);
      expect(texts).toContain("Accept Fri, Dec 4");
    });

    it("clears the suggestion when Another time is pressed and asks for the user's own date", async () => {
      await withSuggestedTarget();
      const another = send("msg-3", "Another time", [NO_PHRASING], { questionId: BLOG_QUESTION, reply: "declines" });
      const result = await another.result;

      expect(result.kind === "captured" && result.reply).toContain('When is "Finish the CS6983 blog post" due?');
      const question = await repos.openQuestions.get(BLOG_QUESTION);
      expect(question).toMatchObject({ status: "open", askedIn: "msg-3:reply" });
      expect(question?.proposedDeadline).toBeUndefined();
      expect((await repos.tasks.get(BLOG_ID))?.deadline).toBeUndefined();
    });

    it("changes nothing when a button is pressed on a question that is no longer open", async () => {
      await withSuggestedTarget();
      await send("msg-3", "Accept", [NO_PHRASING], { questionId: BLOG_QUESTION, reply: "agrees" }).result;
      const late = send("msg-4", "Accept", [], { questionId: BLOG_QUESTION, reply: "agrees" });

      expect(await late.result).toEqual({ kind: "question-closed" });
      expect(late.requests).toHaveLength(0);
      expect((await repos.messages.listByChatDate("2026-11-24")).map((message) => message.id)).not.toContain("msg-4");
    });
  });
});

async function setAvailability(availability: Record<string, { start: string; end: string }[]>) {
  const user = await repos.user.get();
  if (user === undefined) throw new Error("test user missing");
  await repos.user.save({ ...user, availability });
}

describe("captureMessage: from a deadline to a time block (#13)", () => {
  const LAB_ID = "msg-1:task:0";
  const WEEKDAYS_9_TO_5 = {
    1: [{ start: "09:00", end: "17:00" }],
    2: [{ start: "09:00", end: "17:00" }],
    3: [{ start: "09:00", end: "17:00" }],
    4: [{ start: "09:00", end: "17:00" }],
    5: [{ start: "09:00", end: "17:00" }],
  };
  const labWithEstimate: ExtractedItem = { ...lab, estimate: { minutes: 120, statedByUser: true } };

  const isReplyCall = (request: { system: string }) => request.system === replySystemPrompt();

  it("T1: asks how long a task with a deadline takes, and saves the question before the reply", async () => {
    const { run } = capture("Lab 5 for CS6983 is due Thursday at 11:59 pm.", extracted(lab), NO_PHRASING);
    const result = await run();

    const questions = await repos.openQuestions.list();
    expect(questions).toContainEqual(
      expect.objectContaining({ id: `${LAB_ID}:effort`, topic: "effort", status: "open", askedIn: "msg-1:reply" }),
    );
    expect(result.kind === "captured" && result.reply).toContain('How long will "Lab 5 for CS6983" take?');
  });

  it("T1: saves a stated duration, and the assistant's estimate only after the user agrees", async () => {
    await send("msg-1", "Lab 5 for CS6983 is due Thursday at 11:59 pm.", [extracted(lab), NO_PHRASING]).result;
    await send("msg-2", "No idea how long", [
      {
        kind: "ok",
        value: {
          items: [],
          answers: [{ questionIndex: 0, reply: "not-sure", suggestedMinutes: 90, statedByUser: false }],
        },
      },
      NO_PHRASING,
    ]).result;
    expect((await repos.tasks.get(LAB_ID))?.estimatedMinutes).toBeUndefined();
    expect((await repos.openQuestions.get(`${LAB_ID}:effort`))?.proposedMinutes).toBe(90);

    const { result, requests } = send("msg-3", "Accept", [NO_PHRASING], {
      questionId: `${LAB_ID}:effort`,
      reply: "agrees",
    });
    await result;
    expect(await repos.tasks.get(LAB_ID)).toMatchObject({ estimatedMinutes: 90, estimateSource: "assistant" });
    expect(requests.every(isReplyCall)).toBe(true);
  });

  it("T1: a reply that only answers or asks again does not say it found nothing", async () => {
    await send("msg-1", "Lab 5 for CS6983 is due Thursday at 11:59 pm.", [extracted(lab), NO_PHRASING]).result;
    const { result } = send("msg-2", "No idea how long", [
      {
        kind: "ok",
        value: {
          items: [],
          answers: [{ questionIndex: 0, reply: "not-sure", suggestedMinutes: 90, statedByUser: false }],
        },
      },
      NO_PHRASING,
    ]);
    const outcome = await result;
    expect(outcome.kind === "captured" && outcome.reply).not.toContain("I did not find a goal or task");
    expect(outcome.kind === "captured" && outcome.reply).toContain("about 1 hour 30 minutes");
  });

  it("T3: keeps the model's reply when it adds a question to a reply that asks none", async () => {
    await setAvailability(WEEKDAYS_9_TO_5);
    const { run } = capture(
      "Lab 5 is due Thursday at 11:59 pm and takes 2 hours.",
      extracted(labWithEstimate),
      phrased("Saved lab 5. How about Tuesday 10 to 12?", "Does Tuesday 10 to 12 work for you?"),
    );
    const result = await run();
    expect(result.kind === "captured" && result.reply).toBe("Saved lab 5. How about Tuesday 10 to 12?");
  });

  it("T2: asks once when the user usually works, with the likely answers the model offers", async () => {
    await setAvailability({});
    const { run } = capture("Lab 5 is due Thursday at 11:59 pm and takes 2 hours.", extracted(labWithEstimate), {
      kind: "ok",
      value: {
        reply: "Saved lab 5. When do you usually work?",
        questions: ["When do you usually work?"],
        answerOptions: ["Weekdays 9:00 to 17:00", "Evenings 19:00 to 22:00"],
      },
    });
    await run();

    expect(await repos.openQuestions.get(`${LAB_ID}:availability`)).toMatchObject({
      topic: "availability",
      status: "open",
      answerOptions: ["Weekdays 9:00 to 17:00", "Evenings 19:00 to 22:00"],
    });
  });

  it("T2, T3: saves the hours the user states and proposes a block that respects them", async () => {
    await setAvailability({});
    await send("msg-1", "Lab 5 is due Thursday at 11:59 pm and takes 2 hours.", [
      extracted(labWithEstimate),
      NO_PHRASING,
    ]).result;
    const windows = [{ days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" }];
    const { result } = send("msg-2", "Weekdays 9 to 5", [
      {
        kind: "ok",
        value: { items: [], answers: [{ questionIndex: 0, reply: "gave-hours", statedByUser: true, windows }] },
      },
      NO_PHRASING,
    ]);
    const outcome = await result;

    expect((await repos.user.get())?.availability).toEqual(WEEKDAYS_9_TO_5);
    // Tuesday 10:00 to 12:00 in Los Angeles.
    expect(await repos.timeBlocks.list()).toEqual([
      expect.objectContaining({
        id: `${LAB_ID}:block`,
        taskId: LAB_ID,
        start: "2026-11-24T18:00:00Z",
        end: "2026-11-24T20:00:00Z",
        status: "proposed",
      }),
    ]);
    expect(outcome.kind === "captured" && outcome.reply).toContain("Tue, Nov 24");
  });

  it("T4: accepts a proposed block in one step, without asking the model to read anything", async () => {
    await setAvailability(WEEKDAYS_9_TO_5);
    await send("msg-1", "Lab 5 is due Thursday at 11:59 pm and takes 2 hours.", [
      extracted(labWithEstimate),
      NO_PHRASING,
    ]).result;
    const block = await repos.timeBlocks.get(`${LAB_ID}:block`);
    const { result, requests } = send("msg-2", "Accept", [NO_PHRASING], undefined, {
      blockId: `${LAB_ID}:block`,
      start: block?.start ?? "",
      reply: "accept",
    });
    await result;

    expect(await repos.timeBlocks.get(`${LAB_ID}:block`)).toMatchObject({ status: "accepted", start: block?.start });
    expect(requests.every(isReplyCall)).toBe(true);
  });

  it("T4: Another time proposes the next free slot, and a retry of that press moves it only once", async () => {
    await setAvailability(WEEKDAYS_9_TO_5);
    await send("msg-1", "Lab 5 is due Thursday at 11:59 pm and takes 2 hours.", [
      extracted(labWithEstimate),
      NO_PHRASING,
    ]).result;
    const another = { blockId: `${LAB_ID}:block`, start: "2026-11-24T18:00:00Z", reply: "another-time" as const };
    await send("msg-2", "Another time", [NO_PHRASING], undefined, another).result;
    // The same press sent again, as a retry with a new message id.
    await send("msg-3", "Another time", [NO_PHRASING], undefined, another).result;

    // Tuesday 12:00 to 14:00 in Los Angeles.
    expect(await repos.timeBlocks.list()).toEqual([
      expect.objectContaining({
        id: `${LAB_ID}:block`,
        start: "2026-11-24T20:00:00Z",
        end: "2026-11-24T22:00:00Z",
        status: "proposed",
      }),
    ]);
  });

  it("T4: Accept on a slot a commitment took since the proposal books nothing and proposes the next free one", async () => {
    await setAvailability(WEEKDAYS_9_TO_5);
    await send("msg-1", "Lab 5 is due Thursday at 11:59 pm and takes 2 hours.", [
      extracted(labWithEstimate),
      NO_PHRASING,
    ]).result;
    // Tuesday 11:00 to 12:00 in Los Angeles, inside the proposed 10:00 to 12:00.
    await repos.fixedCommitments.save({
      id: "lecture",
      userId: ALICE,
      version: 0,
      start: "2026-11-24T19:00:00Z",
      end: "2026-11-24T20:00:00Z",
    });
    const accept = { blockId: `${LAB_ID}:block`, start: "2026-11-24T18:00:00Z", reply: "accept" as const };
    const outcome = await send("msg-2", "Accept", [NO_PHRASING], undefined, accept).result;

    // Tuesday 12:00 to 14:00, after the commitment.
    expect(await repos.timeBlocks.list()).toEqual([
      expect.objectContaining({ start: "2026-11-24T20:00:00Z", end: "2026-11-24T22:00:00Z", status: "proposed" }),
    ]);
    expect(outcome.kind === "captured" && outcome.reply).toContain('I could not book "Lab 5 for CS6983"');
  });

  it("T4: Accept on a slot that has already started books nothing and proposes one from now", async () => {
    await setAvailability(WEEKDAYS_9_TO_5);
    await send("msg-1", "Lab 5 is due Thursday at 11:59 pm and takes 2 hours.", [
      extracted(labWithEstimate),
      NO_PHRASING,
    ]).result;
    const fake = createFakeLanguageModel(NO_PHRASING);
    // Tuesday 10:30 in Los Angeles, half an hour into the proposed 10:00 to 12:00.
    const later = "2026-11-24T18:30:00Z";
    const outcome = await captureMessage({
      repos,
      model: fake.model,
      userId: ALICE,
      messageId: "msg-2",
      text: "Accept",
      now: later,
      timeZone: TZ,
      blockChoice: { blockId: `${LAB_ID}:block`, start: "2026-11-24T18:00:00Z", reply: "accept" },
    });

    expect(await repos.timeBlocks.list()).toEqual([
      expect.objectContaining({ start: later, end: "2026-11-24T20:30:00Z", status: "proposed" }),
    ]);
    expect(outcome.kind === "captured" && outcome.reply).toContain('I could not book "Lab 5 for CS6983"');
  });

  it("T5: a retry of the same message saves no second block or question", async () => {
    await setAvailability(WEEKDAYS_9_TO_5);
    const first = capture(
      "Lab 5 is due Thursday at 11:59 pm and takes 2 hours.",
      extracted(labWithEstimate),
      NO_PHRASING,
      extracted(labWithEstimate),
      NO_PHRASING,
    );
    await first.run();
    await first.run();
    expect(await repos.timeBlocks.list()).toHaveLength(1);
  });
});

describe("captureMessage: when the work does not fit before its deadline (#14)", () => {
  const LAB_ID = "msg-1:task:0";
  const labDueToday = (localTime: string): ExtractedItem => ({
    ...lab,
    deadline: { localDate: "2026-11-24", localTime, statedByUser: true },
    estimate: { minutes: 120, statedByUser: true },
  });
  const replyFacts = (requests: { system: string; prompt: string }[]) =>
    JSON.parse(requests.filter((request) => request.system === replySystemPrompt()).at(-1)?.prompt ?? "{}");

  async function expectDeadlineKept(at: string) {
    expect((await repos.tasks.get(LAB_ID))?.deadline).toEqual({ at, source: "external" });
    expect((await repos.openQuestions.list()).filter((question) => question.topic === "deadline")).toEqual([]);
  }

  it("E1, E3: explains the time needed and the time free before the deadline, and keeps the deadline", async () => {
    // Tuesday 9:00 to 10:20 only; it is 10:00, so 15 minutes are free before the lab is due tonight.
    await setAvailability({ 2: [{ start: "09:00", end: "10:20" }] });
    const { run, requests } = capture(
      "Lab 5 is due tonight and takes 2 hours.",
      extracted(labDueToday("23:59")),
      NO_PHRASING,
    );
    const result = await run();

    expect(result.kind === "captured" && result.reply).toContain(
      '"Lab 5 for CS6983" needs 2 hours, but the longest free time in your working hours before its deadline, Tue, Nov 24, 11:59 PM, is 15 minutes.',
    );
    expect(result.kind === "captured" && result.reply).toContain(
      "I did not change the deadline; you can add working hours or set a new date yourself.",
    );
    expect(replyFacts(requests).noFit).toEqual([
      {
        task: "Lab 5 for CS6983",
        due: "Tue, Nov 24, 11:59 PM",
        reason: "not enough free time before the deadline",
        needed: "2 hours",
        longestFree: "15 minutes",
        alternatives: ["add working hours", "set a new date yourself"],
      },
    ]);
    expect(await repos.timeBlocks.list()).toEqual([]);
    await expectDeadlineKept("2026-11-25T07:59:00Z");
  });

  it("E1: says when no time at all is free before the deadline", async () => {
    await setAvailability({ 3: [{ start: "09:00", end: "17:00" }] });
    const { run } = capture("Lab 5 is due tonight and takes 2 hours.", extracted(labDueToday("23:59")), NO_PHRASING);
    const result = await run();
    expect(result.kind === "captured" && result.reply).toContain(
      '"Lab 5 for CS6983" needs 2 hours, but there is no free time in your working hours before its deadline',
    );
  });

  it("E1, E3: says the deadline has passed, plans nothing and keeps the deadline", async () => {
    await setAvailability({ 2: [{ start: "09:00", end: "17:00" }] });
    const { run, requests } = capture(
      "Lab 5 was due at 8 am and takes 2 hours.",
      extracted(labDueToday("08:00")),
      NO_PHRASING,
    );
    const result = await run();

    expect(result.kind === "captured" && result.reply).toContain(
      'The deadline of "Lab 5 for CS6983", Tue, Nov 24, 8:00 AM, has passed, so I did not plan a block.',
    );
    expect(result.kind === "captured" && result.reply).toContain(
      "I did not change the deadline; you can set a new date yourself or cancel the task.",
    );
    expect(replyFacts(requests).noFit).toEqual([
      {
        task: "Lab 5 for CS6983",
        due: "Tue, Nov 24, 8:00 AM",
        reason: "deadline passed",
        alternatives: ["set a new date yourself", "cancel the task"],
      },
    ]);
    expect(await repos.timeBlocks.list()).toEqual([]);
    await expectDeadlineKept("2026-11-24T16:00:00Z");
  });

  it("E3: tells the model to offer only the listed alternatives and never to set a deadline", () => {
    expect(replySystemPrompt()).toContain("offer only its alternatives, as the user's choice");
    expect(replySystemPrompt()).toContain("never suggest or set a deadline");
  });

  describe("a shorter session when the whole task does not fit (E2, E5)", () => {
    // Tuesday 9 to 11 and Wednesday 9 to 10; it is Tuesday 10:00 and the lab is due Wednesday night, so two
    // separate hours are free and the 2-hour lab fits in neither.
    const labDueWednesday: ExtractedItem = {
      ...lab,
      deadline: { localDate: "2026-11-25", localTime: "23:59", statedByUser: true },
      estimate: { minutes: 120, statedByUser: true },
    };
    const twoHours = { 2: [{ start: "09:00", end: "11:00" }], 3: [{ start: "09:00", end: "10:00" }] };
    const firstMessage = () =>
      send("msg-1", "Lab 5 is due Wednesday night and takes 2 hours.", [extracted(labDueWednesday), NO_PHRASING])
        .result;

    it("proposes the longest free stretch as a shorter session and explains why", async () => {
      await setAvailability(twoHours);
      const result = await firstMessage();

      expect(await repos.timeBlocks.list()).toEqual([
        expect.objectContaining({
          id: `${LAB_ID}:block`,
          start: "2026-11-24T18:00:00Z",
          end: "2026-11-24T19:00:00Z",
          status: "proposed",
        }),
      ]);
      const reply = result.kind === "captured" ? result.reply : "";
      expect(reply).toContain(
        '"Lab 5 for CS6983" needs 2 hours, but the longest free time in your working hours before its deadline, Wed, Nov 25, 11:59 PM, is 1 hour.',
      );
      expect(reply).toContain(
        "I did not change the deadline; you can take the shorter session I suggest, add working hours or set a new date yourself.",
      );
      expect(reply).toContain('I suggest a shorter session on "Lab 5 for CS6983" Tue, Nov 24, 10:00 AM to 11:00 AM.');
      await expectDeadlineKept("2026-11-26T07:59:00Z");
    });

    it("Accept books the shorter session", async () => {
      await setAvailability(twoHours);
      await firstMessage();
      const accept = { blockId: `${LAB_ID}:block`, start: "2026-11-24T18:00:00Z", reply: "accept" as const };
      await send("msg-2", "Accept", [NO_PHRASING], undefined, accept).result;
      expect(await repos.timeBlocks.get(`${LAB_ID}:block`)).toMatchObject({ status: "accepted" });
    });

    it("Another time proposes the next longest stretch before the deadline", async () => {
      await setAvailability(twoHours);
      await firstMessage();
      const another = { blockId: `${LAB_ID}:block`, start: "2026-11-24T18:00:00Z", reply: "another-time" as const };
      await send("msg-2", "Another time", [NO_PHRASING], undefined, another).result;
      // Wednesday 9:00 to 10:00 in Los Angeles.
      expect(await repos.timeBlocks.list()).toEqual([
        expect.objectContaining({ start: "2026-11-25T17:00:00Z", end: "2026-11-25T18:00:00Z", status: "proposed" }),
      ]);
    });

    it("a retry of the same message saves no second shorter session", async () => {
      await setAvailability(twoHours);
      const first = capture(
        "Lab 5 is due Wednesday night and takes 2 hours.",
        extracted(labDueWednesday),
        NO_PHRASING,
        extracted(labDueWednesday),
        NO_PHRASING,
      );
      await first.run();
      await first.run();
      expect(await repos.timeBlocks.list()).toHaveLength(1);
    });
  });
});

describe("templateReply: a preferred time that cannot be met is said, not ignored (E4)", () => {
  const facts = (blocksProposed: ReplyFacts["blocksProposed"]): ReplyFacts => ({
    userMessage: "Interview practice before Friday",
    saved: { goals: [], tasks: [] },
    deadlinesSet: [],
    estimatesSet: [],
    blocksProposed,
    blocksBooked: [],
    blocksNotBooked: [],
    noFit: [],
    questions: [],
  });

  it("says no time in the preferred window fits before the deadline, before the suggestion", () => {
    const { reply } = templateReply(
      facts([
        { task: "Interview practice", when: "Thu, Dec 3, 10:00 AM to 11:00 AM", preferenceNotMet: "18:00 to 21:00" },
      ]),
    );
    expect(reply).toBe(
      'No time in your preferred hours, 18:00 to 21:00, fits "Interview practice" before its deadline. I suggest working on "Interview practice" Thu, Dec 3, 10:00 AM to 11:00 AM.',
    );
  });

  it("adds nothing when the preference was met or there is none", () => {
    const { reply } = templateReply(facts([{ task: "Interview practice", when: "Thu, Dec 3, 6:00 PM to 7:00 PM" }]));
    expect(reply).toBe('I suggest working on "Interview practice" Thu, Dec 3, 6:00 PM to 7:00 PM.');
  });

  it("tells the model to say an unmet preference before the suggestion", () => {
    expect(replySystemPrompt()).toContain("Only for a blocksProposed entry that has preferenceNotMet");
  });
});

describe("captureMessage: learning preferences in chat (#20)", () => {
  const afternoon = {
    description: "Focused work in the afternoon",
    scope: "focused work",
    preferredWindow: { start: "13:00", end: "17:00" },
  };
  const evening = {
    description: "Interview practice in the evening",
    scope: "interview practice",
    preferredWindow: { start: "18:00", end: "21:00" },
  };
  // Tuesday, Nov 24 ends at Wednesday 00:00 in Los Angeles, 08:00 UTC.
  const END_OF_TODAY = "2026-11-25T08:00:00Z";
  const replyFacts = (requests: { system: string; prompt: string }[]) =>
    JSON.parse(requests.filter((request) => request.system === replySystemPrompt()).at(-1)?.prompt ?? "{}");
  const learned = (value: Record<string, unknown>): GenerateJsonResult => ({
    kind: "ok",
    value: { items: [], ...value },
  });

  it("L2: a condition gets one question with a proposal, and no preference, context, task or block changes", async () => {
    const { run, requests } = capture(
      "I slept badly today.",
      learned({ conditions: [{ description: "slept badly", proposal: afternoon }] }),
      NO_PHRASING,
    );
    const result = await run();

    expect(await repos.openQuestions.list()).toEqual([
      expect.objectContaining({
        id: "msg-1:condition:0",
        topic: "condition",
        status: "open",
        condition: "slept badly",
        conditionEndsAt: END_OF_TODAY,
        proposedPreference: afternoon,
        askedIn: "msg-1:reply",
      }),
    ]);
    expect(await repos.preferences.list()).toEqual([]);
    expect(await repos.temporaryContexts.list()).toEqual([]);
    expect(await repos.tasks.list()).toEqual([]);
    expect(await repos.timeBlocks.list()).toEqual([]);
    expect(replyFacts(requests).questions).toEqual([
      { topic: "condition", condition: "slept badly", proposal: "Focused work in the afternoon, 13:00 to 17:00" },
    ]);
    expect(result.kind === "captured" && result.reply).toBe(
      'Is "slept badly" only for today? If it happens often, I can plan this from now on: Focused work in the afternoon, 13:00 to 17:00.',
    );
  });

  it("L2: a preference the user states is saved at once as confirmed and said in the reply", async () => {
    const { run, requests } = capture(
      "I do interview practice best in the evening, 18:00 to 21:00.",
      learned({ preferences: [evening] }),
      NO_PHRASING,
    );
    const result = await run();

    expect(await repos.preferences.list()).toEqual([
      { id: "msg-1:preference:0", userId: ALICE, version: 1, ...evening, status: "confirmed", source: "user-stated" },
    ]);
    expect(replyFacts(requests).preferencesSaved).toEqual(["Interview practice in the evening, 18:00 to 21:00"]);
    expect(result.kind === "captured" && result.reply).toBe(
      "I will remember: Interview practice in the evening, 18:00 to 21:00.",
    );
  });

  it("L2: a stated preference that equals an open one is not saved twice", async () => {
    await send("msg-1", "I do interview practice best in the evening.", [
      learned({ preferences: [evening] }),
      NO_PHRASING,
    ]).result;
    await send("msg-2", "Remember, evenings for interview practice.", [
      learned({
        preferences: [{ ...evening, description: "interview practice in the evening ", scope: "Interview Practice" }],
      }),
      NO_PHRASING,
    ]).result;

    expect((await repos.preferences.list()).map((p) => p.id)).toEqual(["msg-1:preference:0"]);
  });

  it("L2: a stated preference with a new window corrects the saved one, and the reply names only the new one", async () => {
    await send("msg-1", "I do interview practice best in the evening.", [
      learned({ preferences: [evening] }),
      NO_PHRASING,
    ]).result;
    const later = { ...evening, preferredWindow: { start: "19:00", end: "22:00" } };
    const second = send("msg-2", "Actually, interview practice works best from 19:00 to 22:00.", [
      learned({ preferences: [later] }),
      NO_PHRASING,
    ]);
    await second.result;

    expect((await repos.preferences.list()).map((p) => [p.id, p.status, p.preferredWindow?.start])).toEqual([
      ["msg-1:preference:0", "corrected", "18:00"],
      ["msg-2:preference:0", "confirmed", "19:00"],
    ]);
    expect(replyFacts(second.requests).preferencesSaved).toEqual(["Interview practice in the evening, 19:00 to 22:00"]);
  });

  it("L2: a stated preference with an impossible time is not saved, and the rest of the message is", async () => {
    const { run } = capture(
      "Interview practice until midnight, and write the blog post.",
      learned({ items: [blog], preferences: [{ ...evening, preferredWindow: { start: "18:00", end: "24:00" } }] }),
      NO_PHRASING,
    );
    const result = await run();

    expect(result.kind).toBe("captured");
    expect(await repos.preferences.list()).toEqual([]);
    expect((await repos.tasks.list()).map((t) => t.title)).toEqual(["Finish the CS6983 blog post"]);
  });

  it("L2: a preference longer than the preferences page allows is refused as invalid model output", async () => {
    const { run } = capture(
      "Remember this.",
      learned({ preferences: [{ ...evening, description: "x".repeat(201) }] }),
      NO_PHRASING,
    );
    expect(await run()).toEqual({ kind: "model-invalid-output" });
    expect(await repos.preferences.list()).toEqual([]);
  });

  it("L2: condition questions count toward the two questions per reply", async () => {
    const { run } = capture(
      "Write the blog post. I slept badly and this week is busy.",
      learned({
        items: [blog],
        conditions: [
          { description: "slept badly", proposal: afternoon },
          { description: "busy week", proposal: evening },
        ],
      }),
      NO_PHRASING,
    );
    await run();

    expect((await repos.openQuestions.list()).map((q) => q.id).sort()).toEqual(["msg-1:condition:0", BLOG_QUESTION]);
  });

  it("L2: gives the model the condition question to ask the user, so it does not repeat the instruction (#106)", () => {
    expect(replySystemPrompt()).toContain("Is CONDITION just for today, or does it keep happening?");
    expect(replySystemPrompt()).toContain("If it keeps happening, I can plan this way from now on: PROPOSAL.");
    expect(replySystemPrompt()).not.toContain("plan by its proposal");
  });
});

describe("captureMessage: answering a condition question (#20)", () => {
  const afternoon = {
    description: "Focused work in the afternoon",
    scope: "focused work",
    preferredWindow: { start: "13:00", end: "17:00" },
  };
  const QUESTION = "msg-1:condition:0";
  const END_OF_TODAY = "2026-11-25T08:00:00Z";
  const replyFacts = (requests: { system: string; prompt: string }[]) =>
    JSON.parse(requests.filter((request) => request.system === replySystemPrompt()).at(-1)?.prompt ?? "{}");

  beforeEach(async () => {
    await send("msg-1", "I slept badly today.", [
      { kind: "ok", value: { items: [], conditions: [{ description: "slept badly", proposal: afternoon }] } },
      NO_PHRASING,
    ]).result;
  });

  const answered = async () => (await repos.openQuestions.get(QUESTION))?.status;
  const answer = (value: Record<string, unknown>): GenerateJsonResult => ({
    kind: "ok",
    value: { items: [], answers: [{ questionIndex: 0, statedByUser: true, ...value }] },
  });

  it("L3: Just today saves a context to the end of the day, no preference, and asks the model to read nothing", async () => {
    const { result, requests } = send("msg-2", "Just today", [NO_PHRASING], {
      questionId: QUESTION,
      reply: "temporary",
    });
    const outcome = await result;

    expect(await repos.temporaryContexts.list()).toEqual([
      {
        id: `${QUESTION}:context`,
        userId: ALICE,
        version: 1,
        description: "slept badly",
        startsAt: NOW,
        endsAt: END_OF_TODAY,
      },
    ]);
    expect(await repos.preferences.list()).toEqual([]);
    expect(await answered()).toBe("answered");
    expect(requests.filter((request) => request.system !== replySystemPrompt())).toEqual([]);
    expect(replyFacts(requests).contextsSaved).toEqual([{ condition: "slept badly", through: "Tue, Nov 24" }]);
    expect(outcome.kind === "captured" && outcome.reply).toBe(
      'Noted "slept badly" through Tue, Nov 24; your plans from now on stay as they are.',
    );
  });

  it("L3: From now on confirms the proposal through the preference rules and says it is remembered", async () => {
    const { result } = send("msg-2", "From now on", [NO_PHRASING], { questionId: QUESTION, reply: "recurring" });
    const outcome = await result;

    expect(await repos.preferences.list()).toEqual([
      {
        id: `${QUESTION}:preference`,
        userId: ALICE,
        version: 1,
        ...afternoon,
        status: "confirmed",
        source: "confirmed-inference",
      },
    ]);
    expect(await repos.temporaryContexts.list()).toEqual([]);
    expect(await answered()).toBe("answered");
    expect(outcome.kind === "captured" && outcome.reply).toBe(
      "I will remember: Focused work in the afternoon, 13:00 to 17:00.",
    );
  });

  it("L3: a typed answer is read by the model, which sees the condition and its proposal", async () => {
    const { result, requests } = send("msg-2", "It keeps happening lately", [
      answer({ reply: "recurring" }),
      NO_PHRASING,
    ]);
    await result;

    expect(requests[0]?.prompt).toContain(
      '0. Is "slept badly" only for today, or does it keep happening? If it keeps happening: Focused work in the afternoon, 13:00 to 17:00.',
    );
    expect((await repos.preferences.list()).map((p) => [p.id, p.status])).toEqual([
      [`${QUESTION}:preference`, "confirmed"],
    ]);
    expect(await answered()).toBe("answered");
  });

  it("L3: a typed temporary answer keeps the period the user named", async () => {
    await send("msg-2", "Just until Thursday", [
      answer({ reply: "temporary", endsOn: { localDate: "2026-11-26" } }),
      NO_PHRASING,
    ]).result;

    // Thursday, Nov 26 ends at Friday 00:00 in Los Angeles.
    expect((await repos.temporaryContexts.list()).map((c) => c.endsAt)).toEqual(["2026-11-27T08:00:00Z"]);
  });

  it("L3: never brings back a preference the user removed, and says so", async () => {
    await repos.preferences.save({
      id: "pref-old",
      userId: ALICE,
      version: 0,
      ...afternoon,
      status: "removed",
      source: "user-stated",
    });
    const { result, requests } = send("msg-2", "From now on", [NO_PHRASING], {
      questionId: QUESTION,
      reply: "recurring",
    });
    const outcome = await result;

    expect((await repos.preferences.list()).map((p) => [p.id, p.status])).toEqual([["pref-old", "removed"]]);
    expect(await answered()).toBe("answered");
    expect(replyFacts(requests).preferencesNotSaved).toEqual(["Focused work in the afternoon, 13:00 to 17:00"]);
    expect(outcome.kind === "captured" && outcome.reply).toBe(
      'I did not save "Focused work in the afternoon, 13:00 to 17:00", because you removed or corrected it before.',
    );
  });
});

describe("captureMessage: confirmed preferences guide later plans (#21)", () => {
  const INTERVIEW_ID = "msg-1:task:0";
  const evening = {
    description: "Interview practice in the evening",
    scope: "interview practice",
    preferredWindow: { start: "18:00", end: "21:00" },
  };
  const interview: ExtractedItem = {
    kind: "task",
    title: "Practice a mock interview",
    category: "Career",
    deadline: { localDate: "2026-11-27", localTime: "23:59", statedByUser: true },
    estimate: { minutes: 60, statedByUser: true },
  };
  const WEEKDAYS_9_TO_22 = Object.fromEntries([1, 2, 3, 4, 5].map((day) => [day, [{ start: "09:00", end: "22:00" }]]));

  async function savePreference(id: string, fields: object, status: Preference["status"] = "confirmed") {
    await repos.preferences.save({
      id,
      userId: ALICE,
      version: 0,
      ...evening,
      ...fields,
      status,
      source: "user-stated",
    });
  }

  beforeEach(async () => {
    await setAvailability(WEEKDAYS_9_TO_22);
  });

  it("U1: lists confirmed preferences for the model and places a linked task in the evening", async () => {
    await savePreference("pref-evening", {});
    const { run, requests } = capture(
      "Practice a mock interview, 1 hour, due Friday.",
      extracted({ ...interview, preferenceIndex: 0 }),
      NO_PHRASING,
    );
    await run();

    expect(requests[0]?.prompt).toContain(
      "Confirmed preferences:\n0. Interview practice in the evening (applies to: interview practice), 18:00 to 21:00",
    );
    expect(await repos.tasks.get(INTERVIEW_ID)).toMatchObject({ preferenceScope: "interview practice" });
    // Tuesday 18:00 to 19:00 in Los Angeles, although 10:00 is free now.
    expect(await repos.timeBlocks.list()).toEqual([
      expect.objectContaining({ start: "2026-11-25T02:00:00Z", end: "2026-11-25T03:00:00Z", status: "proposed" }),
    ]);
  });

  const replyFacts = (requests: { system: string; prompt: string }[]) =>
    JSON.parse(requests.filter((request) => request.system === replySystemPrompt()).at(-1)?.prompt ?? "{}");
  // Each evening from Tuesday to Friday, 18:00 to 21:00 in Los Angeles, is taken.
  async function fillEvenings() {
    for (const day of ["25", "26", "27", "28"]) {
      await repos.fixedCommitments.save({
        id: `evening-${day}`,
        userId: ALICE,
        version: 0,
        start: `2026-11-${day}T02:00:00Z`,
        end: `2026-11-${day}T05:00:00Z`,
      });
    }
  }

  it("U2: when no evening slot fits before the deadline, the proposal says so and the deadline stays", async () => {
    await savePreference("pref-evening", {});
    await fillEvenings();
    const { run, requests } = capture(
      "Practice a mock interview, 1 hour, due Friday.",
      extracted({ ...interview, preferenceIndex: 0 }),
      NO_PHRASING,
    );
    const result = await run();

    // Tuesday 10:00 to 11:00, the earliest free slot outside the evenings.
    expect(await repos.timeBlocks.list()).toEqual([
      expect.objectContaining({ start: "2026-11-24T18:00:00Z", end: "2026-11-24T19:00:00Z", status: "proposed" }),
    ]);
    expect(replyFacts(requests).blocksProposed).toEqual([
      {
        task: "Practice a mock interview",
        when: "Tue, Nov 24, 10:00 AM to 11:00 AM",
        preferenceNotMet: "18:00 to 21:00",
      },
    ]);
    expect(result.kind === "captured" && result.reply).toContain(
      'No time in your preferred hours, 18:00 to 21:00, fits "Practice a mock interview" before its deadline. I suggest working on "Practice a mock interview" Tue, Nov 24, 10:00 AM to 11:00 AM.',
    );
    expect((await repos.tasks.get(INTERVIEW_ID))?.deadline).toEqual({ at: "2026-11-28T07:59:00Z", source: "external" });
  });

  it("U3: a removed preference is not used or shown, even when an older message mentions it", async () => {
    await savePreference("pref-evening", {}, "removed");
    await repos.messages.save({
      id: "old-1",
      userId: ALICE,
      version: 0,
      chatDate: "2026-11-23",
      role: "user",
      text: "I do interview practice best in the evening.",
      createdAt: "2026-11-23T18:00:00Z",
    });
    const { run, requests } = capture(
      "Practice a mock interview, 1 hour, due Friday.",
      extracted({ ...interview, preferenceIndex: 0 }),
      NO_PHRASING,
    );
    await run();

    expect(requests[0]?.prompt).not.toContain("Confirmed preferences");
    expect(await repos.tasks.get(INTERVIEW_ID)).not.toHaveProperty("preferenceScope");
    expect(await repos.timeBlocks.list()).toEqual([
      expect.objectContaining({ start: "2026-11-24T18:00:00Z", end: "2026-11-24T19:00:00Z" }),
    ]);
  });

  it("U3: a corrected preference gives way to its replacement", async () => {
    await repos.preferences.save({
      id: "pref-evening",
      userId: ALICE,
      version: 0,
      ...evening,
      status: "corrected",
      source: "user-stated",
      supersededBy: "pref-afternoon",
    });
    await savePreference("pref-afternoon", {
      description: "Interview practice in the afternoon",
      preferredWindow: { start: "13:00", end: "17:00" },
    });
    await capture(
      "Practice a mock interview, 1 hour, due Friday.",
      extracted({ ...interview, preferenceIndex: 0 }),
      NO_PHRASING,
    ).run();

    // Tuesday 13:00 to 14:00 in Los Angeles, not the corrected evening.
    expect(await repos.timeBlocks.list()).toEqual([
      expect.objectContaining({ start: "2026-11-24T21:00:00Z", end: "2026-11-24T22:00:00Z" }),
    ]);
  });

  it("U3: Another time keeps looking inside the preferred window", async () => {
    await savePreference("pref-evening", {});
    await send("msg-1", "Practice a mock interview, 1 hour, due Friday.", [
      extracted({ ...interview, preferenceIndex: 0 }),
      NO_PHRASING,
    ]).result;
    await send("msg-2", "Another time", [NO_PHRASING], undefined, {
      blockId: `${INTERVIEW_ID}:block`,
      start: "2026-11-25T02:00:00Z",
      reply: "another-time",
    }).result;

    // Tuesday 19:00 to 20:00, right after the slot the user turned down, still in the evening.
    expect(await repos.timeBlocks.list()).toEqual([
      expect.objectContaining({ start: "2026-11-25T03:00:00Z", end: "2026-11-25T04:00:00Z", status: "proposed" }),
    ]);
  });

  it("U4: a fixed commitment in the evening is never overridden by the preference", async () => {
    await savePreference("pref-evening", {});
    await repos.fixedCommitments.save({
      id: "class",
      userId: ALICE,
      version: 0,
      start: "2026-11-25T02:00:00Z",
      end: "2026-11-25T03:00:00Z",
    });
    await capture(
      "Practice a mock interview, 1 hour, due Friday.",
      extracted({ ...interview, preferenceIndex: 0 }),
      NO_PHRASING,
    ).run();

    // Tuesday 19:00 to 20:00: still in the evening, after the 18:00 to 19:00 commitment.
    expect(await repos.timeBlocks.list()).toEqual([
      expect.objectContaining({ start: "2026-11-25T03:00:00Z", end: "2026-11-25T04:00:00Z" }),
    ]);
  });

  it("U4: a deadline before the evening is never overridden by the preference", async () => {
    await savePreference("pref-evening", {});
    const { run, requests } = capture(
      "Practice a mock interview, 1 hour, due today at 5 pm.",
      extracted({
        ...interview,
        deadline: { localDate: "2026-11-24", localTime: "17:00", statedByUser: true },
        preferenceIndex: 0,
      }),
      NO_PHRASING,
    );
    await run();

    expect(await repos.timeBlocks.list()).toEqual([
      expect.objectContaining({ start: "2026-11-24T18:00:00Z", end: "2026-11-24T19:00:00Z" }),
    ]);
    expect(replyFacts(requests).blocksProposed[0]).toMatchObject({ preferenceNotMet: "18:00 to 21:00" });
    expect((await repos.tasks.get(INTERVIEW_ID))?.deadline).toEqual({ at: "2026-11-25T01:00:00Z", source: "external" });
  });

  it("U1: a confirmed 'all' preference applies to a task the model linked to none", async () => {
    await savePreference("pref-all", {
      description: "Afternoons for everything",
      scope: "all",
      preferredWindow: { start: "13:00", end: "17:00" },
    });
    await capture("Practice a mock interview, 1 hour, due Friday.", extracted(interview), NO_PHRASING).run();

    // Tuesday 13:00 to 14:00 in Los Angeles.
    expect(await repos.timeBlocks.list()).toEqual([
      expect.objectContaining({ start: "2026-11-24T21:00:00Z", end: "2026-11-24T22:00:00Z" }),
    ]);
  });
});

describe("captureMessage: editing the plan through conversation (#17)", () => {
  const labTask: Task = {
    id: "lab",
    userId: ALICE,
    version: 0,
    title: "Lab 5 for CS6983",
    category: "School",
    deadline: { at: "2026-11-27T07:59:00Z", source: "external" },
    priority: "medium",
    status: "not-started",
    remindersEnabled: true,
    acceptance: "accepted",
  };
  // Wednesday, November 25: 9:00 to 11:00 AM and 1:00 to 3:00 PM in Los Angeles.
  const morning: TimeBlock = {
    id: "lab:block-1",
    userId: ALICE,
    version: 0,
    taskId: "lab",
    start: "2026-11-25T17:00:00Z",
    end: "2026-11-25T19:00:00Z",
    status: "accepted",
  };
  const afternoon: TimeBlock = {
    ...morning,
    id: "lab:block-2",
    start: "2026-11-25T21:00:00Z",
    end: "2026-11-25T23:00:00Z",
  };
  // Wednesday 6:00 to 8:00 PM in Los Angeles.
  const EVENING = { start: "2026-11-26T02:00:00Z", end: "2026-11-26T04:00:00Z" };

  const local = (localDate: string, localTime: string) => ({ localDate, localTime });
  const moveMorningToEvening = (statedByUser = true) => ({
    action: "move-block",
    blockIndex: 0,
    start: local("2026-11-25", "18:00"),
    end: local("2026-11-25", "20:00"),
    statedByUser,
  });
  const removeAfternoon = { action: "remove-block", blockIndex: 1, statedByUser: true };
  const changes = (...planChanges: object[]): GenerateJsonResult => ({ kind: "ok", value: { items: [], planChanges } });

  type ChangeChoice = NonNullable<CaptureMessageInput["changeChoice"]>;
  function sendChange(messageId: string, text: string, results: GenerateJsonResult[], changeChoice?: ChangeChoice) {
    const fake = createFakeLanguageModel(...results);
    const result = captureMessage({
      repos,
      model: fake.model,
      userId: ALICE,
      messageId,
      text,
      now: NOW,
      timeZone: TZ,
      ...(changeChoice === undefined ? {} : { changeChoice }),
    });
    return { result, requests: fake.requests };
  }

  const replyOf = (result: Awaited<ReturnType<typeof captureMessage>>) =>
    result.kind === "captured" ? result.reply : "";
  // A function, since repos is set in beforeAll.
  const editContext = () => ({ repos, userId: ALICE, now: NOW, newId: () => "undo-check" });

  beforeEach(async () => {
    await repos.tasks.save(labTask);
    await repos.timeBlocks.save(morning);
    await repos.timeBlocks.save(afternoon);
  });

  it("lists the user's upcoming blocks and open tasks for the model, by number", async () => {
    const { result, requests } = sendChange("msg-1", "Move the morning lab session to 6 pm.", [changes(), NO_PHRASING]);
    await result;
    expect(requests[0]?.prompt).toContain('0. "Lab 5 for CS6983", 2026-11-25 (Wed) 09:00 to 11:00');
    expect(requests[0]?.prompt).toContain('1. "Lab 5 for CS6983", 2026-11-25 (Wed) 13:00 to 15:00');
    expect(requests[0]?.prompt).toContain('0. "Lab 5 for CS6983", due 2026-11-26 23:59');
  });

  it("C1: applies one stated change at once, says what changed, and can be undone", async () => {
    const { result } = sendChange("msg-1", "Move the morning lab session to 6 pm.", [
      changes(moveMorningToEvening()),
      NO_PHRASING,
    ]);
    const reply = replyOf(await result);

    expect(await repos.timeBlocks.get(morning.id)).toMatchObject(EVENING);
    expect(await repos.planEdits.get("msg-1:edit")).toMatchObject({ status: "applied" });
    expect(reply).toContain('Moved "Lab 5 for CS6983" from Wed, Nov 25, 9:00');
    expect(reply).toContain("6:00");
    expect(reply).not.toContain("I did not find a goal or task");

    expect(await undoLastEdit(editContext())).toMatchObject({ status: "saved" });
    expect(await repos.timeBlocks.get(morning.id)).toMatchObject({ start: morning.start, end: morning.end });
  });

  it("C1: applies one stated task edit at once", async () => {
    const { result } = sendChange("msg-1", "Lab 5 is now due Friday night.", [
      changes({ action: "edit-task", taskIndex: 0, deadline: local("2026-11-27", "23:59"), statedByUser: true }),
      NO_PHRASING,
    ]);
    const reply = replyOf(await result);
    expect(await repos.tasks.get(labTask.id)).toMatchObject({ deadline: { at: "2026-11-28T07:59:00Z" } });
    expect(reply).toContain('"Lab 5 for CS6983"');
    expect(await repos.planEdits.get("msg-1:edit")).toMatchObject({ status: "applied" });
  });

  it("C2: lists changes to several blocks and saves them only after the user confirms", async () => {
    const proposed = sendChange("msg-1", "Move the morning session to 6 pm and drop the afternoon one.", [
      changes(moveMorningToEvening(), removeAfternoon),
      NO_PHRASING,
    ]);
    const listed = replyOf(await proposed.result);
    expect(listed).toContain("once you confirm");
    // Not made yet, so not worded as done (preview check of #93).
    expect(listed).toContain('Move "Lab 5 for CS6983" from Wed, Nov 25, 9:00');
    expect(listed).not.toContain("Moved");
    expect(await repos.timeBlocks.get(morning.id)).toMatchObject({ start: morning.start });
    expect(await repos.timeBlocks.get(afternoon.id)).toBeDefined();
    expect(await repos.planEdits.get("msg-1:proposal")).toMatchObject({ status: "proposed" });

    const confirmed = sendChange("msg-2", "Apply changes", [NO_PHRASING], {
      proposalId: "msg-1:proposal",
      reply: "confirm",
    });
    expect(replyOf(await confirmed.result)).toContain('Moved "Lab 5 for CS6983"');
    expect(confirmed.requests).toHaveLength(1);
    expect(await repos.timeBlocks.get(morning.id)).toMatchObject(EVENING);
    expect(await repos.timeBlocks.get(afternoon.id)).toBeUndefined();
    expect(await repos.planEdits.get("msg-2:edit")).toMatchObject({ status: "applied" });
    expect(await repos.planEdits.get("msg-1:proposal")).toBeUndefined();

    const again = sendChange("msg-3", "Apply changes", [NO_PHRASING], {
      proposalId: "msg-1:proposal",
      reply: "confirm",
    });
    expect(await again.result).toEqual({ kind: "question-closed" });
  });

  it("C2: a change whose new time the assistant chose waits for confirmation", async () => {
    const { result } = sendChange("msg-1", "Move the morning session to sometime this evening.", [
      changes(moveMorningToEvening(false)),
      NO_PHRASING,
    ]);
    await result;
    expect(await repos.timeBlocks.get(morning.id)).toMatchObject({ start: morning.start });
    expect(await repos.planEdits.get("msg-1:proposal")).toMatchObject({ status: "proposed" });
  });

  it("C2: Keep as is drops the list and changes nothing", async () => {
    await sendChange("msg-1", "Move both sessions.", [changes(moveMorningToEvening(), removeAfternoon), NO_PHRASING])
      .result;
    const declined = sendChange("msg-2", "Keep as is", [NO_PHRASING], {
      proposalId: "msg-1:proposal",
      reply: "decline",
    });
    expect(replyOf(await declined.result)).toContain("kept your plan as it is");
    expect(await repos.planEdits.list()).toEqual([]);
    expect(await repos.timeBlocks.get(morning.id)).toMatchObject({ start: morning.start });
    expect(await repos.timeBlocks.get(afternoon.id)).toBeDefined();
  });

  // Preview review of #93: after Keep as is, the same request must be able to make a new list.
  it("C2: after Keep as is, asking again lists the changes again", async () => {
    const both = "Move both of my blocks to the evening.";
    const moveAfternoon = {
      action: "move-block",
      blockIndex: 1,
      start: local("2026-11-25", "20:00"),
      end: local("2026-11-25", "22:00"),
      statedByUser: false,
    };
    const moves = () => changes(moveMorningToEvening(false), moveAfternoon);
    await sendChange("msg-1", both, [moves(), NO_PHRASING]).result;
    await sendChange("msg-2", "Keep as is", [NO_PHRASING], { proposalId: "msg-1:proposal", reply: "decline" }).result;

    const again = replyOf(await sendChange("msg-3", both, [moves(), NO_PHRASING]).result);
    expect(again).toContain("once you confirm");
    expect(await repos.planEdits.get("msg-3:proposal")).toMatchObject({ status: "proposed" });
  });

  it("C2: a move the model gave no new time for says the change was not understood, and saves nothing", async () => {
    const { result } = sendChange("msg-1", "Move both of my blocks to the evening.", [
      changes({ action: "move-block", blockIndex: 0, statedByUser: false }),
      NO_PHRASING,
    ]);
    const reply = replyOf(await result);
    expect(reply).toContain("I could not tell which change to your plan you meant");
    expect(reply).not.toContain("I did not find a goal or task");
    expect(await repos.planEdits.list()).toEqual([]);
    expect(await repos.timeBlocks.get(morning.id)).toMatchObject({ start: morning.start });
  });

  it("C2: tells the model every move needs a new start and end, chosen by it when the user named none", () => {
    expect(captureSystemPrompt()).toContain("A move-block always has start and end");
  });

  it("says Undo lasts only until the next change, in the template and the reply model's instructions", async () => {
    const { result } = sendChange("msg-1", "Move the morning lab session to 6 pm.", [
      changes(moveMorningToEvening()),
      NO_PHRASING,
    ]);
    expect(replyOf(await result)).toContain("You can undo this until your next change.");
    expect(replySystemPrompt()).toContain("You can undo this until your next change.");
  });

  // Sihui's review of #93: the reply said only the Undo sentence when nothing changed, began a refusal with
  // "That item" and called a removal "was done".
  it("tells the reply model to say the Undo sentence only after a change, and to name each refused item", () => {
    const prompt = replySystemPrompt();
    expect(prompt).toContain("Only when planChanged has entries");
    expect(prompt).toContain("name its item");
    expect(prompt).not.toContain("Say each planChanged entry was done");
  });

  it("explains a change with a conflict and saves nothing", async () => {
    const { result } = sendChange("msg-1", "Move the morning session to 1 pm.", [
      changes({ ...moveMorningToEvening(), start: local("2026-11-25", "13:00"), end: local("2026-11-25", "15:00") }),
      NO_PHRASING,
    ]);
    const reply = replyOf(await result);
    // The refusal names the time the user asked for, not the block's old time (Sihui's review of #93).
    expect(reply).toContain('I did not change "Lab 5 for CS6983" to Wed, Nov 25, 1:00 PM to 3:00 PM.');
    expect(reply).toContain('That time overlaps "Lab 5 for CS6983"');
    expect(await repos.timeBlocks.get(morning.id)).toMatchObject({ start: morning.start });
    expect(await repos.planEdits.list()).toEqual([]);
  });

  it("C3: a change made in chat is what the today and week views read", async () => {
    await sendChange("msg-1", "Move the morning lab session to 6 pm.", [changes(moveMorningToEvening()), NO_PHRASING])
      .result;
    const wednesday = { start: "2026-11-25T08:00:00Z", end: "2026-11-26T08:00:00Z" };
    const items = await loadSchedule(repos, wednesday);
    expect(items.find((item) => item.id === morning.id)).toMatchObject(EVENING);
  });

  describe("a retry after the change was saved but the reply was not (security review of #17)", () => {
    // Bob owning the reply's id makes the first reply save fail after the plan change was saved.
    async function failFirstReply(messageId: string, text: string, first: GenerateJsonResult) {
      await bobRepos.messages.save({
        id: `${messageId}:reply`,
        userId: BOB,
        version: 0,
        chatDate: "2026-11-24",
        role: "assistant",
        text: "Bob's reply",
        createdAt: NOW,
      });
      expect(await sendChange(messageId, text, [first, NO_PHRASING]).result).toEqual({ kind: "save-failed" });
      await bobRepos.messages.remove(`${messageId}:reply`);
    }

    it("describes the change already saved, not a new reading of the message", async () => {
      const text = "Move the morning lab session to 6 pm.";
      await failFirstReply("msg-1", text, changes(moveMorningToEvening()));
      // The model reads the retry differently: the moved block is now second in the list, and an hour later.
      const later = { ...moveMorningToEvening(), blockIndex: 1, start: local("2026-11-25", "19:00") };
      const retry = sendChange("msg-1", text, [changes({ ...later, end: local("2026-11-25", "21:00") }), NO_PHRASING]);
      const reply = replyOf(await retry.result);

      expect(await repos.timeBlocks.get(morning.id)).toMatchObject(EVENING);
      expect(await repos.planEdits.get("msg-1:edit")).toMatchObject({ status: "applied" });
      expect(reply).toContain('Moved "Lab 5 for CS6983" from Wed, Nov 25, 9:00');
      expect(reply).not.toContain("I did not change");
    });

    it("describes the list already saved and applies nothing from the retry", async () => {
      const text = "Move the morning session to 6 pm and drop the afternoon one.";
      await failFirstReply("msg-1", text, changes(moveMorningToEvening(), removeAfternoon));
      const retry = sendChange("msg-1", text, [changes(removeAfternoon), NO_PHRASING]);
      const reply = replyOf(await retry.result);

      expect(await repos.timeBlocks.get(afternoon.id)).toBeDefined();
      expect(await repos.timeBlocks.get(morning.id)).toMatchObject({ start: morning.start });
      expect(await repos.planEdits.get("msg-1:edit")).toBeUndefined();
      expect(reply).toContain("once you confirm");
      expect(reply).toContain('Move "Lab 5 for CS6983"');
    });
  });
});

describe("captureMessage: steps for a goal (#18)", () => {
  const internship: ExtractedItem = { kind: "goal", title: "Land a summer internship", category: "Career" };
  const GOAL_ID = "msg-1:goal:0";
  const steps = [
    { goalIndex: 0, title: "Update the resume", minutes: 60 },
    { goalIndex: 0, title: "Apply to five companies" },
  ];
  const withSteps = (items: ExtractedItem[], proposed: unknown[]): GenerateJsonResult => ({
    kind: "ok",
    value: { items, steps: proposed },
  });
  const stepsOf = async (goalId: string) => (await repos.tasks.list()).filter((task) => task.goalId === goalId);
  const isReplyCall = (request: { system: string }) => request.system === replySystemPrompt();

  it("S1: saves the steps as proposed tasks under the new goal, and a retry saves no second copy", async () => {
    const { run } = capture("I want to land a summer internship.", withSteps([internship], steps), NO_PHRASING);
    const result = await run();

    const saved = await stepsOf(GOAL_ID);
    expect(saved.map(({ title, acceptance }) => [title, acceptance])).toEqual([
      ["Update the resume", "proposed"],
      ["Apply to five companies", "proposed"],
    ]);
    expect(result).toMatchObject({ kind: "captured", tasks: [] });
    expect(result.kind === "captured" && result.steps.map((task) => task.title)).toEqual([
      "Update the resume",
      "Apply to five companies",
    ]);

    await run();
    expect(await stepsOf(GOAL_ID)).toHaveLength(2);
  });

  it("S2: lists only active goals for the model and links steps to the one the user asks about", async () => {
    const active = { id: "goal-run", userId: ALICE, version: 0, title: "Run a half marathon", category: "Health" };
    await repos.goals.save({ ...active, horizon: "long", status: "active" });
    await repos.goals.save({ ...active, id: "goal-old", title: "Learn Rust", horizon: "long", status: "completed" });

    const { run, requests } = capture(
      "Can you break down my half marathon goal?",
      withSteps([], [{ existingGoalIndex: 0, title: "Run 5 km twice a week", minutes: 45 }]),
      NO_PHRASING,
    );
    const result = await run();

    expect(requests[0]?.prompt).toContain("Run a half marathon");
    expect(requests[0]?.prompt).not.toContain("Learn Rust");
    expect(await stepsOf("goal-run")).toEqual([
      expect.objectContaining({ title: "Run 5 km twice a week", category: "Health", acceptance: "proposed" }),
    ]);
    expect(result.kind === "captured" && result.reply).not.toContain("I did not find a goal or task");
  });

  it("S3: a step gets no deadline, no question and no time block, even when working hours are known", async () => {
    const user = await repos.user.get();
    if (user === undefined) throw new Error("user missing");
    const weekdays = { start: "09:00", end: "17:00" };
    await repos.user.save({ ...user, availability: { 1: [weekdays], 2: [weekdays], 3: [weekdays] } });

    await capture("I want to land a summer internship.", withSteps([internship], steps), NO_PHRASING).run();

    const stepIds = (await stepsOf(GOAL_ID)).map((task) => task.id);
    expect(stepIds).toHaveLength(2);
    for (const task of await stepsOf(GOAL_ID)) expect(task).not.toHaveProperty("deadline");
    const questions = await repos.openQuestions.list();
    expect(questions.filter((question) => stepIds.includes(question.taskId ?? ""))).toEqual([]);
    expect(await repos.timeBlocks.list()).toEqual([]);
  });

  it("S4: estimates stay the assistant's and the reply calls them its own", async () => {
    const { run, requests } = capture(
      "I want to land a summer internship.",
      withSteps([internship], steps),
      NO_PHRASING,
    );
    const result = await run();

    expect(await stepsOf(GOAL_ID)).toContainEqual(
      expect.objectContaining({ title: "Update the resume", estimatedMinutes: 60, estimateSource: "assistant" }),
    );
    const replyRequest = requests.find(isReplyCall);
    const facts = JSON.parse(replyRequest?.prompt ?? "{}") as ReplyFacts;
    expect(facts.stepsProposed).toEqual([
      {
        goal: "Land a summer internship",
        steps: [{ title: "Update the resume", estimate: "1 hour" }, { title: "Apply to five companies" }],
      },
    ]);
    const reply = result.kind === "captured" ? result.reply : "";
    expect(reply).toContain('"Update the resume" (my estimate: 1 hour)');
    expect(reply).toContain("accept, edit or reject");
  });

  it("S5: a proposed step can be renamed and re-estimated by the edit rules, and removed without leftovers", async () => {
    await capture("I want to land a summer internship.", withSteps([internship], steps), NO_PHRASING).run();
    const [first] = await stepsOf(GOAL_ID);
    if (first === undefined) throw new Error("step missing");

    const edited = editTask({
      task: first,
      change: { title: "Update my resume", estimatedMinutes: 90 },
      blocks: [],
      goals: await repos.goals.list(),
      now: NOW,
    });
    expect(edited).toMatchObject({
      kind: "edited",
      task: { title: "Update my resume", estimatedMinutes: 90, estimateSource: "user", acceptance: "proposed" },
    });

    expect(await repos.tasks.remove(first.id, first.version)).toBe(true);
    const pointsAtStep = (record: { taskId?: string }) => record.taskId === first.id;
    expect((await repos.openQuestions.list()).filter(pointsAtStep)).toEqual([]);
    expect((await repos.timeBlocks.list()).filter(pointsAtStep)).toEqual([]);
    expect((await repos.reminders.list()).filter(pointsAtStep)).toEqual([]);
  });
});

describe("templateReply: proposed steps (#18)", () => {
  const facts: ReplyFacts = {
    userMessage: "Break down my half marathon goal",
    saved: { goals: [], tasks: [] },
    deadlinesSet: [],
    estimatesSet: [],
    blocksProposed: [],
    blocksBooked: [],
    blocksNotBooked: [],
    noFit: [],
    questions: [],
    stepsProposed: [{ goal: "Run a half marathon", steps: [{ title: "Run 5 km", estimate: "45 minutes" }] }],
  };

  it("S4: lists the steps as suggestions with the assistant's estimates and says nothing is planned yet", () => {
    const { reply } = templateReply(facts);
    expect(reply).toContain('"Run a half marathon"');
    expect(reply).toContain('"Run 5 km" (my estimate: 45 minutes)');
    expect(reply).not.toContain("I did not find a goal or task");
  });

  it("S4: tells the model to present steps as suggestions and their estimates as its own", () => {
    expect(replySystemPrompt()).toContain("stepsProposed");
    expect(replySystemPrompt()).toContain("my estimate");
  });

  it("S4: gives the model the closing sentence to say to the user, so it does not repeat the instruction", () => {
    expect(replySystemPrompt()).toContain(
      "You can accept, edit or reject each step on the Goals page; nothing is planned until you accept one.",
    );
  });
});

describe("captureMessage: answering a check-in (#23 R8)", () => {
  it("marks the day's delivered check-in answered when the user sends a message, even if the reply fails", async () => {
    await repos.reminders.save({
      id: "check-in-nine",
      userId: ALICE,
      version: 0,
      kind: "check-in",
      scheduledFor: "2026-11-24T17:00:00Z",
      status: "delivered",
      deliveryKey: "check-in:2026-11-24T09:00",
    });

    const { run } = capture("The lab went fine, the essay is harder.", { kind: "unavailable" });
    expect(await run()).toEqual({ kind: "model-unavailable" });

    expect(await repos.reminders.get("check-in-nine")).toMatchObject({ answeredAt: NOW });
  });

  // Preview check of #99: a progress reply to the check-in was saved as a new task.
  it("thanks the user for an update that answers the check-in, instead of saying nothing was found", async () => {
    await repos.reminders.save({
      id: "check-in-nine",
      userId: ALICE,
      version: 0,
      kind: "check-in",
      scheduledFor: "2026-11-24T17:00:00Z",
      status: "delivered",
      deliveryKey: "check-in:2026-11-24T09:00",
    });

    const { run, requests } = capture("The intro is done, the examples are taking longer.", extracted(), NO_PHRASING);
    const result = await run();

    const reply = result.kind === "captured" ? result.reply : "";
    expect(reply).toContain("Thanks for the update.");
    expect(reply).not.toContain("I did not find a goal or task");
    expect(JSON.parse(requests[1]?.prompt ?? "{}")).toMatchObject({ checkInAnswered: true });
  });

  it("tells the extraction model that an update on existing work is not a new task", () => {
    expect(captureSystemPrompt()).toContain("An update on work the user already planned");
    expect(replySystemPrompt()).toContain("checkInAnswered");
  });
});

describe("captureMessage: help when the user feels stuck (#19)", () => {
  const RESUME: Task = {
    id: "task-resume",
    userId: ALICE,
    version: 0,
    title: "Update my resume",
    category: "Career",
    goalId: "goal-intern",
    priority: "high",
    status: "in-progress",
    remindersEnabled: false,
    acceptance: "accepted",
  };
  const QUESTION = "msg-1:difficulty:0";
  const STEP = `${QUESTION}:step`;
  const ASKED = 'What makes "Update my resume" hard right now?';
  const stuckOn = (taskIndex: number): GenerateJsonResult => ({
    kind: "ok",
    value: { items: [], stuck: [{ taskIndex }] },
  });
  const explained = (extra: Record<string, unknown> = {}): GenerateJsonResult => ({
    kind: "ok",
    value: { items: [], answers: [{ questionIndex: 0, reply: "explained", statedByUser: true, ...extra }] },
  });
  const replyFacts = (requests: { system: string; prompt: string }[]): ReplyFacts =>
    JSON.parse(requests.filter((request) => request.system === replySystemPrompt()).at(-1)?.prompt ?? "{}");
  const replyOf = (result: Awaited<ReturnType<typeof captureMessage>>) =>
    result.kind === "captured" ? result.reply : "";

  beforeEach(async () => {
    await repos.goals.save({
      id: "goal-intern",
      userId: ALICE,
      version: 0,
      title: "Land a summer internship",
      category: "Career",
      horizon: "long",
      status: "active",
    });
    await repos.tasks.save(RESUME);
    await repos.tasks.save({ ...RESUME, id: "task-done", title: "Old lab", goalId: undefined, status: "completed" });
    await repos.tasks.save({ ...RESUME, id: "task-idea", title: "Maybe learn Go", acceptance: "proposed" });
  });

  const askFirst = () => send("msg-1", "I'm stuck on my resume.", [stuckOn(0), NO_PHRASING]).result;

  it("H1, H4: a stuck message saves one difficulty question before the reply, suggests nothing, changes no status", async () => {
    const { result, requests } = send("msg-1", "I'm stuck on my resume.", [stuckOn(0), NO_PHRASING]);
    const outcome = await result;

    expect(requests[0]?.prompt).toContain('Open tasks:\n0. "Update my resume", no deadline');
    expect(requests[0]?.prompt).not.toContain("Old lab");
    expect(requests[0]?.prompt).not.toContain("Maybe learn Go");
    expect(await repos.openQuestions.list()).toEqual([
      expect.objectContaining({
        id: QUESTION,
        topic: "difficulty",
        taskId: RESUME.id,
        status: "open",
        askedIn: "msg-1:reply",
        question: ASKED,
      }),
    ]);
    expect(replyFacts(requests).questions).toEqual([{ topic: "difficulty", task: "Update my resume" }]);
    expect(replyOf(outcome)).toBe(ASKED);
    expect((await repos.tasks.get(RESUME.id))?.status).toBe("in-progress");
    expect(await repos.tasks.list()).toHaveLength(3);
  });

  it("H1: a task with an open difficulty question is not asked about again, and a retry saves nothing twice", async () => {
    await askFirst();
    await send("msg-1", "I'm stuck on my resume.", [stuckOn(0), NO_PHRASING]).result;
    await send("msg-2", "Still stuck on the resume.", [stuckOn(0), NO_PHRASING]).result;
    expect((await repos.openQuestions.list()).map((question) => question.id)).toEqual([QUESTION]);
  });

  it("H2: an explained difficulty proposes a smaller step under the task, with only the assistant's estimate", async () => {
    await askFirst();
    const { result, requests } = send("msg-2", "I don't know where to start.", [
      explained({ smallerStep: { title: "Write one bullet for the last job", minutes: 20 } }),
      NO_PHRASING,
    ]);
    const outcome = await result;

    expect(requests[0]?.prompt).toContain(`0. What makes "Update my resume" hard`);
    expect(await repos.tasks.get(STEP)).toMatchObject({
      title: "Write one bullet for the last job",
      parentTaskId: RESUME.id,
      goalId: "goal-intern",
      category: "Career",
      acceptance: "proposed",
      estimatedMinutes: 20,
      estimateSource: "assistant",
    });
    expect(await repos.tasks.get(STEP)).not.toHaveProperty("deadline");
    expect((await repos.openQuestions.get(QUESTION))?.status).toBe("answered");
    expect((await repos.openQuestions.list()).filter((question) => question.taskId === STEP)).toEqual([]);
    expect(await repos.timeBlocks.list()).toEqual([]);
    expect(outcome).toMatchObject({ kind: "captured", tasks: [], steps: [] });
    expect(replyFacts(requests).difficultyAnswers).toEqual([
      { task: "Update my resume", smallerStep: { title: "Write one bullet for the last job", estimate: "20 minutes" } },
    ]);
    expect(replyOf(outcome)).toContain('"Write one bullet for the last job" (my estimate: 20 minutes)');
    expect(replyOf(outcome)).toContain("Goals page");
    expect((await repos.tasks.get(RESUME.id))?.status).toBe("in-progress");
  });

  it("H2: the stuck message's saved result does not count the later smaller step as one of its tasks", async () => {
    await askFirst();
    await send("msg-2", "I don't know where to start.", [
      explained({ smallerStep: { title: "Write one bullet" } }),
      NO_PHRASING,
    ]).result;
    expect(await send("msg-1", "I'm stuck on my resume.", []).result).toMatchObject({ tasks: [], steps: [] });
  });

  it("H3: only a reported blocker marks the task blocked, through the progress rules, with a blocker report", async () => {
    await askFirst();
    const { result, requests } = send("msg-2", "I'm waiting on my advisor's feedback.", [
      explained({ blocker: { note: "Waiting on the advisor's feedback" } }),
      NO_PHRASING,
    ]);
    const outcome = await result;

    expect(await repos.tasks.get(RESUME.id)).toMatchObject({ status: "blocked", version: 2 });
    expect(await repos.progressReports.list()).toEqual([
      expect.objectContaining({
        id: `${QUESTION}:report`,
        taskId: RESUME.id,
        kind: "blocker",
        note: "Waiting on the advisor's feedback",
        reportedAt: NOW,
      }),
    ]);
    expect(replyFacts(requests).difficultyAnswers).toEqual([{ task: "Update my resume", blocked: true }]);
    expect(replyOf(outcome)).toContain('marked "Update my resume" as blocked');
  });

  it("H3: an explanation without a blocker changes no status and saves no report", async () => {
    await askFirst();
    await send("msg-2", "It just feels like a lot.", [explained(), NO_PHRASING]).result;
    expect((await repos.tasks.get(RESUME.id))?.status).toBe("in-progress");
    expect(await repos.progressReports.list()).toEqual([]);
    expect((await repos.openQuestions.get(QUESTION))?.status).toBe("answered");
  });
});

describe("templateReply and prompts: help when the user feels stuck (#19)", () => {
  const facts: ReplyFacts = {
    userMessage: "I'm stuck",
    saved: { goals: [], tasks: [] },
    deadlinesSet: [],
    estimatesSet: [],
    blocksProposed: [],
    blocksBooked: [],
    blocksNotBooked: [],
    noFit: [],
    questions: [],
  };

  it("H5: the difficulty question asks only what makes the task hard", () => {
    const { reply, questions } = templateReply({
      ...facts,
      questions: [{ topic: "difficulty", task: "Write the essay" }],
    });
    expect(questions).toEqual(['What makes "Write the essay" hard right now?']);
    expect(reply).toBe('What makes "Write the essay" hard right now?');
  });

  it("H5: a smaller step is a suggestion with the assistant's estimate, and a blocked task says where to change it", () => {
    const { reply } = templateReply({
      ...facts,
      difficultyAnswers: [
        { task: "Write the essay", smallerStep: { title: "Outline one paragraph", estimate: "15 minutes" } },
        { task: "Update my resume", blocked: true },
      ],
    });
    expect(reply).toContain('"Outline one paragraph" (my estimate: 15 minutes)');
    expect(reply).toContain("accept or reject it on the Goals page");
    expect(reply).toContain('marked "Update my resume" as blocked');
    expect(reply).not.toContain("I did not find a goal or task");
  });

  it("H5: tells the models to ask before suggesting, and to set a blocker only when the user reports one", () => {
    expect(captureSystemPrompt()).toContain("stuck");
    expect(captureSystemPrompt()).toContain("blocker");
    expect(replySystemPrompt()).toContain("difficulty");
    expect(replySystemPrompt()).toContain("difficultyAnswers");
  });

  it("H5: gives the reply model the sentences to say for a smaller step and a blocked task", () => {
    expect(replySystemPrompt()).toContain(
      "You can accept or reject it on the Goals page; nothing changes until you accept it.",
    );
    expect(replySystemPrompt()).toContain("I marked TASK as blocked; you can change that on the Goals page.");
  });
});

describe("captureMessage: fixed commitments stated in chat (#104)", () => {
  // Wednesday, November 25, 2:00 to 4:00 PM in Los Angeles.
  const seminar = { title: "Seminar", localDate: "2026-11-25", start: "14:00", end: "16:00" };
  const stated = (value: Record<string, unknown>): GenerateJsonResult => ({
    kind: "ok",
    value: { items: [], ...value },
  });
  const replyFacts = (requests: { prompt: string }[]): ReplyFacts => JSON.parse(requests[1]?.prompt ?? "{}");

  it("saves a commitment stated in chat as a fixed commitment and tells the reply about it", async () => {
    const { run, requests } = capture(
      "I have a fixed seminar on Wednesday from 2 pm to 4 pm.",
      stated({ commitments: [seminar] }),
      NO_PHRASING,
    );
    const result = await run();

    expect(await repos.fixedCommitments.list()).toEqual([
      expect.objectContaining({
        id: "msg-1:commitment:0",
        title: "Seminar",
        start: "2026-11-25T22:00:00Z",
        end: "2026-11-26T00:00:00Z",
      }),
    ]);
    expect(replyFacts(requests).commitmentsSaved).toEqual([
      { title: "Seminar", when: "Wed, Nov 25, 2:00 PM to 4:00 PM" },
    ]);
    const reply = result.kind === "captured" ? result.reply : "";
    expect(reply).toContain('Saved your fixed commitment "Seminar", Wed, Nov 25, 2:00 PM to 4:00 PM');
    expect(reply).not.toContain("I did not find a goal or task");
  });

  it("a retry of a message that stopped before its reply saves the commitment once and reports it again", async () => {
    // Bob owning the reply's id makes the first reply save fail after the commitment was saved.
    await bobRepos.messages.save({
      id: "msg-1:reply",
      userId: BOB,
      version: 0,
      chatDate: "2026-11-24",
      role: "assistant",
      text: "Bob's reply",
      createdAt: NOW,
    });
    const text = "I have a seminar Wednesday 2 to 4.";
    expect(await capture(text, stated({ commitments: [seminar] }), NO_PHRASING).run()).toEqual({ kind: "save-failed" });
    await bobRepos.messages.remove("msg-1:reply");

    const retry = capture(text, stated({ commitments: [seminar] }), NO_PHRASING);
    await retry.run();
    expect(await repos.fixedCommitments.list()).toHaveLength(1);
    expect(replyFacts(retry.requests).commitmentsSaved).toHaveLength(1);
  });

  it("a block proposed in the same message is not placed over the commitment", async () => {
    await setAvailability({ 2: [{ start: "09:00", end: "17:00" }], 3: [{ start: "09:00", end: "17:00" }] });
    // Today, Tuesday 10:00 to 13:00, so the first free time for the lab starts at 13:00.
    const meeting = { title: "Team meeting", localDate: "2026-11-24", start: "10:00", end: "13:00" };
    const labWithEstimate: ExtractedItem = { ...lab, estimate: { minutes: 120, statedByUser: true } };
    await capture(
      "Team meeting today 10 to 1. Lab 5 is due Thursday and takes 2 hours.",
      stated({ items: [labWithEstimate], commitments: [meeting] }),
      NO_PHRASING,
    ).run();

    const [block] = await repos.timeBlocks.list();
    expect(block?.start).toBe("2026-11-24T21:00:00Z");
  });

  it("tells the extraction model to read one-time commitments and the reply model to confirm them", () => {
    expect(captureSystemPrompt()).toContain("add it to commitments, not to items");
    expect(replySystemPrompt()).toContain("commitmentsSaved");
  });
});

describe("captureMessage: a deadline stated in the message is kept (#105)", () => {
  it("a goal with a stated deadline keeps it, and no deadline question is asked for it", async () => {
    const thesis: ExtractedItem = {
      kind: "goal",
      title: "Finish my thesis draft",
      category: "School",
      deadline: { localDate: "2026-12-20", statedByUser: true },
    };
    const { run, requests } = capture("Finish my thesis draft by December 20.", extracted(thesis), NO_PHRASING);
    await run();

    expect((await repos.goals.list()).map((goal) => goal.deadline?.source)).toEqual(["external"]);
    expect(JSON.parse(requests[1]?.prompt ?? "{}")).toMatchObject({ questions: [] });
  });

  it("tells the extraction model that work to finish by a named date is a task with that deadline", () => {
    expect(captureSystemPrompt()).toContain("finish my thesis draft by December 20");
    expect(captureSystemPrompt()).toContain("keeps that date as its deadline");
  });

  it("tells the reply model never to ask for a detail the questions field does not list", () => {
    expect(replySystemPrompt()).toContain(
      "Never ask for a deadline, duration or working hours that questions does not list",
    );
  });
});

describe("captureMessage: small chat issues from acceptance round 1 (#108)", () => {
  const LAB_ID = "msg-1:task:0";
  const weekdays = [{ days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00" }];
  const nineToSix = { start: "09:00", end: "18:00" };
  const labWithEstimate: ExtractedItem = { ...lab, estimate: { minutes: 120, statedByUser: true } };

  it("saves working hours stated with a new task and proposes a block instead of asking for them", async () => {
    await setAvailability({});
    const { run } = capture(
      "Lab 5 is due Thursday at 11:59 pm and takes 2 hours. I usually work weekdays 9 am to 6 pm.",
      { kind: "ok", value: { items: [labWithEstimate], workingHours: { windows: weekdays, statedByUser: true } } },
      NO_PHRASING,
    );
    const result = await run();

    expect((await repos.user.get())?.availability).toEqual({
      1: [nineToSix],
      2: [nineToSix],
      3: [nineToSix],
      4: [nineToSix],
      5: [nineToSix],
    });
    expect(await repos.openQuestions.get(`${LAB_ID}:availability`)).toBeUndefined();
    expect(await repos.timeBlocks.list()).toEqual([expect.objectContaining({ taskId: LAB_ID, status: "proposed" })]);
    expect(result.kind === "captured" && result.reply).toContain("Saved your working hours");
  });

  it("saves working hours stated while answering the effort question, so they are not asked next", async () => {
    await setAvailability({});
    await send("msg-1", "Lab 5 is due Thursday at 11:59 pm.", [extracted(lab), NO_PHRASING]).result;
    await send("msg-2", "About 2 hours. I usually work weekdays 9 am to 6 pm.", [
      {
        kind: "ok",
        value: {
          items: [],
          answers: [{ questionIndex: 0, reply: "gave-duration", minutes: 120, statedByUser: true }],
          workingHours: { windows: weekdays, statedByUser: true },
        },
      },
      NO_PHRASING,
    ]).result;

    expect(await repos.openQuestions.get(`${LAB_ID}:availability`)).toBeUndefined();
    expect(await repos.timeBlocks.list()).toEqual([expect.objectContaining({ taskId: LAB_ID, status: "proposed" })]);
  });

  it("tells the extraction model where stated working hours go", () => {
    expect(captureSystemPrompt()).toContain("put them in workingHours");
  });

  it("tells the extraction model to keep request wording out of titles", () => {
    expect(captureSystemPrompt()).toContain(
      "'Plan 1 hour of mock interview practice for the Meta internship' is 'Mock interview practice for the Meta internship'",
    );
  });
});
