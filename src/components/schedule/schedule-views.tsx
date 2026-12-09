import type { CSSProperties } from "react";
import type { DayItem, ScheduleItem } from "@/domain/schedule/day-items";
import { assignLanes } from "@/domain/schedule/lanes";
import { BlockEditor } from "@/components/schedule/block-editor";
import { CommitmentEditor } from "@/components/schedule/commitment-form";

// The today list and the week grid (#15). Kinds are told apart by a word as well as by color (DESIGN.md color
// meanings): task blocks are accent, fixed commitments neutral with "Fixed", proposals blue with "Proposed".

const kindStyle: Record<ScheduleItem["kind"], { fill: string; tag?: string }> = {
  task: { fill: "bg-accent-soft text-accent-ink" },
  proposed: { fill: "bg-blue-soft text-blue", tag: "Proposed" },
  fixed: { fill: "bg-surface-3 text-ink-2", tag: "Fixed" },
};

const timeRange = (item: DayItem) => `${item.startLabel} – ${item.endLabel}`;

function Tag({ kind }: { kind: ScheduleItem["kind"] }) {
  const tag = kindStyle[kind].tag;
  if (tag === undefined) return null;
  return (
    <span className="inline-flex h-control-xs items-center rounded-sm bg-surface px-s2 text-xs font-semibold">
      {tag}
    </span>
  );
}

// Saved task blocks can be moved or removed and fixed commitments removed; proposals are answered in chat.
function Editor({ item, timeZone }: { item: ScheduleItem; timeZone: string }) {
  if (item.version === undefined || item.kind === "proposed") return null;
  if (item.kind === "fixed") return <CommitmentEditor commitment={{ ...item, version: item.version }} />;
  return <BlockEditor block={{ ...item, version: item.version }} timeZone={timeZone} />;
}

function NowLine({ label }: { label: string }) {
  return (
    <li className="flex items-center gap-s2 py-s1" aria-label={`Now, ${label}`}>
      <span className="text-xs font-semibold text-accent tabular-nums">{label}</span>
      <span className="h-px flex-1 bg-accent" />
    </li>
  );
}

// A day as list rows (DESIGN.md section 7). With nowMinute, the accent now line sits before the first item that
// has not started yet.
export function DayList({
  items,
  nowMinute,
  empty,
  timeZone,
}: {
  items: DayItem[];
  nowMinute?: number;
  empty: string;
  timeZone: string;
}) {
  if (items.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  const firstUpcoming = nowMinute === undefined ? -1 : items.findIndex((item) => item.startMinute > nowMinute);
  // No item left to start: the line goes after the last row.
  const nowIndex = nowMinute === undefined ? -1 : firstUpcoming === -1 ? items.length : firstUpcoming;
  const nowLabel =
    nowMinute === undefined
      ? ""
      : `${String(Math.floor(nowMinute / 60)).padStart(2, "0")}:${String(nowMinute % 60).padStart(2, "0")}`;
  const rows = items.map((item) => (
    <li key={item.id} className="flex items-start gap-s4 border-t border-line py-s3">
      <span className="shrink-0 text-sm text-muted tabular-nums">{timeRange(item)}</span>
      <div
        className={`flex min-w-0 flex-1 flex-wrap items-center gap-s2 rounded-md px-s2 py-s1 ${kindStyle[item.kind].fill}`}
      >
        <span className="min-w-0 text-base break-words">{item.title}</span>
        <Tag kind={item.kind} />
        {item.continuesToNextDay && <span className="text-xs">continues tomorrow</span>}
        <span className="basis-full">
          <Editor item={item} timeZone={timeZone} />
        </span>
      </div>
    </li>
  ));
  if (nowIndex >= 0) rows.splice(nowIndex, 0, <NowLine key="now" label={nowLabel} />);
  return <ol className="flex flex-col">{rows}</ol>;
}

export interface WeekDay {
  date: string;
  heading: string;
  items: DayItem[];
}

const SLOT_MINUTES = 30;

// The hours shown: 8:00 to 18:00, widened to fit every item of the week.
function visibleHours(days: WeekDay[]) {
  const items = days.flatMap((day) => day.items);
  const first = Math.min(8 * 60, ...items.map((item) => item.startMinute));
  const last = Math.max(18 * 60, ...items.map((item) => item.endMinute));
  return { first: Math.floor(first / 60) * 60, last: Math.ceil(last / 60) * 60 };
}

// Seven days as a CSS grid: one column per lane per day, one row per 30 minutes. Rows are `auto` with a minimum,
// so a long title stretches its rows in every day column and the days stay aligned (DESIGN.md "Week grid
// stretches time").
export function WeekGrid({ days, timeZone }: { days: WeekDay[]; timeZone: string }) {
  const { first, last } = visibleHours(days);
  const slots = (last - first) / SLOT_MINUTES;
  const laid = days.map((day) => ({ day, lanes: assignLanes(day.items) }));
  const columns = laid.map(({ lanes }) => `repeat(${lanes.laneCount}, minmax(0, ${1 / lanes.laneCount}fr))`).join(" ");
  const row = (minute: number) => Math.round((minute - first) / SLOT_MINUTES) + 2;
  // Column 1 holds the hour labels; each day starts after the lanes of the days before it.
  const placedDays = laid.map((entry, index) => ({
    ...entry,
    column: 2 + laid.slice(0, index).reduce((sum, earlier) => sum + earlier.lanes.laneCount, 0),
  }));

  const gridStyle: CSSProperties = {
    gridTemplateColumns: `3rem ${columns}`,
    gridTemplateRows: `auto repeat(${slots}, minmax(1.25rem, auto))`,
  };

  return (
    <div className="grid gap-x-s1" style={gridStyle}>
      {placedDays.map(({ day, lanes, column }) => (
        <h2
          key={day.date}
          className="border-b border-line pb-s2 text-sm font-semibold text-ink"
          style={{ gridRow: 1, gridColumn: `${column} / span ${lanes.laneCount}` }}
        >
          {day.heading}
        </h2>
      ))}
      {Array.from({ length: slots / 2 }, (_, index) => {
        const minute = first + index * 60;
        return (
          <span
            key={minute}
            className="border-t border-line pt-s1 text-xs text-muted tabular-nums"
            style={{ gridRow: `${row(minute)} / span 2`, gridColumn: 1 }}
          >
            {String(minute / 60).padStart(2, "0")}:00
          </span>
        );
      })}
      {placedDays
        .filter(({ day }) => day.items.length === 0)
        .map(({ day, column }) => (
          <p
            key={`empty-${day.date}`}
            className="pt-s1 text-xs text-muted"
            style={{ gridRow: "2 / span 2", gridColumn: column }}
          >
            Nothing planned.
          </p>
        ))}
      {placedDays.flatMap(({ day, lanes, column }) =>
        lanes.placed.map(({ item, lane }) => (
          <div
            key={`${item.id}-${column}`}
            // The grid reads headings, hours and blocks in separate runs, so each block names its own day and time.
            role="group"
            aria-label={`${day.heading}, ${timeRange(item)}, ${item.title}${kindStyle[item.kind].tag ? `, ${kindStyle[item.kind].tag}` : ""}`}
            className={`relative flex flex-col gap-s1 rounded-sm px-s1 py-s1 text-xs ${kindStyle[item.kind].fill}`}
            style={{
              gridColumn: column + lane,
              gridRow: `${row(Math.max(item.startMinute, first))} / ${Math.max(row(Math.min(item.endMinute, last)), row(Math.max(item.startMinute, first)) + 1)}`,
            }}
          >
            <span className="tabular-nums">{timeRange(item)}</span>
            <span className="font-semibold break-words">{item.title}</span>
            {kindStyle[item.kind].tag && <span>{kindStyle[item.kind].tag}</span>}
            <Editor item={item} timeZone={timeZone} />
          </div>
        )),
      )}
    </div>
  );
}
