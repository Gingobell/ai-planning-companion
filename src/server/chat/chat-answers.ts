import type { AskedQuestion, ProposedBlock } from "@/components/chat/question-answers";
import type { Message, OpenQuestion, Task, TimeBlock } from "@/domain/records";
import { intervalMinutes } from "@/domain/scheduling/next-steps";
import { describeBlock, describeDeadline, describeMinutes, describePreference } from "@/server/chat/capture-message";

// What the end of today's chat offers to answer (#22): the open questions the latest reply asked, the open
// questions left from earlier replies or days, and the time blocks waiting for Accept.
export interface ChatAnswers {
  asked: AskedQuestion[];
  earlier: AskedQuestion[];
  blocks: ProposedBlock[];
}

// At most this many earlier questions show at once, so the assistant asks only a few at a time (PRD US-01).
export const EARLIER_LIMIT = 3;

export function chatAnswers(input: {
  messages: Message[];
  questions: OpenQuestion[];
  tasks: Task[];
  timeBlocks: TimeBlock[];
  timeZone: string;
}): ChatAnswers {
  const { messages, questions, tasks, timeBlocks, timeZone } = input;
  const titleOf = (taskId: string | undefined) => tasks.find((task) => task.id === taskId)?.title ?? "";
  const latest = messages.at(-1);
  const latestReply = latest?.role === "assistant" ? latest.id : undefined;
  // Where a question was asked in today's chat; one asked on an earlier day is older than all of them (-1).
  const askedAt = (question: OpenQuestion) => messages.findIndex((message) => message.id === question.askedIn);

  const open = questions.filter((question) => question.status === "open");
  const asked = open.filter((question) => latestReply !== undefined && question.askedIn === latestReply);
  const earlier = open
    .filter((question) => !asked.includes(question))
    .sort((a, b) => askedAt(a) - askedAt(b) || a.id.localeCompare(b.id))
    .slice(0, EARLIER_LIMIT);

  const shown = (question: OpenQuestion): AskedQuestion => {
    const proposed =
      question.proposedDeadline !== undefined
        ? describeDeadline(question.proposedDeadline, timeZone)
        : question.proposedMinutes !== undefined
          ? describeMinutes(question.proposedMinutes)
          : undefined;
    return {
      id: question.id,
      topic: question.topic,
      taskTitle: titleOf(question.taskId),
      ...(proposed === undefined ? {} : { proposed }),
      ...(question.answerOptions === undefined ? {} : { options: question.answerOptions }),
      ...(question.proposedPreference === undefined
        ? {}
        : { proposal: describePreference(question.proposedPreference) }),
    };
  };

  const blocks = timeBlocks
    .filter((block) => block.status === "proposed")
    .map((block): ProposedBlock => {
      // A block shorter than the task's estimate is the shorter session offered when the whole task does not fit.
      const needed = tasks.find((task) => task.id === block.taskId)?.estimatedMinutes;
      const minutes = intervalMinutes(block);
      return {
        id: block.id,
        start: block.start,
        taskTitle: titleOf(block.taskId),
        when: describeBlock(block, timeZone),
        ...(needed === undefined || minutes >= needed
          ? {}
          : { shorterSession: `${describeMinutes(minutes)} of ${describeMinutes(needed)}` }),
      };
    });

  return { asked: asked.map(shown), earlier: earlier.map(shown), blocks };
}
