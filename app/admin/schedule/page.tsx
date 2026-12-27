import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { logoutAction } from "@/app/admin/actions";
import { CreateSessionPanel, SessionRow } from "@/app/admin/schedule/schedule-forms";
import { requireAdmin } from "@/lib/auth";
import { listBookings } from "@/lib/booking/bookings";
import { listRentableCars } from "@/lib/booking/fleet";
import { listAdminSessions, listOpenPublicSessions } from "@/lib/booking/sessions";
import { ScheduleVenueTabs } from "@/components/schedule-venue-tabs";
import {
  moscowToday,
  publicScheduleRange,
  resolveScheduleMonthOffset,
  resolveScheduleVenue,
  schedulePageHref,
} from "@/lib/booking/week";
import { formatDayMonth } from "@/lib/schedule-format";

export default function AdminSchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; venue?: string }>;
}) {
  return (
    <Suspense fallback={<p className="admin-shell">Загрузка…</p>}>
      <AdminSchedule searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminSchedule({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; venue?: string }>;
}) {
  await requireAdmin();
  await io();
  const params = await searchParams;
  const monthOffset = resolveScheduleMonthOffset(params.month);
  const venue = resolveScheduleVenue(params.venue);
  const range = publicScheduleRange(monthOffset);
  const sessions = (await listAdminSessions(range)).filter((session) => session.venue === venue);
  const bookings = await listBookings({ sessionIds: sessions.map((session) => session.id) });
  const openSessions = await listOpenPublicSessions();
  const cars = await listRentableCars();
  const bookingsBySession = new Map<number, typeof bookings>();
  for (const booking of bookings) {
    const list = bookingsBySession.get(booking.sessionId) ?? [];
    list.push(booking);
    bookingsBySession.set(booking.sessionId, list);
  }
  const nextMonth = monthOffset + 1;
  const prevMonth = monthOffset - 1;

  return (
    <main className="admin-shell admin-shell-wide">
      <header className="admin-head">
        <h1>Расписание</h1>
        <form action={logoutAction}>
          <button className="button button-outline" type="submit">
            Выйти
          </button>
        </form>
      </header>

      <section className="admin-card">
        <ScheduleVenueTabs path="/admin/schedule" month={monthOffset} venue={venue} />
        <div className="admin-week-nav">
          {monthOffset > 0 ? (
            <Link
              className="button button-outline"
              href={schedulePageHref("/admin/schedule", { month: prevMonth, venue })}
            >
              Предыдущий месяц
            </Link>
          ) : (
            <span />
          )}
          <p>
            {formatDayMonth(range.from)} — {formatDayMonth(range.to)}
          </p>
          <Link
            className="button button-outline"
            href={schedulePageHref("/admin/schedule", { month: nextMonth, venue })}
          >
            Следующий месяц
          </Link>
        </div>
      </section>

      <section className="admin-card">
        <div className="admin-section-head">
          <h2>Занятия</h2>
          <CreateSessionPanel defaultDate={moscowToday()} defaultVenue={venue} key={venue} />
        </div>
        {sessions.length === 0 ? (
          <p>В этом периоде занятий нет.</p>
        ) : (
          <ul className="admin-list">
            {sessions.map((item) => (
              <SessionRow
                bookings={bookingsBySession.get(item.id) ?? []}
                cars={cars}
                item={item}
                key={item.id}
                sessions={openSessions}
              />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
