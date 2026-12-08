import type { AskedQuestion, ProposedBlock } from "@/components/chat/question-answers";
import type { Message, OpenQuestion, Task, TimeBlock } from "@/domain/records";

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
  void input;
  throw new Error("not implemented");
}
