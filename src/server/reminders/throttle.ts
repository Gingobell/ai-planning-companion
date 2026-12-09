import { Temporal } from "temporal-polyfill";
import type { Id } from "@/domain/records";

export interface CheckThrottle {
  allow(userId: Id, now: string): boolean;
}

// Remembers when each user's reminders were last checked, so several open tabs or a retry do not replan and
// read the database more than once per interval (#95). It lives in one server instance's memory, so a check on
// another instance can still run: it limits load, it is not a security boundary.
export function createCheckThrottle(seconds: number): CheckThrottle {
  const lastCheck = new Map<Id, Temporal.Instant>();
  return {
    allow(userId, now) {
      const at = Temporal.Instant.from(now);
      const last = lastCheck.get(userId);
      if (last !== undefined && Temporal.Instant.compare(at, last.add({ seconds })) < 0) return false;
      lastCheck.set(userId, at);
      return true;
    },
  };
}
