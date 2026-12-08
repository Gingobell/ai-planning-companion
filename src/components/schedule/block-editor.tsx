"use client";

import { useState, useTransition } from "react";
import { localStart, movedInterval } from "@/domain/schedule/move-block";
import { moveBlockAction, removeBlockAction } from "@/server/editing/actions";
import { buttonStyles, inputStyle } from "@/components/preferences/controls";
import { useEditReport } from "@/components/schedule/edit-status";

// Move (new date and start, same length) and Remove for one task block (#15 T7). Both call the direct editing
// actions from #16 with the version the page showed; the result and Undo show in EditStatus.

export interface EditableBlock {
  id: string;
  version: number;
  title: string;
  start: string;
  end: string;
}

export function BlockEditor({ block, timeZone }: { block: EditableBlock; timeZone: string }) {
  const initial = localStart(block, timeZone);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const report = useEditReport();

  const move = () => {
    const moved = movedInterval(block, date, time, timeZone);
    if (moved.kind === "invalid") return setInvalid(moved.reason);
    setInvalid(null);
    startTransition(async () => {
      const outcome = await moveBlockAction({ blockId: block.id, version: block.version, ...moved });
      report(outcome, `Moved "${block.title}" to ${date} at ${time}.`);
    });
  };
  const remove = () =>
    startTransition(async () => {
      const outcome = await removeBlockAction({ blockId: block.id, version: block.version });
      report(outcome, `Removed "${block.title}".`);
    });

  return (
    <details>
      <summary className="cursor-pointer list-none text-xs font-semibold underline underline-offset-2">
        Edit<span className="sr-only"> {block.title}</span>
      </summary>
      <div className="mt-s2 flex flex-col gap-s2 rounded-md bg-surface p-s3 text-ink shadow-raised wide:absolute wide:z-10 wide:w-max">
        <div className="flex flex-wrap items-end gap-s2">
          <label className="flex flex-col gap-s1 text-sm text-muted">
            Date
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className={inputStyle} />
          </label>
          <label className="flex flex-col gap-s1 text-sm text-muted">
            Start
            <input type="time" value={time} onChange={(event) => setTime(event.target.value)} className={inputStyle} />
          </label>
        </div>
        <div className="flex flex-wrap gap-s2">
          <button type="button" onClick={move} disabled={pending} className={buttonStyles.primary}>
            {pending ? "Saving…" : "Move"}
          </button>
          <button type="button" onClick={remove} disabled={pending} className={buttonStyles.neutral}>
            Remove
          </button>
        </div>
        {invalid !== null && (
          <p role="alert" className="text-sm text-rose">
            {invalid}
          </p>
        )}
      </div>
    </details>
  );
}
