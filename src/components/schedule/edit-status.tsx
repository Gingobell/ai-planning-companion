"use client";

import { createContext, useContext, useState, useTransition, type ReactNode } from "react";
import { undoLastEditAction, type EditOutcome } from "@/server/editing/actions";
import { buttonStyles } from "@/components/preferences/controls";

// The line at the top of Today and Week that says what an edit changed, with Undo (#15 T7, PRD Section 6 "Plan
// changes"). It lives above the views because a moved block can leave the day where it was edited.

type Status = { kind: "saved"; message: string } | { kind: "error"; message: string } | { kind: "undone" };

const ReportContext = createContext<(outcome: EditOutcome, savedMessage: string) => void>(() => undefined);

export const useEditReport = () => useContext(ReportContext);

export function EditStatus({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [pending, startTransition] = useTransition();
  const report = (outcome: EditOutcome, savedMessage: string) =>
    setStatus(
      outcome.status === "saved" ? { kind: "saved", message: savedMessage } : { kind: "error", message: outcome.error },
    );
  const undo = () =>
    startTransition(async () => {
      const outcome = await undoLastEditAction();
      setStatus(outcome.status === "saved" ? { kind: "undone" } : { kind: "error", message: outcome.error });
    });

  return (
    <ReportContext value={report}>
      <div aria-live="polite">
        {status?.kind === "saved" && (
          <p className="flex flex-wrap items-center gap-s3 rounded-md bg-accent-soft px-pad-sm py-s2 text-sm text-accent-ink">
            <span>{status.message}</span>
            <button type="button" onClick={undo} disabled={pending} className={buttonStyles.neutral}>
              {pending ? "Undoing…" : "Undo"}
            </button>
          </p>
        )}
        {status?.kind === "undone" && (
          <p className="rounded-md bg-surface-3 px-pad-sm py-s2 text-sm text-ink-2">Undone.</p>
        )}
        {status?.kind === "error" && (
          <p role="alert" className="rounded-md bg-rose-soft px-pad-sm py-s2 text-sm text-rose">
            {status.message}
          </p>
        )}
      </div>
      {children}
    </ReportContext>
  );
}
