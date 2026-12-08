import { beforeEach, describe, expect, it } from "vitest";
import type { Task, TimeBlock, User } from "@/domain/records";
import { createMemoryStore } from "@/data/memory/repositories";
import { scopeToUser, type ScopedRepositories } from "@/data/scoped-repositories";
import { replanReminders, type ApplyContext } from "@/server/preferences/apply";
import { deliverDueReminders } from "@/server/reminders/deliver";

const USER = "user-1";
const OTHER = "user-2";
// 08:00 and 09:00 on Tuesday, December 8, 2026 in Los Angeles.
const PLANNED_AT = "2026-12-08T16:00:00Z";
const NINE = "2026-12-08T17:00:00Z";

const settings: User = {
  id: USER,
  version: 0,
  timeZone: "America/Los_Angeles",
  availability: {},
  checkInTimes: ["09:00"],
};

const task: Task = {
  id: "t1",
  userId: USER,
  version: 0,
  title: "Write the essay",
  category: "Coursework",
  priority: "medium",
  status: "not-started",
  remindersEnabled: true,
  acceptance: "accepted",
};

const block: TimeBlock = {
  id: "b1",
  userId: USER,
  version: 0,
  taskId: "t1",
  status: "accepted",
  start: NINE,
  end: "2026-12-08T18:00:00Z",
};

let store: ReturnType<typeof createMemoryStore>;
let repos: ScopedRepositories;

const at = (now: string, scoped = repos, userId = USER): ApplyContext => ({ repos: scoped, userId, now });

// Saves the user, a task with reminders and its 09:00 block, and plans reminders at 08:00, as editing does.
async function planAt8(scoped: ScopedRepositories, userId: string) {
  await scoped.user.save({ ...settings, id: userId });
  await scoped.tasks.save({ ...task, userId });
  await scoped.timeBlocks.save({ ...block, userId });
  const user = await scoped.user.get();
  if (user === undefined) throw new Error("user not saved");
  await replanReminders(at(PLANNED_AT, scoped, userId), user);
}

beforeEach(async () => {
  store = createMemoryStore();
  repos = scopeToUser(store.repos, USER);
  await planAt8(repos, USER);
});

const delivered = async (now: string) => {
  const result = await deliverDueReminders(at(now));
  if (result.status !== "delivered") throw new Error(result.error);
  return result.delivered;
};

describe("delivering due reminders (R1)", () => {
  it("delivers the 09:00 check-in and task reminder at 09:00 with their titles", async () => {
    const due = await delivered(NINE);
    expect(due.map((entry) => [entry.kind, entry.title, entry.notify]).sort()).toEqual([
      ["check-in", "Daily check-in", true],
      ["task", "Write the essay", true],
    ]);
    // Check-ins of the next days in the 7-day horizon stay pending.
    const dueAtNine = (await repos.reminders.list()).filter((reminder) => reminder.scheduledFor <= NINE);
    expect(dueAtNine.map((reminder) => reminder.status)).toEqual(["delivered", "delivered"]);
  });

  it("says whether reminders are still to come, so the page asks for notifications only then", async () => {
    expect(await deliverDueReminders(at(NINE))).toMatchObject({ upcoming: true });
    const user = await repos.user.get();
    await repos.user.save({ ...user!, checkInTimes: [] }); // saved in beforeEach
    expect(await deliverDueReminders(at("2026-12-08T17:01:00Z"))).toMatchObject({ upcoming: false });
  });

  it("delivers nothing before 09:00", async () => {
    expect(await delivered("2026-12-08T16:59:00Z")).toEqual([]);
  });

  it("holds reminders when the user paused them after they were planned", async () => {
    const user = await repos.user.get();
    await repos.user.save({ ...user!, remindersPause: {} }); // saved in beforeEach
    expect(await delivered(NINE)).toEqual([]);
  });

  it("drops the task reminder when the task was completed after planning", async () => {
    await repos.tasks.save({ ...task, version: 1, status: "completed" });
    expect((await delivered(NINE)).map((entry) => entry.kind)).toEqual(["check-in"]);
  });
});

describe("once only (R2)", () => {
  it("delivers each reminder once across two calls at the same time", async () => {
    const [first, second] = await Promise.all([delivered(NINE), delivered(NINE)]);
    expect(first.length + second.length).toBe(2);
    expect(await delivered("2026-12-08T17:01:00Z")).toEqual([]);
  });
});

describe("still listed after a reload (R5)", () => {
  it("returns reminders delivered in the last 12 hours on later calls, without notifying again", async () => {
    await delivered(NINE);
    const later = await deliverDueReminders(at("2026-12-08T17:30:00Z"));
    expect(later).toMatchObject({ status: "delivered", delivered: [] });
    if (later.status !== "delivered") return;
    expect(later.recent.map((entry) => [entry.title, entry.notify]).sort()).toEqual([
      ["Daily check-in", false],
      ["Write the essay", false],
    ]);
    const nextDay = await deliverDueReminders(at("2026-12-09T05:01:00Z"));
    expect(nextDay).toMatchObject({ status: "delivered", recent: [] });
  });
});

describe("late reminders (R3)", () => {
  it("lists reminders found two hours late without a notification", async () => {
    const due = await delivered("2026-12-08T19:00:00Z");
    expect(due).toHaveLength(2);
    expect(due.every((entry) => !entry.notify)).toBe(true);
  });
});

describe("unanswered check-ins (R4)", () => {
  it("adds no reminder or message after a check-in and leaves it unanswered", async () => {
    await delivered(NINE);
    const before = (await repos.reminders.list()).length;
    await delivered("2026-12-08T17:30:00Z");
    expect((await repos.reminders.list()).length).toBe(before);
    expect(await repos.messages.list()).toEqual([]);
    const checkIn = (await repos.reminders.list()).find((reminder) => reminder.kind === "check-in");
    expect(checkIn?.answeredAt).toBeUndefined();
  });
});

describe("account isolation (R6)", () => {
  it("never delivers another account's reminders", async () => {
    const other = scopeToUser(store.repos, OTHER);
    await planAt8(other, OTHER);
    await delivered(NINE);
    expect((await other.reminders.list()).every((reminder) => reminder.status === "pending")).toBe(true);
  });
});
