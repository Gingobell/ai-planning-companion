import { Temporal } from "temporal-polyfill";
import { localDeadlineToInstant } from "@/domain/capture/plan-capture";
import type { FixedCommitment, Id } from "@/domain/records";

// A one-time fixed commitment as the model read it from the message: a date with local start and end times.
export interface ExtractedCommitment {
  title: string;
  localDate: string;
  start: string;
  end: string;
}

export interface CommitmentContext {
  userId: Id;
  messageId: Id;
  timeZone: string;
  now: string;
  maxTitleLength: number;
}

// At most this many commitments are saved from one message, so a long model answer cannot flood the plan.
export const MAX_COMMITMENTS_PER_MESSAGE = 10;

export const commitmentId = (messageId: Id, index: number): Id => `${messageId}:commitment:${index}`;

const before = (a: string, b: string) => Temporal.Instant.compare(a, b) < 0;

// A commitment the user states is a fact, saved as the user said it (PRD Section 3: commitments can be entered
// through chat). The same date checks as deadlines apply, so a time that does not exist or lies more than ten years
// ahead is dropped; one that has already ended blocks nothing and is dropped too. The id comes from the message and
// the commitment's position, so a retry saves nothing twice.
export function statedCommitments(extracted: ExtractedCommitment[], context: CommitmentContext): FixedCommitment[] {
  const { userId, messageId, timeZone, now, maxTitleLength } = context;
  return extracted.slice(0, MAX_COMMITMENTS_PER_MESSAGE).flatMap((commitment, index): FixedCommitment[] => {
    const at = (localTime: string) =>
      localDeadlineToInstant({ localDate: commitment.localDate, localTime }, timeZone, now);
    const start = at(commitment.start);
    const end = at(commitment.end);
    if (start === undefined || end === undefined || !before(start, end) || !before(now, end)) return [];
    const title = commitment.title.trim().slice(0, maxTitleLength);
    return [{ id: commitmentId(messageId, index), userId, version: 0, start, end, ...(title === "" ? {} : { title }) }];
  });
}
