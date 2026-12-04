"use client";

import type { TaskStatus } from "@/domain/records";
import {
  acceptStepAction,
  confirmGoalAction,
  correctStepAction,
  rejectStepAction,
  renameStepAction,
  reportStepAction,
} from "@/server/goals/actions";
import { ActionButton, ActionForm, Field, inputStyle } from "@/components/preferences/controls";

export interface StepRow {
  id: string;
  title: string;
  status: TaskStatus;
  proposed: boolean;
}

const pill = "inline-flex h-control-xs items-center rounded-md px-s2 text-xs font-semibold";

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

function StepRowItem({ step }: { step: StepRow }) {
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

      {step.proposed ? (
        <div className="flex flex-wrap items-start gap-s2">
          <ActionButton variant="primary" action={() => acceptStepAction(step.id)} label={`Accept ${step.title}`}>
            Accept
          </ActionButton>
          <ActionButton action={() => rejectStepAction(step.id)} label={`Reject ${step.title}`}>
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
            <ActionButton action={() => reportStepAction(step.id, "partial")} label={`Some progress on ${step.title}`}>
              Some progress
            </ActionButton>
            <ActionButton action={() => reportStepAction(step.id, "blocker")} label={`${step.title} is blocked`}>
              Blocked
            </ActionButton>
            <ActionButton
              variant="primary"
              action={() => reportStepAction(step.id, "completed")}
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
            action={renameStepAction.bind(null, step.id)}
            submitLabel="Rename"
            ariaLabel={`Rename ${step.title}`}
          >
            <Field label="Name">
              <input name="title" required maxLength={200} defaultValue={step.title} className={inputStyle} />
            </Field>
          </ActionForm>
          {!step.proposed && (
            <ActionForm
              action={correctStepAction.bind(null, step.id)}
              submitLabel="Correct"
              ariaLabel={`Correct the state of ${step.title}`}
            >
              <Field label="State">
                <select name="status" defaultValue={step.status} className={inputStyle}>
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

// Shown only when every step is done; only this button completes the goal (PRD Section 6).
export function ConfirmGoal({ goalId }: { goalId: string }) {
  return (
    <div className="flex flex-wrap items-center gap-s3 rounded-lg bg-accent-soft px-s3 py-s3">
      <p className="text-sm text-accent-ink">All steps are done. Has the goal been reached?</p>
      <ActionButton variant="primary" action={() => confirmGoalAction(goalId)}>
        Yes, goal reached
      </ActionButton>
    </div>
  );
}
