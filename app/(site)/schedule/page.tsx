import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { JsonLd } from "@/components/json-ld";
import { ScheduleFromDb } from "@/components/schedule-from-db";
import { PUBLIC_BOOKING_VENUE as venue } from "@/lib/booking/rules";
import {
  publicScheduleRange,
  resolveScheduleMonthOffset,
  schedulePageHref,
} from "@/lib/booking/week";
import { breadcrumbGraph } from "@/lib/json-ld";
import { formatDayMonth } from "@/lib/schedule-format";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Расписание занятий",
  description: "Групповые тренировки на Дмитровском полигоне.",
  path: "/schedule",
});

async function ScheduleMonth({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const params = await searchParams;
  await io();
  const monthOffset = resolveScheduleMonthOffset(params.month);
  const range = publicScheduleRange(monthOffset);
  const nextMonth = monthOffset + 1;
  const prevMonth = monthOffset - 1;

  return (
    <>
      <div className="schedule-month-nav">
        {monthOffset > 0 ? (
          <Link
            className="button button-quiet"
            href={schedulePageHref("/schedule", { month: prevMonth, venue })}
          >
            <span className="schedule-month-arrow" aria-hidden="true">
              ←
            </span>
            <span className="schedule-month-label">Предыдущий месяц</span>
          </Link>
        ) : (
          <span />
        )}
        <p>
          {formatDayMonth(range.from)} — {formatDayMonth(range.to)}
        </p>
        <Link className="button button-quiet" href={schedulePageHref("/schedule", { month: nextMonth, venue })}>
          <span className="schedule-month-label">Следующий месяц</span>
          <span className="schedule-month-arrow" aria-hidden="true">
            →
          </span>
        </Link>
      </div>
      <ScheduleFromDb monthOffset={monthOffset} />
    </>
  );
}

export default function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  return (
    <section className="shell section schedule-page">
      <JsonLd
        data={breadcrumbGraph([
          { name: "Главная", path: "/" },
          { name: "Расписание", path: "/schedule" },
        ])}
      />
      <Link className="back" href="/">
        ← Главная
      </Link>
      <div className="catalogue-heading">
        <h1>
          Расписание
          <br />
          занятий
        </h1>
        <p>Открытые занятия на Дмитровском автополигоне. Выберите дату и запишитесь.</p>
      </div>
      <Suspense fallback={<p>Загружаем расписание…</p>}>
        <ScheduleMonth searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
