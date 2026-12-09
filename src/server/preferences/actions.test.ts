import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Preference, Task, TimeBlock } from "@/domain/records";
import type { CurrentUser } from "@/server/current-user";
import { ALICE, BOB, createIntegrationDb } from "@/server/testing/integration-db";

// Integration tests for the preferences page actions (#25): the real actions, input checks, preference and
// reminder rules over a PGlite database. Only the session and Next.js's page refresh are stand-ins.
const session = vi.hoisted(() => ({ current: undefined as CurrentUser | undefined, refreshes: 0 }));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => session.current }));
vi.mock("next/cache", () => ({
  refresh: () => {
    session.refreshes += 1;
  },
}));

const actions = await import("@/server/preferences/actions");

// 08:00 on Friday, December 4, 2026 in Los Angeles; the actions read the clock.
const NOW = "2026-12-04T16:00:00Z";
const INVALID = "Something went wrong. Please reload the page and try again.";
const REJECTED = "This preference was already corrected or removed, so it was not changed.";

const preference = (id: string, extra: Partial<Preference> = {}): Preference => ({
  id,
  userId: ALICE,
  version: 0,
  description: "Interview practice in the evening",
  scope: "interview practice",
  preferredWindow: { start: "18:00", end: "21:00" },
  status: "tentative",
  source: "confirmed-inference",
  ...extra,
});

const task: Task = {
  id: "task-1",
  userId: ALICE,
  version: 0,
  title: "Lab 5 for CS6983",
  category: "School",
  deadline: { at: "2026-12-06T07:59:00Z", source: "external" },
  priority: "medium",
  status: "not-started",
  remindersEnabled: false,
  acceptance: "accepted",
};

// Friday 10:00 to 11:00 AM in Los Angeles.
const block: TimeBlock = {
  id: "task-1:block",
  userId: ALICE,
  version: 0,
  taskId: "task-1",
  start: "2026-12-04T18:00:00Z",
  end: "2026-12-04T19:00:00Z",
  status: "accepted",
};

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

const db = await createIntegrationDb();
const alice = db.as(ALICE);
const bob = db.as(BOB);

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

beforeEach(async () => {
  await db.reset();
  await alice.repos.tasks.save(task);
  await alice.repos.timeBlocks.save(block);
  await alice.repos.preferences.save(preference("pref-evening"));
  await bob.repos.preferences.save({ ...preference("pref-bob"), userId: BOB });
  session.current = alice;
  session.refreshes = 0;
});

afterEach(() => {
  session.current = undefined;
});

afterAll(async () => {
  vi.useRealTimers();
  await db.close();
});

// A record saved once is at version 1, so the first replacement id ends in ":correction:1".
const savedPreference = (id = "pref-evening") => alice.repos.preferences.get(id);
const savedUser = () => alice.repos.user.get();
const reminders = () => alice.repos.reminders.list();

describe("confirming, declining and removing preferences", () => {
  it("confirms the signed-in user's suggestion and refreshes the page", async () => {
    expect(await actions.confirmPreferenceAction("pref-evening")).toEqual({ status: "saved" });
    expect(await savedPreference()).toMatchObject({ status: "confirmed", version: 2 });
    expect(session.refreshes).toBe(1);
  });

  it("declines a suggestion and removes a confirmed preference", async () => {
    await actions.declinePreferenceAction("pref-evening");
    expect((await savedPreference())?.status).toBe("removed");

    await alice.repos.preferences.save(preference("pref-morning", { status: "confirmed", source: "user-stated" }));
    await actions.removePreferenceAction("pref-morning");
    expect((await savedPreference("pref-morning"))?.status).toBe("removed");
  });

  it("never brings back a removed preference", async () => {
    await actions.removePreferenceAction("pref-evening");
    expect(await actions.confirmPreferenceAction("pref-evening")).toEqual({ status: "error", error: REJECTED });
    expect((await savedPreference())?.status).toBe("removed");
  });
});

describe("correctPreferenceAction", () => {
  const corrected = form({
    description: "Interview practice after dinner",
    scope: "interview practice",
    start: "19:00",
    end: "21:30",
  });

  it("saves the corrected wording as a new confirmed preference and links the old one to it", async () => {
    expect(await actions.correctPreferenceAction("pref-evening", null, corrected)).toEqual({ status: "saved" });

    expect(await savedPreference()).toMatchObject({
      status: "corrected",
      supersededBy: "pref-evening:correction:1",
    });
    expect(await savedPreference("pref-evening:correction:1")).toMatchObject({
      description: "Interview practice after dinner",
      preferredWindow: { start: "19:00", end: "21:30" },
      status: "confirmed",
      source: "user-stated",
    });
  });

  it("refuses a second correction of the same preference", async () => {
    await actions.correctPreferenceAction("pref-evening", null, corrected);
    expect(await actions.correctPreferenceAction("pref-evening", null, corrected)).toEqual({
      status: "error",
      error: REJECTED,
    });
    expect(
      (await alice.repos.preferences.list()).filter((p) => p.id.startsWith("pref-evening:correction")),
    ).toHaveLength(1);
  });

  it("explains a half-filled time window and changes nothing", async () => {
    const outcome = await actions.correctPreferenceAction(
      "pref-evening",
      null,
      form({ description: "Interview practice", scope: "interview practice", start: "19:00" }),
    );
    expect(outcome).toEqual({ status: "error", error: 'Give both times like "19:00", or leave both empty.' });
    expect((await savedPreference())?.status).toBe("tentative");
    expect(session.refreshes).toBe(0);
  });
});

describe("check-ins, quiet hours and pausing", () => {
  const checkInAt = (key: string) => reminders().then((list) => list.find((r) => r.deliveryKey === key));

  it("adds a check-in time and plans its check-in for today", async () => {
    expect(await actions.addCheckInAction(null, form({ time: "10:30" }))).toEqual({ status: "saved" });
    expect((await savedUser())?.checkInTimes).toEqual(["09:00", "10:30", "21:00"]);
    expect(await checkInAt("check-in:2026-12-04T10:30")).toMatchObject({
      id: `${ALICE}:check-in:2026-12-04T10:30`,
      kind: "check-in",
      scheduledFor: "2026-12-04T18:30:00Z",
      status: "pending",
    });
  });

  it("explains a time that is not HH:MM", async () => {
    expect(await actions.addCheckInAction(null, form({ time: "10.30" }))).toEqual({
      status: "error",
      error: 'Use a time like "09:00" or "21:30".',
    });
    expect((await savedUser())?.checkInTimes).toEqual(["09:00", "21:00"]);
  });

  it("removes a check-in time and cancels its pending check-in", async () => {
    await actions.addCheckInAction(null, form({ time: "10:30" }));
    expect(await actions.removeCheckInAction("10:30")).toEqual({ status: "saved" });
    expect((await savedUser())?.checkInTimes).toEqual(["09:00", "21:00"]);
    expect((await checkInAt("check-in:2026-12-04T10:30"))?.status).toBe("canceled");
  });

  it("rejects a malformed time sent straight to the action", async () => {
    expect(await actions.removeCheckInAction("9am")).toEqual({ status: "error", error: INVALID });
    expect(session.refreshes).toBe(0);
  });

  it("sets and clears quiet hours, and explains an empty window", async () => {
    await actions.setQuietHoursAction(null, form({ start: "23:00", end: "06:00" }));
    expect((await savedUser())?.quietHours).toEqual({ start: "23:00", end: "06:00" });

    expect(await actions.setQuietHoursAction(null, form({ start: "23:00", end: "23:00" }))).toEqual({
      status: "error",
      error: "Quiet hours need different start and end times.",
    });

    await actions.clearQuietHoursAction();
    expect((await savedUser())?.quietHours).toBeUndefined();
  });

  it("pauses until a later date, cancels the check-ins before it, and resumes", async () => {
    await actions.addCheckInAction(null, form({ time: "10:30" }));
    expect(await actions.pauseAction(null, form({ until: "2026-12-07" }))).toEqual({ status: "saved" });

    expect((await savedUser())?.remindersPause).toEqual({ until: "2026-12-07T08:00:00Z" });
    expect((await checkInAt("check-in:2026-12-04T10:30"))?.status).toBe("canceled");

    await actions.resumeAction();
    expect((await savedUser())?.remindersPause).toBeUndefined();
    expect((await checkInAt("check-in:2026-12-04T10:30"))?.status).toBe("pending");
  });

  it("pauses with no end date, and explains a date that is not after today", async () => {
    await actions.pauseAction(null, form({ until: "" }));
    expect((await savedUser())?.remindersPause).toEqual({});

    expect(await actions.pauseAction(null, form({ until: "2026-12-03" }))).toEqual({
      status: "error",
      error: "Pick a date after today.",
    });
  });
});

describe("setTaskRemindersAction", () => {
  const taskReminder = () => reminders().then((list) => list.find((r) => r.kind === "task"));

  it("turns reminders on for a task with a block and plans one at the block's start, then off again", async () => {
    expect(await actions.setTaskRemindersAction("task-1", true)).toEqual({ status: "saved" });
    expect((await alice.repos.tasks.get("task-1"))?.remindersEnabled).toBe(true);
    expect(await taskReminder()).toMatchObject({
      taskId: "task-1",
      timeBlockId: block.id,
      scheduledFor: block.start,
      status: "pending",
    });

    await actions.setTaskRemindersAction("task-1", false);
    expect((await alice.repos.tasks.get("task-1"))?.remindersEnabled).toBe(false);
    expect((await taskReminder())?.status).toBe("canceled");
  });

  it("rejects arguments of the wrong type", async () => {
    expect(await actions.setTaskRemindersAction("task-1", "yes" as unknown as boolean)).toEqual({
      status: "error",
      error: INVALID,
    });
    expect((await alice.repos.tasks.get("task-1"))?.remindersEnabled).toBe(false);
  });
});

describe("preferences actions: sign-in and ownership", () => {
  it("asks a signed-out visitor to sign in and changes nothing", async () => {
    session.current = undefined;
    expect(await actions.confirmPreferenceAction("pref-evening")).toEqual({
      status: "error",
      error: "Please sign in again.",
    });
    expect(await actions.addCheckInAction(null, form({ time: "10:30" }))).toEqual({
      status: "error",
      error: "Please sign in again.",
    });
    expect((await savedPreference())?.status).toBe("tentative");
    expect((await savedUser())?.checkInTimes).toEqual(["09:00", "21:00"]);
    expect(session.refreshes).toBe(0);
  });

  it("never reaches another user's preference, even with its id", async () => {
    expect(await actions.confirmPreferenceAction("pref-bob")).toEqual({ status: "error", error: REJECTED });
    expect(
      await actions.correctPreferenceAction(
        "pref-bob",
        null,
        form({ description: "Mine now", scope: "interview practice" }),
      ),
    ).toEqual({ status: "error", error: REJECTED });
    expect(await bob.repos.preferences.get("pref-bob")).toMatchObject({ status: "tentative", version: 1 });
  });

  it("never turns on reminders for another user's task", async () => {
    await bob.repos.tasks.save({ ...task, id: "task-bob", userId: BOB });
    expect(await actions.setTaskRemindersAction("task-bob", true)).toEqual({
      status: "error",
      error: "Not saved, please try again.",
    });
    expect((await bob.repos.tasks.get("task-bob"))?.remindersEnabled).toBe(false);
  });

  it("changes only the signed-in user's settings", async () => {
    await actions.addCheckInAction(null, form({ time: "10:30" }));
    await actions.setQuietHoursAction(null, form({ start: "23:00", end: "06:00" }));
    const other = await bob.repos.user.get();
    expect(other?.checkInTimes).toEqual(["09:00", "21:00"]);
    expect(other?.quietHours).toEqual({ start: "22:00", end: "07:00" });
    expect(await bob.repos.reminders.list()).toEqual([]);
  });

  it("rejects an id that is not a short string", async () => {
    expect(await actions.removePreferenceAction(42 as unknown as string)).toEqual({ status: "error", error: INVALID });
    expect(await actions.confirmPreferenceAction("x".repeat(201))).toEqual({ status: "error", error: INVALID });
    expect(session.refreshes).toBe(0);
  });
});
