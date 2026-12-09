import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExtractedItem } from "@/domain/capture/plan-capture";
import type { OpenQuestion, Task, TimeBlock } from "@/domain/records";
import { createFakeLanguageModel } from "@/llm/fake-language-model";
import type { GenerateJsonResult, LanguageModel } from "@/llm/language-model";
import type { CurrentUser } from "@/server/current-user";
import { ALICE, BOB, createIntegrationDb } from "@/server/testing/integration-db";

// Integration tests for the chat server actions (#25): the real actions, input checks and capture flow over a
// PGlite database. The session, Next.js's page refresh and Gemini are stand-ins; a missing model stands for a
// missing GEMINI_API_KEY.
const stubs = vi.hoisted(() => ({
  current: undefined as CurrentUser | undefined,
  model: undefined as LanguageModel | undefined,
}));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => stubs.current }));
vi.mock("next/cache", () => ({ refresh: () => undefined }));
vi.mock("@/llm/gemini", () => ({
  getLanguageModel: () => {
    if (stubs.model === undefined) throw new Error("GEMINI_API_KEY is not set");
    return stubs.model;
  },
}));

const { answerBlock, answerQuestion, sendMessage } = await import("@/server/chat/actions");

// 10:00 on Tuesday, November 24, 2026 in Los Angeles; the actions read the clock.
const NOW = "2026-11-24T18:00:00Z";
const MESSAGE = "5b0c3f4e-1a2b-4c3d-8e9f-000000000001";
const SECOND = "5b0c3f4e-1a2b-4c3d-8e9f-000000000002";

// The reply is phrased by a second model call; when it is unavailable the template reply is used.
const NO_PHRASING: GenerateJsonResult = { kind: "unavailable" };
const blog: ExtractedItem = { kind: "task", title: "Finish the CS6983 blog post", category: "School" };
const extracted = (...items: ExtractedItem[]): GenerateJsonResult => ({ kind: "ok", value: { items } });

function scriptModel(...results: GenerateJsonResult[]) {
  const fake = createFakeLanguageModel(...results);
  stubs.model = fake.model;
  return fake.requests;
}

const db = await createIntegrationDb();
const alice = db.as(ALICE);

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

beforeEach(async () => {
  await db.reset();
  stubs.current = alice;
  stubs.model = undefined;
});

afterEach(() => {
  stubs.current = undefined;
});

afterAll(async () => {
  vi.useRealTimers();
  await db.close();
});

describe("sendMessage", () => {
  it("saves the message, the task it mentions and the reply for the signed-in user only", async () => {
    scriptModel(extracted(blog), NO_PHRASING);

    expect(await sendMessage({ text: "I need to finish the blog post", messageId: MESSAGE })).toEqual({
      status: "saved",
    });

    expect((await alice.repos.tasks.list()).map((t) => t.title)).toEqual([blog.title]);
    expect((await alice.repos.messages.list()).map((m) => m.role).sort()).toEqual(["assistant", "user"]);
    expect(await db.as(BOB).repos.tasks.list()).toEqual([]);
  });

  it("rejects a request when no one is signed in, and saves nothing", async () => {
    stubs.current = undefined;
    const requests = scriptModel(extracted(blog), NO_PHRASING);

    expect(await sendMessage({ text: "I need to finish the blog post", messageId: MESSAGE })).toEqual({
      status: "error",
      error: "Please sign in again.",
    });
    expect(await alice.repos.messages.list()).toEqual([]);
    expect(requests).toEqual([]);
  });

  it("rejects a message id that is not a UUID before calling the model", async () => {
    const requests = scriptModel(extracted(blog), NO_PHRASING);

    const result = await sendMessage({ text: "I need to finish the blog post", messageId: "not-an-id" });

    expect(result.status).toBe("error");
    expect(requests).toEqual([]);
    expect(await alice.repos.messages.list()).toEqual([]);
  });

  it("says the assistant is unavailable when no model is configured, and saves nothing", async () => {
    const result = await sendMessage({ text: "I need to finish the blog post", messageId: MESSAGE });

    expect(result).toEqual({
      status: "error",
      error: "The assistant can't be reached right now. Your message is kept; please send it again.",
    });
    expect(await alice.repos.tasks.list()).toEqual([]);
  });

  it("saves nothing twice when the client resends the same message", async () => {
    scriptModel(extracted(blog), NO_PHRASING, extracted(blog), NO_PHRASING);

    await sendMessage({ text: "I need to finish the blog post", messageId: MESSAGE });
    await sendMessage({ text: "I need to finish the blog post", messageId: MESSAGE });

    expect(await alice.repos.tasks.list()).toHaveLength(1);
  });
});

// A task with a deadline and an open effort question whose suggested estimate the user can accept.
const lab: Task = {
  id: "lab",
  userId: ALICE,
  version: 0,
  title: "Lab 5 for CS6983",
  category: "School",
  deadline: { at: "2026-11-27T07:59:00Z", source: "external" },
  priority: "medium",
  status: "not-started",
  remindersEnabled: false,
  acceptance: "accepted",
};
const effortQuestion: OpenQuestion = {
  id: "lab:effort",
  userId: ALICE,
  version: 0,
  taskId: "lab",
  topic: "effort",
  question: 'How long will "Lab 5 for CS6983" take?',
  status: "open",
  proposedMinutes: 90,
};

describe("answerQuestion", () => {
  beforeEach(async () => {
    await alice.repos.tasks.save(lab);
    await alice.repos.openQuestions.save(effortQuestion);
  });

  it("applies the pressed answer to the signed-in user's question and task", async () => {
    scriptModel(NO_PHRASING);

    const result = await answerQuestion({
      label: "Accept",
      messageId: MESSAGE,
      questionId: "lab:effort",
      reply: "agrees",
    });

    expect(result).toEqual({ status: "saved" });
    expect(await alice.repos.tasks.get("lab")).toMatchObject({ estimatedMinutes: 90, estimateSource: "assistant" });
    expect((await alice.repos.openQuestions.get("lab:effort"))?.status).toBe("answered");
  });

  it("rejects an answer that is not one of the buttons, and changes nothing", async () => {
    const requests = scriptModel(NO_PHRASING);

    const result = await answerQuestion({
      label: "Accept",
      messageId: MESSAGE,
      questionId: "lab:effort",
      reply: "maybe" as "agrees",
    });

    expect(result.status).toBe("error");
    expect(requests).toEqual([]);
    expect((await alice.repos.openQuestions.get("lab:effort"))?.status).toBe("open");
  });

  // An answer button that sends text, such as a working-hours option (#24): the model reads it.
  it("keeps the question open when the model fails, and a retry with the same id answers it once", async () => {
    scriptModel({ kind: "unavailable" });
    expect(await sendMessage({ text: "It takes 90 minutes", messageId: MESSAGE })).toEqual({
      status: "error",
      error: "The assistant can't be reached right now. Your message is kept; please send it again.",
    });
    expect((await alice.repos.messages.list()).map((m) => m.role)).toEqual(["user"]);
    expect((await alice.repos.openQuestions.get("lab:effort"))?.status).toBe("open");

    scriptModel(
      {
        kind: "ok",
        value: {
          items: [],
          answers: [{ questionIndex: 0, reply: "gave-duration", minutes: 90, statedByUser: true }],
        },
      },
      NO_PHRASING,
    );
    expect(await sendMessage({ text: "It takes 90 minutes", messageId: MESSAGE })).toEqual({ status: "saved" });

    expect((await alice.repos.messages.list()).map((m) => m.role).sort()).toEqual(["assistant", "user"]);
    expect((await alice.repos.openQuestions.get("lab:effort"))?.status).toBe("answered");
    expect((await alice.repos.tasks.get("lab"))?.estimatedMinutes).toBe(90);
  });

  it("never lets another signed-in user answer Alice's question", async () => {
    stubs.current = db.as(BOB);
    scriptModel(NO_PHRASING, NO_PHRASING);

    const result = await answerQuestion({
      label: "Accept",
      messageId: MESSAGE,
      questionId: "lab:effort",
      reply: "agrees",
    });

    expect(result.status).toBe("error");
    expect((await alice.repos.openQuestions.get("lab:effort"))?.status).toBe("open");
    expect((await alice.repos.tasks.get("lab"))?.estimatedMinutes).toBeUndefined();
  });
});

// Wednesday 10:00 to 11:30 in Los Angeles, inside the test user's working hours, proposed for the lab.
const proposed: TimeBlock = {
  id: "lab:block",
  userId: ALICE,
  version: 0,
  taskId: "lab",
  start: "2026-11-25T18:00:00Z",
  end: "2026-11-25T19:30:00Z",
  status: "proposed",
};

describe("answerBlock", () => {
  beforeEach(async () => {
    const user = await alice.repos.user.get();
    if (user === undefined) throw new Error("test user missing");
    await alice.repos.user.save({ ...user, availability: { 3: [{ start: "09:00", end: "17:00" }] } });
    await alice.repos.tasks.save({ ...lab, estimatedMinutes: 90, estimateSource: "user" });
    await alice.repos.timeBlocks.save(proposed);
  });

  it("books the proposed block in one step", async () => {
    scriptModel(NO_PHRASING);

    const result = await answerBlock({
      label: "Accept",
      messageId: SECOND,
      blockId: proposed.id,
      start: proposed.start,
      reply: "accept",
    });

    expect(result).toEqual({ status: "saved" });
    expect(await alice.repos.timeBlocks.get(proposed.id)).toMatchObject({ status: "accepted", start: proposed.start });
  });

  it("rejects a start that is not a time, and leaves the block proposed", async () => {
    const requests = scriptModel(NO_PHRASING);

    const result = await answerBlock({
      label: "Accept",
      messageId: SECOND,
      blockId: proposed.id,
      start: "Wednesday morning",
      reply: "accept",
    });

    expect(result.status).toBe("error");
    expect(requests).toEqual([]);
    expect((await alice.repos.timeBlocks.get(proposed.id))?.status).toBe("proposed");
  });

  it("never lets another signed-in user accept Alice's block", async () => {
    stubs.current = db.as(BOB);
    scriptModel(NO_PHRASING, NO_PHRASING);

    await answerBlock({
      label: "Accept",
      messageId: SECOND,
      blockId: proposed.id,
      start: proposed.start,
      reply: "accept",
    });

    expect((await alice.repos.timeBlocks.get(proposed.id))?.status).toBe("proposed");
    expect(await db.as(BOB).repos.timeBlocks.list()).toEqual([]);
  });
});
