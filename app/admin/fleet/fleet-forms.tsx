"use client";

import { useActionState } from "react";
import {
  createFleetCarAction,
  deleteFleetCarAction,
  setFleetCarRentableAction,
  type ActionState,
} from "@/app/admin/actions";
import type { FleetCarWithBookings } from "@/lib/booking/fleet";
import { formatDayMonth, formatTimeRange, venueLabel } from "@/lib/schedule-format";
import type { BookingStatus } from "@/lib/booking/types";

const initialState: ActionState = {};

const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "На рассмотрении",
  confirmed: "Подтверждена",
  rejected: "Отклонена",
  cancelled: "Отмена",
};

export function CreateFleetCarForm() {
  const [state, action, pending] = useActionState(createFleetCarAction, initialState);
  return (
    <form className="admin-form admin-inline" action={action}>
      <label>
        Название
        <input name="name" required />
      </label>
      <label>
        Коробка
        <select name="gearbox" defaultValue="МКПП" required>
          <option value="МКПП">МКПП</option>
          <option value="АКПП">АКПП</option>
        </select>
      </label>
      <label>
        Путь к фото
        <input name="image" placeholder="/cars/example.webp" required />
      </label>
      <label>
        Госномер
        <input name="plate" required />
      </label>
      <label>
        Slug
        <input name="slug" required />
      </label>
      <button className="button button-accent" type="submit" disabled={pending}>
        Добавить
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

function RentableForm({ id, rentable }: { id: number; rentable: boolean }) {
  const [state, action, pending] = useActionState(setFleetCarRentableAction, initialState);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="rentable" value={rentable ? "false" : "true"} />
      <button className="button button-outline" type="submit" disabled={pending}>
        {rentable ? "Скрыть из аренды" : "Вернуть в аренду"}
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

function DeleteFleetCarForm({ id }: { id: number }) {
  const [state, action, pending] = useActionState(deleteFleetCarAction, initialState);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button className="button admin-danger" type="submit" disabled={pending}>
        Удалить
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

export function FleetCarCard({ car }: { car: FleetCarWithBookings }) {
  const canDelete = car.bookings.length === 0;
  return (
    <li className="admin-card admin-booking-card">
      <div className="admin-session-meta">
        <p>
          <strong>{car.name}</strong>
        </p>
        <p>
          {car.gearbox} · {car.plate} · {car.slug}
        </p>
        <p>{car.image}</p>
        <p>{car.rentable ? "Доступна для аренды" : "Скрыта из аренды"}</p>
      </div>
      {car.bookings.length === 0 ? (
        <p>Текущих броней нет.</p>
      ) : (
        <ul className="admin-student-bookings">
          {car.bookings.map((booking) => (
            <li key={booking.id}>
              #{booking.id} · {booking.studentName} · {formatDayMonth(booking.date)} ·{" "}
              {formatTimeRange(booking.startTime, booking.endTime)} · {venueLabel(booking.venue)} ·{" "}
              {STATUS_LABEL[booking.status]}
            </li>
          ))}
        </ul>
      )}
      <div className="admin-booking-actions">
        <RentableForm id={car.id} rentable={car.rentable} />
        {canDelete ? <DeleteFleetCarForm id={car.id} /> : null}
      </div>
      {!canDelete ? (
        <p className="admin-session-locked">Машину с активными бронями можно только скрыть</p>
      ) : null}
    </li>
  );
}
