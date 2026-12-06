import { beforeEach, describe, expect, it } from "vitest";
import type { Preference, Task, User } from "@/domain/records";
import { createMemoryStore } from "@/data/memory/repositories";
import { scopeToUser, type ScopedRepositories } from "@/data/scoped-repositories";
import { addCheckInTime, setQuietHours } from "@/domain/reminders/reminder-settings";
import {
  changePreference,
  changeSettings,
  correctStoredPreference,
  setTaskReminders,
  visiblePreferences,
  type ApplyContext,
} from "@/server/preferences/apply";

const USER = "user-1";
// 08:00 on Tuesday, December 1, 2026 in Los Angeles.
const NOW = "2026-12-01T16:00:00Z";

const settings: User = {
  id: USER,
  version: 0,
  timeZone: "America/Los_Angeles",
  availability: {},
  checkInTimes: [],
};

function preference(id: string, status: Preference["status"]): Preference {
  return {
    id,
    userId: USER,
    version: 0,
    description: "Interview practice in the evening",
    scope: "interview practice",
    preferredWindow: { start: "19:00", end: "21:00" },
    status,
    source: status === "tentative" ? "confirmed-inference" : "user-stated",
  };
}

const task: Task = {
  id: "task-1",
  userId: USER,
  version: 0,
  title: "Practice interview answers",
  category: "Career",
  priority: "high",
  status: "not-started",
  remindersEnabled: false,
  acceptance: "accepted",
};

let repos: ScopedRepositories;
let context: ApplyContext;

beforeEach(async () => {
  const store = createMemoryStore();
  repos = scopeToUser(store.repos, USER);
  context = { repos, userId: USER, now: NOW };
  await repos.user.save(settings);
});

describe("preference actions", () => {
  it("confirms a suggestion and declines another", async () => {
    await repos.preferences.save(preference("p1", "tentative"));
    await repos.preferences.save({ ...preference("p2", "tentative"), description: "Reading after lunch" });
    expect(await changePreference(context, "p1", "confirm")).toEqual({ status: "saved" });
    expect(await changePreference(context, "p2", "decline")).toEqual({ status: "saved" });
    expect((await repos.preferences.get("p1"))?.status).toBe("confirmed");
    expect((await repos.preferences.get("p2"))?.status).toBe("removed");
  });

  it("will not confirm a removed preference, for example from a stale page", async () => {
    await repos.preferences.save(preference("p1", "removed"));
    expect(await changePreference(context, "p1", "confirm")).toMatchObject({ status: "error" });
    expect((await repos.preferences.get("p1"))?.status).toBe("removed");
  });

  it("corrects a preference: the old one points at a confirmed replacement", async () => {
    await repos.preferences.save(preference("p1", "confirmed"));
    const wording = {
      description: "Interview practice in the morning",
      scope: "interview practice",
      preferredWindow: { start: "08:00", end: "10:00" },
    };
    expect(await correctStoredPreference(context, "p1", wording)).toEqual({ status: "saved" });
    const replacementId = "p1:correction:1";
    expect(await repos.preferences.get("p1")).toMatchObject({ status: "corrected", supersededBy: replacementId });
    expect(await repos.preferences.get(replacementId)).toMatchObject({
      ...wording,
      status: "confirmed",
      source: "user-stated",
    });
  });

  it("saves only one replacement when the same correction is sent twice at once", async () => {
    await repos.preferences.save(preference("p1", "confirmed"));
    const wording = { description: "Interview practice in the morning", scope: "interview practice" };
    const results = await Promise.all([
      correctStoredPreference(context, "p1", wording),
      correctStoredPreference(context, "p1", wording),
    ]);
    expect(results.filter((result) => result.status === "saved")).toHaveLength(1);
    const confirmed = (await repos.preferences.list()).filter((p) => p.status === "confirmed");
    expect(confirmed.map((p) => p.id)).toEqual(["p1:correction:1"]);
  });

  it("removes the replacement again when marking the old preference fails, so nothing is half saved", async () => {
    await repos.preferences.save(preference("p1", "confirmed"));
    const failOld: ScopedRepositories = {
      ...repos,
      preferences: {
        ...repos.preferences,
        save: async (record) => (record.id === "p1" ? { kind: "not-found" } : repos.preferences.save(record)),
      },
    };
    const wording = { description: "Interview practice in the morning", scope: "interview practice" };
    expect(await correctStoredPreference({ ...context, repos: failOld }, "p1", wording)).toMatchObject({
      status: "error",
    });
    expect((await repos.preferences.list()).map((p) => `${p.id}:${p.status}`)).toEqual(["p1:confirmed"]);
  });

  it("shows confirmed preferences and suggestions, never corrected or removed ones", () => {
    const all = [
      preference("c", "confirmed"),
      preference("t", "tentative"),
      preference("x", "corrected"),
      preference("r", "removed"),
    ];
    const visible = visiblePreferences(all);
    expect(visible.confirmed.map((p) => p.id)).toEqual(["c"]);
    expect(visible.suggested.map((p) => p.id)).toEqual(["t"]);
  });
});

describe("settings actions", () => {
  it("adds a check-in time and plans its check-ins", async () => {
    expect(await changeSettings(context, (user) => addCheckInTime(user, "21:00"))).toEqual({ status: "saved" });
    expect((await repos.user.get())?.checkInTimes).toEqual(["21:00"]);
    const keys = (await repos.reminders.list()).map((reminder) => reminder.deliveryKey);
    expect(keys).toContain("check-in:2026-12-01T21:00");
  });

  it("cancels a pending check-in that new quiet hours cover", async () => {
    await changeSettings(context, (user) => addCheckInTime(user, "21:00"));
    await changeSettings(context, (user) => setQuietHours(user, { start: "20:00", end: "08:00" }));
    const evening = (await repos.reminders.list()).filter((r) => r.deliveryKey.endsWith("T21:00"));
    expect(evening.length).toBeGreaterThan(0);
    expect(evening.every((reminder) => reminder.status === "canceled")).toBe(true);
  });

  it("keeps the saved settings when the input is invalid", async () => {
    expect(await changeSettings(context, (user) => addCheckInTime(user, "9pm"))).toEqual({
      status: "error",
      error: 'Use a time like "09:00" or "21:30".',
    });
    expect((await repos.user.get())?.checkInTimes).toEqual([]);
  });
});

describe("task reminders", () => {
  it("switching a task off cancels its pending reminder", async () => {
    await repos.tasks.save(task);
    await repos.timeBlocks.save({
      id: "block-1",
      userId: USER,
      version: 0,
      taskId: "task-1",
      // 19:00 to 20:00 local on December 1.
      start: "2026-12-02T03:00:00Z",
      end: "2026-12-02T04:00:00Z",
      status: "accepted",
    });

    expect(await setTaskReminders(context, "task-1", true)).toEqual({ status: "saved" });
    expect((await repos.reminders.list()).map((r) => r.status)).toEqual(["pending"]);

    expect(await setTaskReminders(context, "task-1", false)).toEqual({ status: "saved" });
    expect((await repos.tasks.get("task-1"))?.remindersEnabled).toBe(false);
    expect((await repos.reminders.list()).map((r) => r.status)).toEqual(["canceled"]);
  });

  // The canceled reminder keeps its id, so the same reminder wanted again must be brought back, not created
  // (found by Jingyi on #80: a block moved away and back lost its reminder).
  it("switching a task back on brings its canceled reminder back", async () => {
    await repos.tasks.save(task);
    await repos.timeBlocks.save({
      id: "block-1",
      userId: USER,
      version: 0,
      taskId: "task-1",
      start: "2026-12-02T03:00:00Z",
      end: "2026-12-02T04:00:00Z",
      status: "accepted",
    });

    await setTaskReminders(context, "task-1", true);
    await setTaskReminders(context, "task-1", false);
    expect(await setTaskReminders(context, "task-1", true)).toEqual({ status: "saved" });
    expect((await repos.reminders.list()).map((r) => r.status)).toEqual(["pending"]);
  });
});
