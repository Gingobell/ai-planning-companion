import { Temporal } from "temporal-polyfill";
import { describe, expect, it } from "vitest";
import { createCheckThrottle } from "@/server/reminders/throttle";

const AT = "2026-12-08T17:00:00Z";
const later = (seconds: number) => Temporal.Instant.from(AT).add({ seconds }).toString();

describe("createCheckThrottle", () => {
  it("allows the first check for a user", () => {
    const throttle = createCheckThrottle(30);
    expect(throttle.allow("user-1", AT)).toBe(true);
  });

  it("skips a second check within 30 seconds, from another tab or a retry", () => {
    const throttle = createCheckThrottle(30);
    throttle.allow("user-1", AT);
    expect(throttle.allow("user-1", later(1))).toBe(false);
    expect(throttle.allow("user-1", later(29))).toBe(false);
  });

  it("allows the next check once 30 seconds have passed", () => {
    const throttle = createCheckThrottle(30);
    throttle.allow("user-1", AT);
    expect(throttle.allow("user-1", later(30))).toBe(true);
    expect(throttle.allow("user-1", later(31))).toBe(false);
  });

  it("counts each user separately", () => {
    const throttle = createCheckThrottle(30);
    throttle.allow("user-1", AT);
    expect(throttle.allow("user-2", later(1))).toBe(true);
  });

  it("does not count a skipped check as the last one", () => {
    const throttle = createCheckThrottle(30);
    throttle.allow("user-1", AT);
    throttle.allow("user-1", later(20));
    expect(throttle.allow("user-1", later(35))).toBe(true);
  });
});
