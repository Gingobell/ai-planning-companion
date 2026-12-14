import type { Id } from "@/domain/records";
import { commitmentInterval } from "@/domain/schedule/commitment-interval";
import type { ApplyContext, ApplyResult } from "@/server/preferences/apply";

// Adding and removing fixed commitments on Today and Week (#104; the chat side is #114). A commitment is a fact the
// user states, so it is saved as given; blocks are never proposed over it. Reads and writes go through the
// signed-in user's scoped repositories only.

export interface NewCommitment {
  // Made by the page per click, so a retry saves once.
  id: Id;
  title: string;
  date: string;
  start: string;
  end: string;
}

const saved: ApplyResult = { status: "saved" };
const error = (message: string): ApplyResult => ({ status: "error", error: message });
const NOT_SAVED = "Not saved, please try again.";
const NOT_FOUND = "This commitment was not found. Reload the page and try again.";
const CHANGED = "This was changed since you opened it. Reload to see the latest version and try again.";

export async function addCommitment(context: ApplyContext, input: NewCommitment): Promise<ApplyResult> {
  const { repos, userId, now } = context;
  if ((await repos.fixedCommitments.get(input.id)) !== undefined) return saved;
  const timeZone = (await repos.user.get())?.timeZone ?? "UTC";
  const interval = commitmentInterval(input, timeZone, now);
  if (interval.kind === "invalid") return error(interval.reason);
  const title = input.title.trim();
  const result = await repos.fixedCommitments.save({
    id: input.id,
    userId,
    version: 0,
    start: interval.start,
    end: interval.end,
    ...(title === "" ? {} : { title }),
  });
  return result.kind === "saved" ? saved : error(NOT_SAVED);
}

export async function removeCommitment(
  context: ApplyContext,
  shown: { id: Id; version: number },
): Promise<ApplyResult> {
  const commitment = await context.repos.fixedCommitments.get(shown.id);
  if (commitment === undefined) return error(NOT_FOUND);
  if (commitment.version !== shown.version) return error(CHANGED);
  return (await context.repos.fixedCommitments.remove(shown.id, shown.version)) ? saved : error(CHANGED);
}
