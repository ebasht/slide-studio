import { Suspense } from "react";
import { io } from "next/cache";
import { logoutAction } from "@/app/admin/actions";
import { BookingTable, CreateBookingPanel } from "@/app/admin/bookings/booking-forms";
import { requireAdmin } from "@/lib/auth";
import { listBookings } from "@/lib/booking/bookings";
import { listRentableCars } from "@/lib/booking/fleet";
import { listOpenPublicSessions } from "@/lib/booking/sessions";
import type { BookingStatus } from "@/lib/booking/types";

const STATUS_OPTIONS: { value: "" | BookingStatus; label: string }[] = [
  { value: "", label: "Все статусы" },
  { value: "pending", label: "На рассмотрении" },
  { value: "confirmed", label: "Подтверждена" },
  { value: "rejected", label: "Отклонена" },
  { value: "cancelled", label: "Отмена" },
];

function isBookingStatus(value: string): value is BookingStatus {
  return value === "pending" || value === "confirmed" || value === "rejected" || value === "cancelled";
}

export default function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; date?: string; id?: string; session?: string }>;
}) {
  return (
    <Suspense fallback={<p className="admin-shell">Загрузка…</p>}>
      <AdminBookings searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminBookings({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; date?: string; id?: string; session?: string }>;
}) {
  await requireAdmin();
  await io();
  const params = await searchParams;
  const status = params.status && isBookingStatus(params.status) ? params.status : "";
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : "";
  const id = Number(params.id);
  const sessionId = Number(params.session);
  const bookings = await listBookings({
    status,
    date,
    id: Number.isInteger(id) && id > 0 ? id : undefined,
  });
  const sessions = await listOpenPublicSessions();
  const cars = await listRentableCars();

  return (
    <main className="admin-shell admin-shell-wide">
      <header className="admin-head">
        <h1>Заявки</h1>
        <form action={logoutAction}>
          <button className="button button-outline" type="submit">
            Выйти
          </button>
        </form>
      </header>

      <section className="admin-card">
        <h2>Фильтр</h2>
        <form className="admin-form admin-inline" method="get">
          <label>
            Статус
            <select name="status" defaultValue={status}>
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value || "all"} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Дата занятия
            <input type="date" name="date" defaultValue={date} />
          </label>
          <button className="button button-outline" type="submit">
            Показать
          </button>
        </form>
      </section>

      <CreateBookingPanel
        key={Number.isInteger(sessionId) && sessionId > 0 ? sessionId : "create"}
        defaultSessionId={Number.isInteger(sessionId) && sessionId > 0 ? sessionId : undefined}
        sessions={sessions}
      />

      <section className="admin-card">
        <h2>Список заявок</h2>
        {bookings.length === 0 ? (
          <p>Заявок нет.</p>
        ) : (
          <BookingTable
            bookings={bookings}
            cars={cars}
            openBookingId={Number.isInteger(id) && id > 0 ? id : undefined}
            sessions={sessions}
          />
        )}
      </section>
    </main>
  );
}
