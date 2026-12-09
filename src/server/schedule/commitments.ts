import type { Id } from "@/domain/records";
import type { ApplyContext, ApplyResult } from "@/server/preferences/apply";

export interface NewCommitment {
  // Made by the page per click, so a retry saves once.
  id: Id;
  title: string;
  date: string;
  start: string;
  end: string;
}

export async function addCommitment(context: ApplyContext, input: NewCommitment): Promise<ApplyResult> {
  void context;
  void input;
  throw new Error("not implemented");
}

export async function removeCommitment(context: ApplyContext, shown: { id: Id; version: number }): Promise<ApplyResult> {
  void context;
  void shown;
  throw new Error("not implemented");
}
