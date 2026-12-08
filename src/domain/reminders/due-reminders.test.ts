import { describe, expect, it } from "vitest";
import type { Reminder, User } from "@/domain/records";
import { dueReminders } from "@/domain/reminders/due-reminders";

// 09:00 on Tuesday, December 8, 2026 in Los Angeles.
const NOW = "2026-12-08T17:00:00Z";

const user: User = {
  id: "user-1",
  version: 1,
  timeZone: "America/Los_Angeles",
  availability: {},
  checkInTimes: ["09:00"],
};

function reminder(id: string, scheduledFor: string, overrides: Partial<Reminder> = {}): Reminder {
  return {
    id,
    userId: "user-1",
    version: 1,
    kind: "check-in",
    scheduledFor,
    deliveryKey: `check-in:${id}`,
    status: "pending",
    ...overrides,
  };
}

const ids = (due: { reminder: Reminder }[]) => due.map((entry) => entry.reminder.id);

describe("dueReminders (R1)", () => {
  it("returns pending reminders at or before now, oldest first, and nothing later", () => {
    const reminders = [
      reminder("on-time", NOW),
      reminder("earlier", "2026-12-08T16:55:00Z"),
      reminder("later", "2026-12-08T17:01:00Z"),
    ];
    expect(ids(dueReminders({ now: NOW, user, reminders }))).toEqual(["earlier", "on-time"]);
  });

  it("skips reminders already delivered or canceled", () => {
    const reminders = [
      reminder("delivered", NOW, { status: "delivered" }),
      reminder("canceled", NOW, { status: "canceled" }),
    ];
    expect(dueReminders({ now: NOW, user, reminders })).toEqual([]);
  });

  it("holds every reminder while reminders are paused, and releases them after the pause ends", () => {
    const reminders = [reminder("due", NOW)];
    expect(dueReminders({ now: NOW, user: { ...user, remindersPause: {} }, reminders })).toEqual([]);
    const until = { remindersPause: { until: "2026-12-09T08:00:00Z" } };
    expect(dueReminders({ now: NOW, user: { ...user, ...until }, reminders })).toEqual([]);
    const ended = { remindersPause: { until: "2026-12-08T16:00:00Z" } };
    expect(ids(dueReminders({ now: NOW, user: { ...user, ...ended }, reminders }))).toEqual(["due"]);
  });
});

describe("notifications (R3)", () => {
  it("notifies a reminder up to 15 minutes late and lists an older one quietly", () => {
    const reminders = [
      reminder("fifteen", "2026-12-08T16:45:00Z"),
      reminder("sixteen", "2026-12-08T16:44:00Z"),
      reminder("on-time", NOW),
    ];
    const due = dueReminders({ now: NOW, user, reminders });
    expect(due.map((entry) => [entry.reminder.id, entry.notify])).toEqual([
      ["sixteen", false],
      ["fifteen", true],
      ["on-time", true],
    ]);
  });

  it("lists a due reminder quietly when now is inside quiet hours", () => {
    const quiet = { ...user, quietHours: { start: "08:30", end: "10:00" } };
    expect(dueReminders({ now: NOW, user: quiet, reminders: [reminder("due", NOW)] })).toEqual([
      { reminder: reminder("due", NOW), notify: false },
    ]);
  });
});
