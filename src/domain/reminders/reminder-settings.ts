import { Temporal } from "temporal-polyfill";
import type { LocalWindow, User } from "@/domain/records";

// Changes the user makes to check-ins, quiet hours and pausing (PRD US-04). Each returns a result: the
// changed user, the same user when nothing changes, or why the input was not accepted.
export type SettingsResult =
  | { kind: "updated"; user: User }
  | { kind: "unchanged"; user: User }
  | { kind: "invalid"; reason: "bad-time" | "empty-window" | "bad-date" | "not-in-future" };

const LOCAL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isLocalTime = (value: string): boolean => LOCAL_TIME.test(value);

const updated = (user: User): SettingsResult => ({ kind: "updated", user });

export function addCheckInTime(user: User, time: string): SettingsResult {
  if (!isLocalTime(time)) return { kind: "invalid", reason: "bad-time" };
  if (user.checkInTimes.includes(time)) return { kind: "unchanged", user };
  return updated({ ...user, checkInTimes: [...user.checkInTimes, time].sort() });
}

export function removeCheckInTime(user: User, time: string): SettingsResult {
  if (!user.checkInTimes.includes(time)) return { kind: "unchanged", user };
  return updated({ ...user, checkInTimes: user.checkInTimes.filter((existing) => existing !== time) });
}

// A window may cross midnight (22:00 to 07:00); one that starts and ends at the same time is empty.
export function setQuietHours(user: User, window: LocalWindow | undefined): SettingsResult {
  if (window === undefined) {
    if (user.quietHours === undefined) return { kind: "unchanged", user };
    const { quietHours, ...rest } = user;
    void quietHours;
    return updated(rest);
  }
  if (!isLocalTime(window.start) || !isLocalTime(window.end)) return { kind: "invalid", reason: "bad-time" };
  if (window.start === window.end) return { kind: "invalid", reason: "empty-window" };
  return updated({ ...user, quietHours: { start: window.start, end: window.end } });
}

// Pauses until the start of a local date ("YYYY-MM-DD") in the user's time zone, or with no end until the
// user resumes. A pause must end in the future.
export function pauseReminders(user: User, untilDate: string | undefined, now: string): SettingsResult {
  if (untilDate === undefined) return updated({ ...user, remindersPause: {} });
  let until: Temporal.Instant;
  try {
    until = Temporal.PlainDate.from(untilDate, { overflow: "reject" }).toZonedDateTime(user.timeZone).toInstant();
  } catch {
    return { kind: "invalid", reason: "bad-date" };
  }
  if (Temporal.Instant.compare(until, Temporal.Instant.from(now)) <= 0) {
    return { kind: "invalid", reason: "not-in-future" };
  }
  return updated({ ...user, remindersPause: { until: until.toString() } });
}

export function resumeReminders(user: User): SettingsResult {
  if (user.remindersPause === undefined) return { kind: "unchanged", user };
  const { remindersPause, ...rest } = user;
  void remindersPause;
  return updated(rest);
}
