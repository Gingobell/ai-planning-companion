import { beforeEach, describe, expect, it } from "vitest";
import type { Reminder, Task, TimeBlock } from "@/domain/records";
import { createMemoryStore } from "@/data/memory/repositories";
import { makeUser } from "@/data/repository-contract";
import { scopeToUser, type ScopedRepositories } from "@/data/scoped-repositories";
import { createFakeLanguageModel } from "@/llm/fake-language-model";
import type { GenerateJsonResult } from "@/llm/language-model";
import {
  checkInSystemPrompt,
  markCheckInsAnswered,
  postCheckInMessage,
  type CheckInContext,
} from "@/server/chat/check-in";

const USER = "user-1";
const OTHER = "user-2";
const TZ = "America/Los_Angeles";
// 09:00 and 09:05 on Tuesday, December 8, 2026 in Los Angeles.
const NINE = "2026-12-08T17:00:00Z";
const NOW = "2026-12-08T17:05:00Z";
const TODAY = "2026-12-08";

const task = (id: string, title: string, extra: Partial<Task> = {}): Task => ({
  id,
  userId: USER,
  version: 0,
  title,
  category: "School",
  priority: "medium",
  status: "not-started",
  remindersEnabled: false,
  acceptance: "accepted",
  ...extra,
});

const block = (id: string, taskId: string, start: string, end: string, extra: Partial<TimeBlock> = {}): TimeBlock => ({
  id,
  userId: USER,
  version: 0,
  taskId,
  start,
  end,
  status: "accepted",
  ...extra,
});

const checkIn = (id: string, scheduledFor: string, extra: Partial<Reminder> = {}): Reminder => ({
  id,
  userId: USER,
  version: 0,
  kind: "check-in",
  scheduledFor,
  status: "delivered",
  deliveryKey: `check-in:${id}`,
  ...extra,
});

let store: ReturnType<typeof createMemoryStore>;
let repos: ScopedRepositories;

beforeEach(async () => {
  store = createMemoryStore();
  repos = scopeToUser(store.repos, USER);
  await repos.user.save({ ...makeUser(USER), remindersPause: {} });
  await repos.tasks.save(task("lab", "Lab 5"));
  await repos.tasks.save(task("essay", "Write the essay"));
  await repos.tasks.save(task("dropped", "Dropped course reading", { status: "canceled" }));
  // Listed out of order: 10:00 to 11:00, then 08:00 to 09:00.
  await repos.timeBlocks.save(block("b-essay", "essay", "2026-12-08T18:00:00Z", "2026-12-08T19:00:00Z"));
  await repos.timeBlocks.save(block("b-lab", "lab", "2026-12-08T16:00:00Z", "2026-12-08T17:00:00Z"));
  // Not today's accepted plan: a proposed block, tomorrow's block and a canceled task's block.
  await repos.timeBlocks.save(
    block("b-proposed", "essay", "2026-12-08T21:00:00Z", "2026-12-08T22:00:00Z", { status: "proposed" }),
  );
  await repos.timeBlocks.save(block("b-tomorrow", "lab", "2026-12-09T16:00:00Z", "2026-12-09T17:00:00Z"));
  await repos.timeBlocks.save(block("b-dropped", "dropped", "2026-12-08T20:00:00Z", "2026-12-08T21:00:00Z"));
});

const context = (extra: Partial<CheckInContext> = {}): CheckInContext => ({
  repos,
  userId: USER,
  now: NOW,
  timeZone: TZ,
  ...extra,
});

const assistantMessages = async (chatDate = TODAY) =>
  (await repos.messages.listByChatDate(chatDate)).filter((message) => message.role === "assistant");

describe("posting a check-in message (#23 R7)", () => {
  it("adds one assistant message to today's chat naming today's accepted blocks in order and inviting an update", async () => {
    expect(await postCheckInMessage(context(), checkIn("r-nine", NINE))).toBe(true);

    const [message, ...rest] = await assistantMessages();
    expect(rest).toEqual([]);
    expect(message).toMatchObject({ id: "r-nine:message", role: "assistant", chatDate: TODAY, createdAt: NOW });
    const text = message?.text ?? "";
    expect(text).toContain('"Lab 5" 8:00 AM to 9:00 AM');
    expect(text).toContain('"Write the essay" 10:00 AM to 11:00 AM');
    expect(text.indexOf("Lab 5")).toBeLessThan(text.indexOf("Write the essay"));
    expect(text).not.toContain("Dropped course reading");
    expect(text).not.toContain("2:00 PM");
    expect(text).toContain("progress");
  });

  it("still invites an update when nothing is planned today", async () => {
    for (const id of ["b-essay", "b-lab", "b-proposed", "b-dropped"]) await repos.timeBlocks.remove(id);

    await postCheckInMessage(context(), checkIn("r-nine", NINE));
    const text = (await assistantMessages())[0]?.text ?? "";
    expect(text).toContain("Nothing is planned for today");
    expect(text).toContain("progress");
  });

  it("posts nothing twice when the same check-in is posted again (a retry or a second tab)", async () => {
    expect(await postCheckInMessage(context(), checkIn("r-nine", NINE))).toBe(true);
    expect(await postCheckInMessage(context(), checkIn("r-nine", NINE))).toBe(false);
    expect(await assistantMessages()).toHaveLength(1);
  });

  it("posts nothing for a check-in from an earlier day; earlier chats are not continued", async () => {
    const yesterday = "2026-12-07T17:00:00Z";
    expect(await postCheckInMessage(context(), checkIn("r-yesterday", yesterday))).toBe(false);
    expect(await assistantMessages()).toEqual([]);
    expect(await assistantMessages("2026-12-07")).toEqual([]);
  });

  it("lets the model word it from block titles and times only", async () => {
    const worded: GenerateJsonResult = { kind: "ok", value: { message: "Good morning! Lab 5 first, then the essay." } };
    const fake = createFakeLanguageModel(worded);

    await postCheckInMessage(context({ model: fake.model }), checkIn("r-nine", NINE));

    expect((await assistantMessages())[0]?.text).toBe("Good morning! Lab 5 first, then the essay.");
    expect(fake.requests[0]?.system).toBe(checkInSystemPrompt());
    expect(JSON.parse(fake.requests[0]?.prompt ?? "{}")).toEqual({
      blocks: [
        { task: "Lab 5", when: "8:00 AM to 9:00 AM" },
        { task: "Write the essay", when: "10:00 AM to 11:00 AM" },
      ],
    });
  });

  it("uses the template when the model is unavailable or answers in the wrong shape", async () => {
    const fake = createFakeLanguageModel({ kind: "unavailable" }, { kind: "ok", value: { text: "wrong field" } });

    await postCheckInMessage(context({ model: fake.model }), checkIn("r-nine", NINE));
    await postCheckInMessage(context({ model: fake.model }), checkIn("r-noon", "2026-12-08T17:04:00Z"));

    const texts = (await assistantMessages()).map((message) => message.text);
    expect(texts).toHaveLength(2);
    for (const text of texts) expect(text).toContain('"Lab 5" 8:00 AM to 9:00 AM');
  });

  it("tells the model to invite an update and to claim nothing was done", () => {
    expect(checkInSystemPrompt()).toContain("progress");
    expect(checkInSystemPrompt()).toContain("never say anything was done or changed");
  });
});

describe("answering a check-in (#23 R8)", () => {
  const answeredAt = async (id: string) => (await repos.reminders.list()).find((r) => r.id === id)?.answeredAt;

  it("marks the day's delivered check-in answered when the user sends a message", async () => {
    await repos.reminders.save(checkIn("r-nine", NINE));
    await markCheckInsAnswered({ repos, now: NOW, timeZone: TZ });
    expect(await answeredAt("r-nine")).toBe(NOW);
  });

  it("leaves a pending one, one from another day, one scheduled later and another user's alone", async () => {
    await repos.reminders.save(checkIn("r-pending", NINE, { status: "pending" }));
    await repos.reminders.save(checkIn("r-yesterday", "2026-12-07T17:00:00Z"));
    await repos.reminders.save(checkIn("r-evening", "2026-12-09T05:00:00Z"));
    const other = scopeToUser(store.repos, OTHER);
    await other.user.save(makeUser(OTHER));
    await other.reminders.save({ ...checkIn("r-other", NINE), userId: OTHER });

    await markCheckInsAnswered({ repos, now: NOW, timeZone: TZ });

    for (const id of ["r-pending", "r-yesterday", "r-evening"]) expect(await answeredAt(id)).toBeUndefined();
    expect((await other.reminders.list())[0]?.answeredAt).toBeUndefined();
  });

  it("keeps the first answer time when a later message or a retry comes", async () => {
    await repos.reminders.save(checkIn("r-nine", NINE));
    await markCheckInsAnswered({ repos, now: NOW, timeZone: TZ });
    await markCheckInsAnswered({ repos, now: "2026-12-08T18:00:00Z", timeZone: TZ });
    expect(await answeredAt("r-nine")).toBe(NOW);
  });
});
