import type { Id } from "@/domain/records";

export interface CheckThrottle {
  allow(userId: Id, now: string): boolean;
}

export function createCheckThrottle(seconds: number): CheckThrottle {
  void seconds;
  return {
    allow(userId, now) {
      void userId;
      void now;
      throw new Error("not implemented");
    },
  };
}
