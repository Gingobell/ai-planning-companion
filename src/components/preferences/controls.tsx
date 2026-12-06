"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { ActionState } from "@/server/preferences/actions";
import type { ApplyResult } from "@/server/preferences/apply";

// Shared controls for the preferences page, using DESIGN.md control sizes (section 6) and tokens only.

const buttonBase =
  "inline-flex h-control-sm items-center justify-center rounded-md px-pad-sm text-control leading-none font-semibold shadow-raised active:translate-y-px active:shadow-inset disabled:opacity-60";
// DESIGN.md section 6: controls set align-self: center, so a button never stretches to the width of an error below.
const button = `${buttonBase} self-center`;

export const buttonStyles = {
  primary: `${button} bg-accent text-on-accent`,
  neutral: `${button} bg-surface text-ink-2`,
} as const;

// A form's submit button lines up with the bottom of the fields next to it, not their middle (#79).
const submitStyle = `${buttonBase} self-end bg-accent text-on-accent`;

export const inputStyle =
  "h-control-sm rounded-md bg-surface-3 px-pad-sm text-control text-ink shadow-inset tabular-nums focus-visible:outline-2";

export function ErrorNote({ result }: { result: ApplyResult | null }) {
  if (result?.status !== "error") return null;
  return (
    <p role="alert" className="rounded-md bg-rose-soft px-pad-sm py-s2 text-sm text-rose">
      {result.error}
    </p>
  );
}

// A button that runs one server action, shows "Saving…" while it runs and the error if it fails.
export function ActionButton({
  action,
  children,
  variant = "neutral",
  label,
  pressed,
}: {
  action: () => Promise<ApplyResult>;
  children: ReactNode;
  variant?: keyof typeof buttonStyles;
  label?: string;
  // For on/off switches, so a screen reader hears the state as well as the name (#79).
  pressed?: boolean;
}) {
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="inline-flex flex-col gap-s1">
      <button
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        disabled={pending}
        onClick={() => startTransition(async () => setResult(await action()))}
        className={buttonStyles[variant]}
      >
        {pending ? "Saving…" : children}
      </button>
      <ErrorNote result={result} />
    </span>
  );
}

// A form bound to one server action. It submits by hand instead of through `<form action>`, because React
// resets a form after its action even when saving failed, and PRD Section 7 asks to keep the user's input.
// The form is cleared only after a save succeeds.
export function ActionForm({
  action,
  children,
  submitLabel,
  ariaLabel,
}: {
  action: (state: ActionState, form: FormData) => Promise<ApplyResult>;
  children: ReactNode;
  submitLabel: string;
  ariaLabel: string;
}) {
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [pending, startTransition] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    startTransition(async () => {
      const outcome = await action(null, data);
      setResult(outcome);
      if (outcome.status === "saved") form.reset();
    });
  }
  return (
    // noValidate: the server checks every field and answers in words, which the browser's own bubble does not
    // reliably show; an empty check-in time gave no visible message (#79).
    <form onSubmit={submit} aria-label={ariaLabel} noValidate className="flex flex-col gap-s2">
      <div className="flex flex-wrap items-end gap-s2">
        {children}
        <button type="submit" disabled={pending} className={submitStyle}>
          {pending ? "Saving…" : submitLabel}
        </button>
      </div>
      <ErrorNote result={result} />
    </form>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-s1 text-sm text-muted">
      {label}
      {children}
    </label>
  );
}
