import Link from "next/link";
import { Suspense } from "react";
import { Temporal } from "temporal-polyfill";
import { itemsForDay } from "@/domain/schedule/day-items";
import { localDate, parseLocalDate, weekOf } from "@/domain/schedule/week-range";
import { loadSchedule } from "@/server/schedule/load";
import { getCurrentUser } from "@/server/session";
import { DayList, WeekGrid, type WeekDay } from "@/components/schedule/schedule-views";
import { EditStatus } from "@/components/schedule/edit-status";
import { CommitmentForm } from "@/components/schedule/commitment-form";

const linkStyle =
  "inline-flex h-control-sm items-center rounded-md bg-surface px-pad-sm text-control font-semibold text-ink-2 shadow-raised";

async function WeekContent({ searchParams }: { searchParams: PageProps<"/week">["searchParams"] }) {
  const current = await getCurrentUser();
  if (current === undefined) return <p className="text-base text-muted">Please sign in again.</p>;
  const user = await current.repos.user.get();
  const timeZone = user?.timeZone ?? "UTC";
  const today = localDate(Temporal.Now.instant().toString(), timeZone);
  // A bad or missing ?week= falls back to the current week.
  const week = weekOf(parseLocalDate((await searchParams).week) ?? today, timeZone);
  const items = await loadSchedule(current.repos, week.range);
  const days: WeekDay[] = week.dates.map((date) => ({
    date,
    heading: Temporal.PlainDate.from(date).toLocaleString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    }),
    items: itemsForDay(items, date, timeZone),
  }));

  return (
    <>
      <nav className="flex flex-wrap items-center gap-s2" aria-label="Weeks">
        <Link href={`/week?week=${week.previousWeek}`} className={linkStyle}>
          Previous week
        </Link>
        <Link href="/week" className={linkStyle}>
          This week
        </Link>
        <Link href={`/week?week=${week.nextWeek}`} className={linkStyle}>
          Next week
        </Link>
        <p className="text-sm text-muted">Times are in your time zone, {timeZone.replaceAll("_", " ")}.</p>
      </nav>
      <CommitmentForm today={today} />
      <EditStatus>
        <div className="hidden wide:block">
          <WeekGrid days={days} timeZone={timeZone} />
        </div>
        <div className="flex flex-col gap-s6 wide:hidden">
          {days.map((day) => (
            <section key={day.date} className="flex flex-col gap-s2" aria-label={day.heading}>
              <h2 className="text-lg">{day.heading}</h2>
              <DayList items={day.items} timeZone={timeZone} empty="Nothing planned." />
            </section>
          ))}
        </div>
      </EditStatus>
    </>
  );
}

export default function WeekPage({ searchParams }: PageProps<"/week">) {
  return (
    <div className="mx-auto flex w-full max-w-page flex-col gap-s6 px-s4 pt-s6 pb-s8 wide:px-s8">
      <h1 className="text-2xl">Week</h1>
      <Suspense fallback={<p className="text-base text-muted">Loading the week…</p>}>
        <WeekContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
