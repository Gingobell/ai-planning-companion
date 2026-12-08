import { describe, expect, it } from "vitest";
import {
  applyDifficultyAnswers,
  difficultyQuestions,
  listedTasks,
  MAX_LISTED_TASKS,
  type DifficultyAnswerContext,
  type DifficultyQuestionContext,
} from "@/domain/clarification/difficulty-question";
import type { OpenQuestion, Task } from "@/domain/records";

const NOW = "2026-12-08T18:00:00Z";

const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id,
  userId: "alice",
  version: 1,
  title: `Task ${id}`,
  category: "Career",
  priority: "high",
  status: "not-started",
  remindersEnabled: false,
  acceptance: "accepted",
  ...extra,
});

const RESUME = task("task-resume", { title: "Update my resume", goalId: "goal-intern" });
const ESSAY = task("task-essay", { title: "Write the essay", category: "School" });

const question = (id: string, extra: Partial<OpenQuestion> = {}): OpenQuestion => ({
  id,
  userId: "alice",
  version: 1,
  taskId: RESUME.id,
  topic: "difficulty",
  question: 'What makes "Update my resume" hard right now?',
  status: "open",
  ...extra,
});

describe("listedTasks (#19)", () => {
  it("H4: lists only accepted tasks that are not finished, in id order", () => {
    const tasks = [
      task("c"),
      task("a"),
      task("done", { status: "completed" }),
      task("dropped", { status: "canceled" }),
      task("suggested", { acceptance: "proposed" }),
      task("b", { status: "blocked" }),
    ];
    expect(listedTasks(tasks).map((t) => t.id)).toEqual(["a", "b", "c"]);
  });

  it("H4: lists at most 30 tasks", () => {
    const many = Array.from({ length: MAX_LISTED_TASKS + 5 }, (_, i) => task(`t-${String(i).padStart(2, "0")}`));
    expect(listedTasks(many)).toHaveLength(MAX_LISTED_TASKS);
  });
});

describe("difficultyQuestions (#19)", () => {
  const context = (extra: Partial<DifficultyQuestionContext> = {}): DifficultyQuestionContext => ({
    userId: "alice",
    messageId: "msg-1",
    listed: [ESSAY, RESUME],
    questions: [],
    ...extra,
  });

  it("H1: a stuck task gets one difficulty question and nothing else", () => {
    expect(difficultyQuestions([{ taskIndex: 1 }], context())).toEqual([
      {
        id: "msg-1:difficulty:0",
        userId: "alice",
        version: 0,
        taskId: RESUME.id,
        topic: "difficulty",
        question: "",
        status: "open",
      },
    ]);
  });

  it("H4: a number that points at no listed task is dropped", () => {
    expect(difficultyQuestions([{ taskIndex: 2 }, { taskIndex: -1 }], context())).toEqual([]);
  });

  it("H1: a task with an open difficulty question, or named twice, is asked about once", () => {
    const open = question("msg-0:difficulty:0");
    expect(difficultyQuestions([{ taskIndex: 1 }], context({ questions: [open] }))).toEqual([]);
    expect(difficultyQuestions([{ taskIndex: 0 }, { taskIndex: 0 }], context()).map((q) => q.taskId)).toEqual([
      ESSAY.id,
    ]);
  });

  it("H1: a task can be asked about again once the earlier question was answered", () => {
    const answered = question("msg-0:difficulty:0", { status: "answered" });
    expect(difficultyQuestions([{ taskIndex: 1 }], context({ questions: [answered] }))).toHaveLength(1);
  });
});

describe("applyDifficultyAnswers (#19)", () => {
  const QUESTION = question("msg-1:difficulty:0");
  const context = (extra: Partial<DifficultyAnswerContext> = {}): DifficultyAnswerContext => ({
    questions: [QUESTION],
    tasks: [RESUME, ESSAY],
    userId: "alice",
    now: NOW,
    maxTitleLength: 200,
    ...extra,
  });

  it("H2: an explained difficulty marks the question answered and proposes the smaller step under the task", () => {
    const changes = applyDifficultyAnswers(
      [{ questionIndex: 0, reply: "explained", smallerStep: { title: "  Write one bullet  ", minutes: 20 } }],
      context(),
    );
    expect(changes.questions).toEqual([{ ...QUESTION, status: "answered" }]);
    expect(changes.steps).toEqual([
      {
        id: "msg-1:difficulty:0:step",
        userId: "alice",
        version: 0,
        title: "Write one bullet",
        category: "Career",
        goalId: "goal-intern",
        parentTaskId: RESUME.id,
        priority: "medium",
        status: "not-started",
        remindersEnabled: false,
        acceptance: "proposed",
        estimatedMinutes: 20,
        estimateSource: "assistant",
      },
    ]);
    expect(changes.blocked).toEqual([]);
    expect(changes.reports).toEqual([]);
  });

  it("H2: a step for a task without a goal has no goal, and an invalid estimate is dropped", () => {
    const essayQuestion = question("msg-1:difficulty:0", { taskId: ESSAY.id });
    const [step] = applyDifficultyAnswers(
      [{ questionIndex: 0, reply: "explained", smallerStep: { title: "Outline one paragraph", minutes: 0 } }],
      context({ questions: [essayQuestion] }),
    ).steps;
    expect(step).toMatchObject({ parentTaskId: ESSAY.id, category: "School", acceptance: "proposed" });
    expect(step).not.toHaveProperty("goalId");
    expect(step).not.toHaveProperty("estimatedMinutes");
    expect(step).not.toHaveProperty("estimateSource");
  });

  it("H2: an empty or too long step title saves no step, but the question is still answered", () => {
    const changes = applyDifficultyAnswers(
      [{ questionIndex: 0, reply: "explained", smallerStep: { title: "x".repeat(201) } }],
      context(),
    );
    expect(changes.steps).toEqual([]);
    expect(changes.questions).toHaveLength(1);
  });

  it("H3: without a blocker the task keeps its status and no report is saved", () => {
    const changes = applyDifficultyAnswers([{ questionIndex: 0, reply: "explained" }], context());
    expect(changes.blocked).toEqual([]);
    expect(changes.reports).toEqual([]);
  });

  it("H3: a reported blocker marks the task blocked through the progress rules and records the report", () => {
    const changes = applyDifficultyAnswers(
      [{ questionIndex: 0, reply: "explained", blocker: { note: "Waiting on my advisor's feedback" } }],
      context(),
    );
    expect(changes.blocked).toEqual([{ ...RESUME, status: "blocked" }]);
    expect(changes.reports).toEqual([
      {
        id: "msg-1:difficulty:0:report",
        userId: "alice",
        version: 0,
        taskId: RESUME.id,
        kind: "blocker",
        note: "Waiting on my advisor's feedback",
        reportedAt: NOW,
      },
    ]);
  });

  it("H3: a completed task is not changed and gets no step; an already blocked task gets no second report", () => {
    const blocker = { note: "Waiting" };
    const step = { title: "Smaller" };
    const done = applyDifficultyAnswers(
      [{ questionIndex: 0, reply: "explained", blocker, smallerStep: step }],
      context({ tasks: [{ ...RESUME, status: "completed" }] }),
    );
    expect(done).toMatchObject({ blocked: [], reports: [], steps: [] });
    expect(done.questions).toHaveLength(1);

    const already = applyDifficultyAnswers(
      [{ questionIndex: 0, reply: "explained", blocker }],
      context({ tasks: [{ ...RESUME, status: "blocked" }] }),
    );
    expect(already).toMatchObject({ blocked: [], reports: [] });
  });

  it("H4: answers to another topic, an answered question, an unknown number or a repeat are ignored", () => {
    const deadline = question("q-deadline", { topic: "deadline" });
    const answered = question("q-answered", { status: "answered" });
    const changes = applyDifficultyAnswers(
      [
        { questionIndex: 0, reply: "explained", blocker: { note: "x" } },
        { questionIndex: 1, reply: "explained", blocker: { note: "x" } },
        { questionIndex: 5, reply: "explained", blocker: { note: "x" } },
        { questionIndex: 2, reply: "explained" },
        { questionIndex: 2, reply: "explained", blocker: { note: "x" } },
      ],
      context({ questions: [deadline, answered, QUESTION] }),
    );
    expect(changes.questions.map((q) => q.id)).toEqual([QUESTION.id]);
    expect(changes.blocked).toEqual([]);
  });
});
