"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { createStudentAction, type ActionState } from "@/app/admin/actions";
import {
  CreateBookingDialog,
  type BookingCarDefaults,
} from "@/app/admin/bookings/booking-forms";
import { PhoneInput, TelegramNickInput } from "@/components/contact-inputs";
import type { PublicSession } from "@/lib/booking/sessions";
import type { AdminStudent, StudentBooking } from "@/lib/booking/students";
import type { BookingStatus } from "@/lib/booking/types";
import { formatDayMonth, formatTimeRange, venueLabel } from "@/lib/schedule-format";

const initialState: ActionState = {};

const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "На рассмотрении",
  confirmed: "Подтверждена",
  rejected: "Отклонена",
  cancelled: "Отмена",
};

export function CreateStudentForm() {
  const [state, action, pending] = useActionState(createStudentAction, initialState);
  return (
    <form className="admin-form admin-inline" action={action}>
      <label>
        ФИО
        <input name="fullName" required />
      </label>
      <label>
        Телефон
        <PhoneInput name="phone" required />
      </label>
      <label>
        Почта
        <input name="email" type="email" required />
      </label>
      <label>
        Telegram
        <TelegramNickInput name="telegramNick" required />
      </label>
      <button className="button button-accent" type="submit" disabled={pending}>
        Добавить
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

function bookingCarDefaults(booking: StudentBooking): BookingCarDefaults {
  return {
    carMode: booking.carMode,
    ownMake: booking.ownMake,
    ownModel: booking.ownModel,
    ownPlate: booking.ownPlate,
    fleetCarId: booking.fleetCarId,
    fleetCarName: booking.carMode === "rental" ? booking.fleetCarName : null,
  };
}

function EnrollButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="button button-outline admin-table-action" type="button" onClick={onClick}>
      Записать на занятие
    </button>
  );
}

const VISIBLE_VISITS = 3;

function StudentTableRow({
  student,
  sessions,
}: {
  student: AdminStudent;
  sessions: PublicSession[];
}) {
  const [enrollBookingId, setEnrollBookingId] = useState<number | "none" | null>(null);
  const [visitsOpen, setVisitsOpen] = useState(false);
  const enrollBooking =
    typeof enrollBookingId === "number"
      ? student.bookings.find((booking) => booking.id === enrollBookingId)
      : undefined;
  const canCollapse = student.bookings.length > VISIBLE_VISITS;
  const visibleBookings =
    canCollapse && !visitsOpen ? student.bookings.slice(0, VISIBLE_VISITS) : student.bookings;

  return (
    <tr>
      <td>
        <span className="admin-table-primary">{student.fullName}</span>
        <span className="admin-table-secondary">
          {student.phone} · {student.email}
          {student.telegramNick ? ` · @${student.telegramNick.replace(/^@/, "")}` : ""}
        </span>
        <span className="admin-table-secondary">Посещения: {student.visitCount}</span>
        {student.bookings.length === 0 ? (
          <div className="admin-student-visit">
            <p className="admin-student-empty">Заявок нет.</p>
            <EnrollButton onClick={() => setEnrollBookingId("none")} />
          </div>
        ) : (
          <>
            <ul className="admin-student-visits">
              {visibleBookings.map((booking) => (
                <li className="admin-student-visit" key={booking.id}>
                  <p>
                    <Link href={`/admin/bookings?id=${booking.id}`}>
                      #{booking.id} · {formatDayMonth(booking.date)} ·{" "}
                      {formatTimeRange(booking.startTime, booking.endTime)} · {venueLabel(booking.venue)}
                    </Link>
                    {" · "}
                    {STATUS_LABEL[booking.status]}
                    {" · "}
                    {booking.carLabel}
                  </p>
                  <EnrollButton onClick={() => setEnrollBookingId(booking.id)} />
                </li>
              ))}
            </ul>
            {canCollapse ? (
              <button
                className="button button-outline admin-student-visits-toggle"
                type="button"
                aria-expanded={visitsOpen}
                onClick={() => setVisitsOpen((value) => !value)}
              >
                {visitsOpen ? "Свернуть" : "Развернуть"}
              </button>
            ) : null}
          </>
        )}
        {enrollBookingId !== null ? (
          <CreateBookingDialog
            defaultStudent={{
              fullName: student.fullName,
              phone: student.phone,
              email: student.email,
              telegramNick: student.telegramNick,
            }}
            defaultCar={enrollBooking ? bookingCarDefaults(enrollBooking) : undefined}
            sessions={sessions}
            onClose={() => setEnrollBookingId(null)}
          />
        ) : null}
      </td>
    </tr>
  );
}

export function StudentTable({
  students,
  sessions,
}: {
  students: AdminStudent[];
  sessions: PublicSession[];
}) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table admin-student-table">
        <thead>
          <tr>
            <th>Ученик</th>
          </tr>
        </thead>
        <tbody>
          {students.map((student) => (
            <StudentTableRow key={student.id} sessions={sessions} student={student} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
