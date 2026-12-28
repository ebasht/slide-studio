"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  cancelSessionAction,
  createSessionAction,
  updateSessionAction,
  type ActionState,
} from "@/app/admin/actions";
import { BookingTable, CreateBookingDialog } from "@/app/admin/bookings/booking-forms";
import type { AdminBooking } from "@/lib/booking/bookings";
import type { FleetCar } from "@/lib/booking/fleet";
import type { AdminSession, PublicSession } from "@/lib/booking/sessions";
import { defaultCapacity, defaultTimes } from "@/lib/booking/time";
import type { Venue } from "@/lib/booking/types";

const initialState: ActionState = {};

const VENUE_LABEL: Record<Venue, string> = {
  dmitrov: "Полигон",
  dzerzhinsky: "Дзержинский",
};

function VenueOptions() {
  return (
    <>
      <option value="dmitrov">Полигон</option>
      <option value="dzerzhinsky">Дзержинский</option>
    </>
  );
}

export function CreateSessionPanel({
  defaultDate,
  defaultVenue,
}: {
  defaultDate: string;
  defaultVenue: Venue;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button className="button button-accent" type="button" onClick={() => setOpen(true)}>
        Новое занятие
      </button>
      {open ? (
        <CreateSessionDialog
          defaultDate={defaultDate}
          defaultVenue={defaultVenue}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function CreateSessionDialog({
  defaultDate,
  defaultVenue,
  onClose,
}: {
  defaultDate: string;
  defaultVenue: Venue;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const ignoreCloseRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    ignoreCloseRef.current = false;
    if (!dialog.open) dialog.showModal();
    return () => {
      ignoreCloseRef.current = true;
    };
  }, []);

  return (
    <dialog
      className="booking-dialog"
      ref={dialogRef}
      aria-labelledby="admin-session-dialog-title"
      onClose={() => {
        if (!ignoreCloseRef.current) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="booking-dialog-body">
        <button className="close" type="button" aria-label="Закрыть" onClick={onClose}>
          ×
        </button>
        <h2 id="admin-session-dialog-title">Новое занятие</h2>
        <CreateSessionForm defaultDate={defaultDate} defaultVenue={defaultVenue} onSuccess={onClose} />
      </div>
    </dialog>
  );
}

export function CreateSessionForm({
  defaultDate,
  defaultVenue = "dmitrov",
  onSuccess,
}: {
  defaultDate: string;
  defaultVenue?: Venue;
  onSuccess?: () => void;
}) {
  const [state, action, pending] = useActionState(createSessionAction, initialState);
  const wasPending = useRef(false);
  const [venue, setVenue] = useState<Venue>(defaultVenue);
  const [date, setDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState(defaultTimes(defaultVenue).startTime);
  const [endTime, setEndTime] = useState(defaultTimes(defaultVenue).endTime);
  const [capacity, setCapacity] = useState(defaultCapacity(defaultVenue));

  useEffect(() => {
    if (wasPending.current && !pending && !state.error) onSuccess?.();
    wasPending.current = pending;
  }, [pending, state.error, onSuccess]);

  function changeVenue(next: Venue) {
    const times = defaultTimes(next);
    setVenue(next);
    setStartTime(times.startTime);
    setEndTime(times.endTime);
    setCapacity(defaultCapacity(next));
  }

  return (
    <form className="admin-form admin-inline" action={action}>
      <label>
        Площадка
        <select
          name="venue"
          value={venue}
          onChange={(event) => changeVenue(event.target.value as Venue)}
        >
          <VenueOptions />
        </select>
      </label>
      <label>
        Дата
        <input
          type="date"
          name="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          required
        />
      </label>
      <label>
        Начало
        <input
          type="time"
          name="startTime"
          value={startTime}
          onChange={(event) => setStartTime(event.target.value)}
          required
        />
      </label>
      <label>
        Конец
        <input
          type="time"
          name="endTime"
          value={endTime}
          onChange={(event) => setEndTime(event.target.value)}
          required
        />
      </label>
      <label>
        Лимит мест
        <input
          type="number"
          name="capacity"
          min={0}
          value={capacity}
          onChange={(event) => setCapacity(Number(event.target.value))}
          required
        />
      </label>
      <button className="button button-accent" type="submit" disabled={pending}>
        Создать
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

function CancelSessionForm({ id }: { id: number }) {
  const [state, action, pending] = useActionState(cancelSessionAction, initialState);

  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button className="button admin-danger" type="submit" disabled={pending}>
        Отменить
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

export function SessionRow({
  item,
  bookings,
  sessions,
  cars,
}: {
  item: AdminSession;
  bookings: AdminBooking[];
  sessions: PublicSession[];
  cars: FleetCar[];
}) {
  const [state, action, pending] = useActionState(updateSessionAction, initialState);
  const [bookingOpen, setBookingOpen] = useState(false);
  const cancelled = item.status === "cancelled";

  return (
    <li className="admin-row admin-session-row">
      <div className="admin-session-meta">
        <p>
          <strong>
            {item.date} · {item.startTime}–{item.endTime}
          </strong>
        </p>
        <p>
          {VENUE_LABEL[item.venue]}
          {cancelled ? " · отменено" : ""}
          {item.ended && !cancelled ? " · прошло" : ""}
        </p>
        <p>
          Свободно мест: {item.remainingSeats} из {item.capacity}
          {" · "}
          Ждут решения: {item.pendingCount}
        </p>
      </div>

      {item.canEdit ? (
        <form className="admin-form admin-inline" action={action}>
          <input type="hidden" name="id" value={item.id} />
          <label>
            Площадка
            <select name="venue" defaultValue={item.venue}>
              <VenueOptions />
            </select>
          </label>
          <label>
            Дата
            <input type="date" name="date" defaultValue={item.date} required />
          </label>
          <label>
            Начало
            <input type="time" name="startTime" defaultValue={item.startTime} required />
          </label>
          <label>
            Конец
            <input type="time" name="endTime" defaultValue={item.endTime} required />
          </label>
          <label>
            Лимит мест
            <input type="number" name="capacity" min={0} defaultValue={item.capacity} required />
          </label>
          <button className="button button-outline" type="submit" disabled={pending}>
            Сохранить
          </button>
          {state.error ? <p className="admin-error">{state.error}</p> : null}
        </form>
      ) : cancelled ? (
        <p className="admin-session-locked">Занятие отменено</p>
      ) : (
        <form className="admin-form admin-inline" action={action}>
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="venue" value={item.venue} />
          <input type="hidden" name="date" value={item.date} />
          <input type="hidden" name="startTime" value={item.startTime} />
          <input type="hidden" name="endTime" value={item.endTime} />
          <label>
            Лимит мест
            <input
              type="number"
              name="capacity"
              min={item.occupyingCount}
              defaultValue={item.capacity}
              required
            />
          </label>
          <button className="button button-outline" type="submit" disabled={pending}>
            Сохранить
          </button>
          {state.error ? <p className="admin-error">{state.error}</p> : null}
        </form>
      )}

      <div className="admin-session-participants">
        <div className="admin-section-head">
          <h3>Участники</h3>
          {bookings.some((booking) => booking.status === "pending" || booking.status === "confirmed") ? (
            <a
              className="button button-outline"
              href={`/admin/schedule/participants?session=${item.id}`}
            >
              Скачать список
            </a>
          ) : null}
        </div>
        {bookings.length === 0 ? (
          <p>Участников нет.</p>
        ) : (
          <BookingTable bookings={bookings} cars={cars} sessions={sessions} />
        )}
      </div>

      {!cancelled && !item.ended && (item.remainingSeats > 0 || item.capacity === 0) ? (
        <p>
          <button className="button button-outline" type="button" onClick={() => setBookingOpen(true)}>
            Записать ученика
          </button>
        </p>
      ) : null}

      {bookingOpen ? (
        <CreateBookingDialog
          defaultSessionId={item.id}
          lockSession
          sessions={sessions}
          onClose={() => setBookingOpen(false)}
        />
      ) : null}

      {!cancelled ? <CancelSessionForm id={item.id} /> : null}
    </li>
  );
}
