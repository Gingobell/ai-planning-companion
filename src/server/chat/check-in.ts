import { Temporal } from "temporal-polyfill";
import { z } from "zod";
import type { Id } from "@/domain/records";
import type { ScopedRepositories } from "@/data/scoped-repositories";
import { generateValidated, type LanguageModel } from "@/llm/language-model";
import { describeTime } from "@/server/chat/capture-message";
import type { DeliveredReminder } from "@/server/reminders/deliver";
import { loadSchedule } from "@/server/schedule/load";

// The chat side of daily check-ins (#23 R7, R8; plan: docs/plans/check-in-chat.md). Delivery itself is in
// src/server/reminders/: a check-in it delivers adds one message to today's chat, and the user's next message
// that day marks the check-in answered. An unanswered check-in only stays unanswered (PRD Section 6).

export interface CheckInContext {
  repos: ScopedRepositories;
  userId: Id;
  now: string;
  timeZone: string;
  model?: LanguageModel;
}

// One of today's planned blocks as the check-in names it, such as { task: "Lab 5", when: "8:00 AM to 9:00 AM" }.
export interface CheckInBlock {
  task: string;
  when: string;
}

export const checkInSchema = z.object({
  message: z.string().min(1).max(1200).describe("The whole check-in message shown to the user"),
});

export function checkInSystemPrompt(): string {
  return [
    "You write a planning assistant's short daily check-in message. The prompt lists today's planned time blocks in",
    "order, each with its task title and local time. Name each block in that order, keeping titles and times as",
    "given; when there are none, say nothing is planned for today. Then invite the user to share their progress,",
    "anything that is hard, or changes to the plan. Add no other facts, never say anything was done or changed,",
    "ask nothing else, and use no markdown.",
  ].join(" ");
}

const INVITE = "How is it going? Tell me about your progress, anything that is hard, or changes to the plan.";

// Used when the model cannot word the check-in; built from the same facts the model gets.
export function templateCheckIn(blocks: CheckInBlock[]): string {
  if (blocks.length === 0) return `Daily check-in. Nothing is planned for today. ${INVITE}`;
  const plan = blocks.map(({ task, when }) => `"${task}" ${when}`).join("; ");
  return `Daily check-in. Today's plan: ${plan}. ${INVITE}`;
}

const localDate = (at: string, timeZone: string) =>
  Temporal.Instant.from(at).toZonedDateTimeISO(timeZone).toPlainDate().toString();

// Today's accepted blocks in the user's time zone, earliest first, with titles and local times only
// (CLAUDE.md: send the model only what the request needs).
async function todaysBlocks(repos: ScopedRepositories, today: string, timeZone: string): Promise<CheckInBlock[]> {
  const day = Temporal.PlainDate.from(today);
  const start = day.toZonedDateTime({ timeZone }).toInstant().toString();
  const end = day.add({ days: 1 }).toZonedDateTime({ timeZone }).toInstant().toString();
  const items = await loadSchedule(repos, { start, end });
  return items
    .filter((item) => item.kind === "task")
    .sort((a, b) => Temporal.Instant.compare(a.start, b.start) || a.id.localeCompare(b.id))
    .map((item) => ({
      task: item.title,
      when: `${describeTime(item.start, timeZone)} to ${describeTime(item.end, timeZone)}`,
    }));
}

async function wordCheckIn(model: LanguageModel | undefined, blocks: CheckInBlock[]): Promise<string> {
  if (model === undefined) return templateCheckIn(blocks);
  const worded = await generateValidated(
    model,
    { system: checkInSystemPrompt(), prompt: JSON.stringify({ blocks }) },
    checkInSchema,
  );
  const message = worded.kind === "ok" ? worded.value.message.trim() : "";
  return message === "" ? templateCheckIn(blocks) : message;
}

export const checkInMessageId = (reminderId: Id): Id => `${reminderId}:message`;

// Posts the check-in to today's chat. Returns whether a message was added now: a check-in from an earlier day
// adds none, since earlier chats are not continued, and a retry or a second tab finds the message already there.
export async function postCheckInMessage(
  context: CheckInContext,
  checkIn: { id: Id; scheduledFor: string },
): Promise<boolean> {
  const { repos, userId, now, timeZone } = context;
  const today = localDate(now, timeZone);
  if (localDate(checkIn.scheduledFor, timeZone) !== today) return false;
  const id = checkInMessageId(checkIn.id);
  // Checked first so a retry does not call the model again; the save below still refuses a duplicate.
  if ((await repos.messages.get(id)) !== undefined) return false;
  const text = await wordCheckIn(context.model, await todaysBlocks(repos, today, timeZone));
  const saved = await repos.messages.save({
    id,
    userId,
    version: 0,
    chatDate: today,
    role: "assistant",
    text,
    createdAt: now,
  });
  return saved.kind === "saved";
}

// The check-ins one delivery returned, posted to the chat. The model is asked for only when there is one.
export async function postDeliveredCheckIns(
  context: Omit<CheckInContext, "timeZone" | "model">,
  delivered: DeliveredReminder[],
  languageModel: () => LanguageModel | undefined,
): Promise<boolean> {
  const checkIns = delivered.filter((entry) => entry.kind === "check-in");
  if (checkIns.length === 0) return false;
  const timeZone = (await context.repos.user.get())?.timeZone ?? "UTC";
  const model = languageModel();
  let posted = false;
  for (const checkIn of checkIns) {
    if (await postCheckInMessage({ ...context, timeZone, ...(model === undefined ? {} : { model }) }, checkIn)) {
      posted = true;
    }
  }
  return posted;
}

// The user's message answers the check-ins delivered earlier that chat day (#23 R8). The first answer time is
// kept; a save that conflicts means another message marked it first. Returns how many this message answered.
export async function markCheckInsAnswered(context: Omit<CheckInContext, "userId" | "model">): Promise<number> {
  const { repos, now, timeZone } = context;
  const today = localDate(now, timeZone);
  const answered = (await repos.reminders.list()).filter(
    (reminder) =>
      reminder.kind === "check-in" &&
      reminder.status === "delivered" &&
      reminder.answeredAt === undefined &&
      Temporal.Instant.compare(Temporal.Instant.from(reminder.scheduledFor), Temporal.Instant.from(now)) <= 0 &&
      localDate(reminder.scheduledFor, timeZone) === today,
  );
  const saved = await Promise.all(answered.map((reminder) => repos.reminders.save({ ...reminder, answeredAt: now })));
  return saved.filter((result) => result.kind === "saved").length;
}
