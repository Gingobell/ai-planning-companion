"use client";

import { useState } from "react";
import {
  confirmPreferenceAction,
  correctPreferenceAction,
  declinePreferenceAction,
  removePreferenceAction,
} from "@/server/preferences/actions";
import { ActionButton, ActionForm, Field, buttonStyles, inputStyle } from "@/components/preferences/controls";

export interface PreferenceRow {
  id: string;
  description: string;
  scope: string;
  window?: { start: string; end: string };
}

const pill =
  "inline-flex h-control-xs items-center self-center rounded-pill px-pad-xs text-xs leading-none font-semibold";

function Details({ row }: { row: PreferenceRow }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-s1">
      <p className="text-base break-words text-ink">{row.description}</p>
      <p className="text-sm break-words text-muted">
        For {row.scope === "all" ? "all work" : row.scope}
        {row.window && (
          <span className="tabular-nums">
            {" "}
            · {row.window.start}–{row.window.end}
          </span>
        )}
      </p>
    </div>
  );
}

// Confirmed preferences: the user can correct or remove each one (PRD US-05).
export function ConfirmedPreferences({ rows }: { rows: PreferenceRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted">Nothing remembered yet. Preferences you confirm in chat show up here.</p>;
  }
  return (
    <ul className="flex flex-col">
      {rows.map((row) => (
        <ConfirmedRow key={row.id} row={row} />
      ))}
    </ul>
  );
}

function ConfirmedRow({ row }: { row: PreferenceRow }) {
  const [editing, setEditing] = useState(false);
  return (
    <li className="flex flex-col gap-s3 border-t border-line py-s3">
      <div className="flex flex-col gap-s3 wide:flex-row wide:items-center wide:gap-s4">
        <span className={`${pill} bg-accent-soft text-accent-ink`}>Confirmed</span>
        <Details row={row} />
        <div className="flex flex-wrap items-center gap-s2">
          <button type="button" className={buttonStyles.neutral} onClick={() => setEditing(!editing)}>
            {editing ? "Cancel" : "Correct"}
          </button>
          <ActionButton action={() => removePreferenceAction(row.id)} label={`Remove: ${row.description}`}>
            Remove
          </ActionButton>
        </div>
      </div>
      {editing && (
        <ActionForm
          action={correctPreferenceAction.bind(null, row.id)}
          submitLabel="Save correction"
          ariaLabel={`Correct: ${row.description}`}
        >
          <Field label="Preference">
            <input name="description" defaultValue={row.description} required className={`${inputStyle} w-full`} />
          </Field>
          <Field label="For">
            <input name="scope" defaultValue={row.scope} required className={inputStyle} />
          </Field>
          <Field label="From">
            <input name="start" type="time" defaultValue={row.window?.start} className={inputStyle} />
          </Field>
          <Field label="To">
            <input name="end" type="time" defaultValue={row.window?.end} className={inputStyle} />
          </Field>
        </ActionForm>
      )}
    </li>
  );
}

// The assistant's suggestions stay tentative until the user confirms them (PRD Section 6).
export function SuggestedPreferences({ rows }: { rows: PreferenceRow[] }) {
  if (rows.length === 0) return null;
  return (
    <ul className="flex flex-col">
      {rows.map((row) => (
        <li
          key={row.id}
          className="flex flex-col gap-s3 border-t border-line py-s3 wide:flex-row wide:items-center wide:gap-s4"
        >
          <span className={`${pill} bg-blue-soft text-blue`}>Suggestion</span>
          <Details row={row} />
          <div className="flex flex-wrap items-center gap-s2">
            <ActionButton
              variant="primary"
              action={() => confirmPreferenceAction(row.id)}
              label={`Confirm: ${row.description}`}
            >
              Confirm
            </ActionButton>
            <ActionButton action={() => declinePreferenceAction(row.id)} label={`Decline: ${row.description}`}>
              Decline
            </ActionButton>
          </div>
        </li>
      ))}
    </ul>
  );
}
