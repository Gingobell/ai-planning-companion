import { Suspense } from "react";
import type { Task } from "@/domain/records";
import { goalsView, type GoalEntry } from "@/server/goals/apply";
import { getCurrentUser } from "@/server/session";
import { ConfirmGoal, StepList, type StepRow } from "@/components/goals/step-rows";

const toRow = (task: Task): StepRow => ({
  id: task.id,
  version: task.version,
  title: task.title,
  status: task.status,
  proposed: task.acceptance === "proposed",
});

function GoalSection({ entry }: { entry: GoalEntry }) {
  const { goal, steps, progress } = entry;
  return (
    <section className="flex flex-col gap-s3" aria-labelledby={`goal-${goal.id}`}>
      <div className="flex flex-col gap-s1">
        <h2 id={`goal-${goal.id}`} className="text-lg">
          {goal.title}
        </h2>
        <p className="text-sm text-muted">
          {goal.category} · {progress.completed} of {progress.total} steps done
        </p>
      </div>
      {goal.status === "active" && <ConfirmGoal goal={goal} allStepsDone={progress.allStepsDone} />}
      <StepList steps={steps.map(toRow)} empty="No steps yet. Ask the assistant to break this goal down." />
    </section>
  );
}

async function GoalsContent() {
  const current = await getCurrentUser();
  if (current === undefined) return <p className="text-base text-muted">Please sign in again.</p>;
  const [goals, tasks] = await Promise.all([current.repos.goals.list(), current.repos.tasks.list()]);
  const view = goalsView(goals, tasks);

  if (goals.length === 0 && tasks.length === 0) {
    return <p className="text-base text-muted">No goals or tasks yet. Tell the assistant what you are working on.</p>;
  }

  return (
    <>
      {view.active.map((entry) => (
        <GoalSection key={entry.goal.id} entry={entry} />
      ))}
      {view.otherTasks.length > 0 && (
        <section className="flex flex-col gap-s3" aria-labelledby="other-tasks">
          <h2 id="other-tasks" className="text-lg">
            Other tasks
          </h2>
          <StepList steps={view.otherTasks.map(toRow)} empty="" />
        </section>
      )}
      {view.completed.length > 0 && (
        <details className="flex flex-col gap-s3">
          <summary className="cursor-pointer text-lg">Completed goals ({view.completed.length})</summary>
          <div className="flex flex-col gap-s6 pt-s3">
            {view.completed.map((entry) => (
              <GoalSection key={entry.goal.id} entry={entry} />
            ))}
          </div>
        </details>
      )}
      {view.canceled.length > 0 && (
        <details className="flex flex-col gap-s3">
          <summary className="cursor-pointer text-lg">Canceled goals ({view.canceled.length})</summary>
          <div className="flex flex-col gap-s6 pt-s3">
            {view.canceled.map((entry) => (
              <GoalSection key={entry.goal.id} entry={entry} />
            ))}
          </div>
        </details>
      )}
    </>
  );
}

export default function GoalsPage() {
  return (
    <div className="mx-auto flex w-full max-w-page flex-col gap-s6 px-s4 pt-s6 pb-s8 wide:px-s8">
      <h1 className="text-2xl">Goals & tasks</h1>
      <Suspense fallback={<p className="text-base text-muted">Loading your goals…</p>}>
        <GoalsContent />
      </Suspense>
    </div>
  );
}
