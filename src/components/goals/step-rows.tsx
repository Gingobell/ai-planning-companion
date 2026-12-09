"use client";

import type { TaskStatus } from "@/domain/records";
import {
  acceptStepAction,
  changeGoalCategoryAction,
  confirmGoalAction,
  correctStepAction,
  rejectStepAction,
  reportStepAction,
} from "@/server/goals/actions";
import { editTaskAction } from "@/server/editing/actions";
import type { ApplyResult } from "@/server/preferences/apply";
import { ActionButton, ActionForm, Field, inputStyle } from "@/components/preferences/controls";

export interface StepRow {
  id: string;
  // The version this page showed, so an action on a stale page never overwrites a newer change.
  version: number;
  title: string;
  category: string;
  // Already in words, such as "Due Thu, Dec 10, 11:59 PM", "Target date ..." or "No deadline".
  deadline: string;
  status: TaskStatus;
  proposed: boolean;
}

const pill =
  "inline-flex h-control-xs items-center self-center rounded-pill px-pad-xs text-xs leading-none font-semibold";

// State is always written in words; color only repeats it (DESIGN.md color meanings).
const statusPill: Record<TaskStatus, { label: string; style: string }> = {
  "not-started": { label: "Not started", style: "bg-surface-3 text-ink-2" },
  "in-progress": { label: "In progress", style: "bg-blue-soft text-blue" },
  blocked: { label: "Blocked", style: "bg-amber-soft text-amber" },
  completed: { label: "Done", style: "bg-accent-soft text-accent-ink" },
  canceled: { label: "Canceled", style: "bg-rose-soft text-rose" },
};

const statusOptions = Object.entries(statusPill) as [TaskStatus, { label: string }][];

const isOpen = (status: TaskStatus) => status !== "completed" && status !== "canceled";

// Each click gets its own report id, so a retry of that click saves once and a later session counts again.
const report = (step: StepRow) => ({ id: step.id, version: step.version, reportId: crypto.randomUUID() });

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

// Renaming and changing the category go through direct editing (#16), which checks the version and keeps the
// edit undoable.
async function renameStep(step: StepRow, form: FormData): Promise<ApplyResult> {
  const outcome = await editTaskAction({
    taskId: step.id,
    version: step.version,
    change: { title: text(form, "title"), category: text(form, "category") },
  });
  return outcome.status === "saved" ? { status: "saved" } : outcome;
}

// The fields are keyed by version: defaultValue only applies on mount, so after any change they start again
// from the saved state instead of the state the page first showed.
function StepRowItem({ step }: { step: StepRow }) {
  const shown = { id: step.id, version: step.version };
  const state = statusPill[step.status];
  return (
    <li className="flex flex-col gap-s3 border-t border-line py-s3">
      <div className="flex flex-wrap items-center gap-s2">
        <span className={`text-base ${step.status === "completed" ? "text-muted line-through" : "text-ink"}`}>
          {step.title}
        </span>
        {step.proposed ? (
          <span className={`${pill} bg-blue-soft text-blue`}>Suggestion</span>
        ) : (
          <span className={`${pill} ${state.style}`}>{state.label}</span>
        )}
      </div>
      <p className="text-sm text-muted">
        {step.category} · {step.deadline}
      </p>

      {step.proposed ? (
        <div className="flex flex-wrap items-start gap-s2">
          <ActionButton variant="primary" action={() => acceptStepAction(shown)} label={`Accept ${step.title}`}>
            Accept
          </ActionButton>
          <ActionButton action={() => rejectStepAction(shown)} label={`Reject ${step.title}`}>
            Reject
          </ActionButton>
        </div>
      ) : (
        isOpen(step.status) && (
          <div
            className="flex flex-wrap items-start gap-s2"
            aria-label={`Report progress on ${step.title}`}
            role="group"
          >
            <ActionButton
              action={() => reportStepAction(report(step), "partial")}
              label={`Some progress on ${step.title}`}
            >
              Some progress
            </ActionButton>
            <ActionButton action={() => reportStepAction(report(step), "blocker")} label={`${step.title} is blocked`}>
              Blocked
            </ActionButton>
            <ActionButton
              variant="primary"
              action={() => reportStepAction(report(step), "completed")}
              label={`Mark ${step.title} done`}
            >
              Done
            </ActionButton>
          </div>
        )
      )}

      <details className="text-sm text-muted">
        <summary className="cursor-pointer">Edit or correct</summary>
        <div className="flex flex-col gap-s3 pt-s2">
          <ActionForm
            action={(_state, form) => renameStep(step, form)}
            submitLabel="Save"
            ariaLabel={`Rename or recategorize ${step.title}`}
          >
            <Field label="Name">
              <input
                key={step.version}
                name="title"
                required
                maxLength={200}
                defaultValue={step.title}
                className={inputStyle}
              />
            </Field>
            <Field label="Category">
              <input
                key={step.version}
                name="category"
                required
                maxLength={200}
                defaultValue={step.category}
                className={inputStyle}
              />
            </Field>
          </ActionForm>
          {!step.proposed && (
            <ActionForm
              action={(state, form) => correctStepAction(report(step), state, form)}
              submitLabel="Correct"
              ariaLabel={`Correct the state of ${step.title}`}
            >
              <Field label="State">
                <select key={step.version} name="status" defaultValue={step.status} className={inputStyle}>
                  {statusOptions.map(([value, { label }]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
            </ActionForm>
          )}
        </div>
      </details>
    </li>
  );
}

export function StepList({ steps, empty }: { steps: StepRow[]; empty: string }) {
  if (steps.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="flex flex-col">
      {steps.map((step) => (
        <StepRowItem key={step.id} step={step} />
      ))}
    </ul>
  );
}

// Only this button completes a goal (PRD Section 6). It is offered on every active goal, including one with no
// steps, and stands out once every step is done.
export function ConfirmGoal({
  goal,
  allStepsDone,
}: {
  goal: { id: string; version: number; title: string };
  allStepsDone: boolean;
}) {
  const action = () => confirmGoalAction({ id: goal.id, version: goal.version });
  const label = `${goal.title}: goal reached`;
  if (!allStepsDone) {
    return (
      <div className="flex">
        <ActionButton action={action} label={label}>
          Goal reached
        </ActionButton>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-s3 rounded-lg bg-accent-soft px-s3 py-s3">
      <p className="text-sm text-accent-ink">All steps are done. Has the goal been reached?</p>
      <ActionButton variant="primary" action={action} label={label}>
        Yes, goal reached
      </ActionButton>
    </div>
  );
}

// Categories are suggestions the user can change (PRD US-01).
export function GoalCategory({ goal }: { goal: { id: string; version: number; title: string; category: string } }) {
  return (
    <details className="text-sm text-muted">
      <summary className="cursor-pointer">Change category</summary>
      <div className="pt-s2">
        <ActionForm
          action={(state, form) => changeGoalCategoryAction({ id: goal.id, version: goal.version }, state, form)}
          submitLabel="Save"
          ariaLabel={`Change the category of ${goal.title}`}
        >
          <Field label="Category">
            <input
              key={goal.version}
              name="category"
              required
              maxLength={200}
              defaultValue={goal.category}
              className={inputStyle}
            />
          </Field>
        </ActionForm>
      </div>
    </details>
  );
}
