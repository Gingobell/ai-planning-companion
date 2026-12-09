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

export function statedCommitments(extracted: ExtractedCommitment[], context: CommitmentContext): FixedCommitment[] {
  void extracted;
  void context;
  throw new Error("not implemented");
}
