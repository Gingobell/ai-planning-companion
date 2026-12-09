import type { MovedInterval } from "@/domain/schedule/move-block";

export interface CommitmentTimes {
  date: string;
  start: string;
  end: string;
}

export function commitmentInterval(times: CommitmentTimes, timeZone: string, now: string): MovedInterval {
  void times;
  void timeZone;
  void now;
  throw new Error("not implemented");
}
