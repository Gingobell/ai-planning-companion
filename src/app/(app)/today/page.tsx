import { Suspense } from "react";
import { Temporal } from "temporal-polyfill";
import { itemsForDay } from "@/domain/schedule/day-items";
import { localDate } from "@/domain/schedule/week-range";
import { loadSchedule } from "@/server/schedule/load";
import { getCurrentUser } from "@/server/session";
import { DayList } from "@/components/schedule/schedule-views";
import { EditStatus } from "@/components/schedule/edit-status";
import { CommitmentForm } from "@/components/schedule/commitment-form";

async function TodayContent() {
  const current = await getCurrentUser();
  if (current === undefined) return <p className="text-base text-muted">Please sign in again.</p>;
  const user = await current.repos.user.get();
  const timeZone = user?.timeZone ?? "UTC";
  const now = Temporal.Now.zonedDateTimeISO(timeZone);
  const today = localDate(now.toInstant().toString(), timeZone);
  const day = Temporal.PlainDate.from(today);
  const range = {
    start: day.toZonedDateTime({ timeZone }).toInstant().toString(),
    end: day.add({ days: 1 }).toZonedDateTime({ timeZone }).toInstant().toString(),
  };
  const items = itemsForDay(await loadSchedule(current.repos, range), today, timeZone);
  const heading = day.toLocaleString("en-US", { weekday: "long", month: "long", day: "numeric" });

  return (
    <section className="flex flex-col gap-s3" aria-labelledby="today-heading">
      <div className="flex flex-col gap-s1">
        <h2 id="today-heading" className="text-lg">
          {heading}
        </h2>
        <p className="text-sm text-muted">Times are in your time zone, {timeZone.replaceAll("_", " ")}.</p>
      </div>
      <CommitmentForm today={today} />
      <EditStatus>
        <DayList
          items={items}
          nowMinute={now.hour * 60 + now.minute}
          timeZone={timeZone}
          empty="Nothing planned today. Tell the assistant what you want to work on."
        />
      </EditStatus>
    </section>
  );
}

export default function TodayPage() {
  return (
    <div className="mx-auto flex w-full max-w-page flex-col gap-s6 px-s4 pt-s6 pb-s8 wide:px-s8">
      <h1 className="text-2xl">Today</h1>
      <Suspense fallback={<p className="text-base text-muted">Loading today…</p>}>
        <TodayContent />
      </Suspense>
    </div>
  );
}
