"use client";

import { addCommitmentAction, removeCommitmentAction } from "@/server/schedule/actions";
import { ActionButton, ActionForm, Field, inputStyle } from "@/components/preferences/controls";

// Adding and removing fixed commitments on Today and Week (#104). Blocks are never proposed over a commitment.
// These do not go through EditStatus, whose Undo belongs to block and task edits.

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export function CommitmentForm({ today }: { today: string }) {
  return (
    <details className="text-sm text-muted">
      <summary className="cursor-pointer">Add a fixed commitment</summary>
      <div className="pt-s2">
        <ActionForm
          // Each submit gets its own id, so a retry of that click saves once.
          action={(_state, form) =>
            addCommitmentAction({
              id: crypto.randomUUID(),
              title: text(form, "title"),
              date: text(form, "date"),
              start: text(form, "start"),
              end: text(form, "end"),
            })
          }
          submitLabel="Add"
          ariaLabel="Add a fixed commitment"
        >
          <Field label="What (optional)">
            <input name="title" maxLength={200} placeholder="Seminar" className={inputStyle} />
          </Field>
          <Field label="Date">
            <input name="date" type="date" defaultValue={today} className={inputStyle} />
          </Field>
          <Field label="Start">
            <input name="start" type="time" className={inputStyle} />
          </Field>
          <Field label="End">
            <input name="end" type="time" className={inputStyle} />
          </Field>
        </ActionForm>
      </div>
    </details>
  );
}

// Folded like the block editor, so a short commitment in the week grid stays one line until opened.
export function CommitmentEditor({ commitment }: { commitment: { id: string; version: number; title: string } }) {
  return (
    <details>
      <summary className="cursor-pointer list-none text-xs font-semibold underline underline-offset-2">
        Edit<span className="sr-only"> {commitment.title}</span>
      </summary>
      <div className="mt-s2 flex flex-col gap-s2 rounded-md bg-surface p-s3 text-ink shadow-raised wide:absolute wide:z-10 wide:w-max">
        <ActionButton
          action={() => removeCommitmentAction({ id: commitment.id, version: commitment.version })}
          label={`Remove ${commitment.title}`}
        >
          Remove
        </ActionButton>
      </div>
    </details>
  );
}
