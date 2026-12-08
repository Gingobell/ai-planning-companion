import { z } from "zod";
import type { Id } from "@/domain/records";
import type { ScopedRepositories } from "@/data/scoped-repositories";
import type { LanguageModel } from "@/llm/language-model";

// Stub for the tests of #23 R7 and R8; no logic yet.

export interface CheckInContext {
  repos: ScopedRepositories;
  userId: Id;
  now: string;
  timeZone: string;
  model?: LanguageModel;
}

export interface CheckInBlock {
  task: string;
  when: string;
}

export const checkInSchema = z.object({ message: z.string().min(1).max(1200) });

export function checkInSystemPrompt(): string {
  return "";
}

export function templateCheckIn(blocks: CheckInBlock[]): string {
  void blocks;
  throw new Error("not implemented");
}

export async function postCheckInMessage(
  context: CheckInContext,
  checkIn: { id: Id; scheduledFor: string },
): Promise<boolean> {
  void context;
  void checkIn;
  throw new Error("not implemented");
}

export async function markCheckInsAnswered(context: Omit<CheckInContext, "userId" | "model">): Promise<void> {
  void context;
}
