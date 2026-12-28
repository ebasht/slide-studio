"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  approveBookingAction,
  cancelBookingAction,
  changeBookingCarAction,
  createAdminBookingAction,
  listAdminFreeCarsAction,
  rejectBookingAction,
  retryFailedNotificationsAction,
  transferBookingAction,
  updateBookingDetailsAction,
  type ActionState,
} from "@/app/admin/actions";
import { PhoneInput, TelegramNickInput } from "@/components/contact-inputs";
import { useSeatHold } from "@/components/seat-hold";
import type { AdminBooking } from "@/lib/booking/bookings";
import type { FleetCar } from "@/lib/booking/fleet";
import type { PublicSession } from "@/lib/booking/sessions";
import { formatDayMonth, formatTimeRange, venueLabel } from "@/lib/schedule-format";
import type { BookingStatus, CarMode } from "@/lib/booking/types";

const initialState: ActionState = {};

function adminCanBookSession(session: PublicSession) {
  return !session.isFull || session.capacity === 0;
}

function adminSeatLabel(session: PublicSession) {
  if (session.capacity === 0) return "лимит 0";
  return `свободно ${session.capacity - session.occupyingCount}`;
}

const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "На рассмотрении",
  confirmed: "Подтверждена",
  rejected: "Отклонена",
  cancelled: "Отмена",
};

const SOURCE_LABEL = {
  site: "сайт",
  admin: "админка",
} as const;

const EVENT_LABEL: Record<string, string> = {
  created: "создана",
  approved: "одобрена",
  rejected: "отклонена",
  cancelled: "отменена",
  transferred: "перенесена",
  car_changed: "машина изменена",
  details_updated: "данные обновлены",
};

const CHANNEL_LABEL: Record<string, string> = {
  email: "почта",
  email_admin: "почта администратору",
  telegram_student: "Telegram ученику",
  telegram_staff: "Telegram сотрудникам",
};

const NOTIFY_EVENT_LABEL: Record<string, string> = {
  received: "заявка принята",
  approved: "заявка одобрена",
  rejected: "заявка отклонена",
  transferred: "перенос",
  car_changed: "смена машины",
  cancelled: "отмена",
};

function sessionLabel(session: Pick<PublicSession, "date" | "startTime" | "endTime" | "venue">) {
  return `${formatDayMonth(session.date)} · ${formatTimeRange(session.startTime, session.endTime)} · ${venueLabel(session.venue)}`;
}

function carLabel(booking: AdminBooking) {
  if (booking.carMode === "rental") {
    const car = [booking.fleetCarName, booking.fleetCarPlate].filter(Boolean).join(" ");
    return car ? `Аренда: ${car}` : "Аренда";
  }
  return [booking.ownMake, booking.ownModel, booking.ownPlate].filter(Boolean).join(" ") || "Своя машина";
}

function occupying(status: BookingStatus) {
  return status === "pending" || status === "confirmed";
}

function TelegramNickLink({ nick }: { nick: string }) {
  const clean = nick.replace(/^@/, "");
  return (
    <a href={`https://t.me/${encodeURIComponent(clean)}`} target="_blank" rel="noreferrer">
      @{clean}
    </a>
  );
}

function ActionButton({
  action,
  id,
  label,
  danger,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  id: number;
  label: string;
  danger?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  return (
    <form action={formAction}>
      <input type="hidden" name="id" value={id} />
      <button className={danger ? "button admin-danger" : "button button-outline"} type="submit" disabled={pending}>
        {label}
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

function RejectForm({ id }: { id: number }) {
  const [state, action, pending] = useActionState(rejectBookingAction, initialState);
  return (
    <form className="admin-form admin-booking-form admin-booking-form-reject" action={action}>
      <input type="hidden" name="id" value={id} />
      <label>
        Причина отказа
        <textarea name="rejectReason" required rows={2} />
      </label>
      <button className="button admin-danger" type="submit" disabled={pending}>
        Отклонить
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

function CancelForm({ id }: { id: number }) {
  const [state, action, pending] = useActionState(cancelBookingAction, initialState);
  return (
    <form className="admin-form admin-booking-form admin-booking-form-cancel" action={action}>
      <input type="hidden" name="id" value={id} />
      <label>
        Причина отмены
        <textarea name="cancelReason" required rows={2} />
      </label>
      <button className="button admin-danger" type="submit" disabled={pending}>
        Отменить
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

function TransferForm({
  booking,
  sessions,
}: {
  booking: AdminBooking;
  sessions: PublicSession[];
}) {
  const [state, action, pending] = useActionState(transferBookingAction, initialState);
  const options = sessions.filter(
    (session) => session.id !== booking.sessionId && adminCanBookSession(session),
  );
  if (options.length === 0) {
    return <p className="admin-session-locked">Нет другого открытого занятия со свободным местом.</p>;
  }
  return (
    <form className="admin-form admin-booking-form admin-booking-form-transfer" action={action}>
      <input type="hidden" name="id" value={booking.id} />
      <label>
        Перенести на
        <select name="sessionId" defaultValue={options[0]?.id} required>
          {options.map((session) => (
            <option key={session.id} value={session.id}>
              {sessionLabel(session)} · {adminSeatLabel(session)}
            </option>
          ))}
        </select>
      </label>
      <button className="button button-outline" type="submit" disabled={pending}>
        Перенести
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

function ChangeCarForm({ booking, cars }: { booking: AdminBooking; cars: FleetCar[] }) {
  const [state, action, pending] = useActionState(changeBookingCarAction, initialState);
  const [carMode, setCarMode] = useState<CarMode>(booking.carMode);
  const [freeCars, setFreeCars] = useState<FleetCar[]>(cars);

  useEffect(() => {
    let cancelled = false;
    listAdminFreeCarsAction(booking.sessionId, booking.id).then((next) => {
      if (!cancelled) setFreeCars(next);
    });
    return () => {
      cancelled = true;
    };
  }, [booking.id, booking.sessionId]);

  const rentalOptions =
    booking.fleetCarId && !freeCars.some((car) => car.id === booking.fleetCarId)
      ? [
          ...freeCars,
          {
            id: booking.fleetCarId,
            slug: "current",
            name: booking.fleetCarName ?? "Текущая машина",
            gearbox: "",
            image: "",
            rentable: true,
            plate: booking.fleetCarPlate ?? "",
          },
        ]
      : freeCars;

  return (
    <form
      className={`admin-form admin-booking-form ${carMode === "rental" ? "admin-booking-form-car" : "admin-booking-form-own"}`}
      action={action}
    >
      <input type="hidden" name="id" value={booking.id} />
      <label>
        Машина
        <select
          name="carMode"
          value={carMode}
          onChange={(event) => setCarMode(event.target.value as CarMode)}
        >
          <option value="own">Своя</option>
          <option value="rental">Аренда</option>
        </select>
      </label>
      {carMode === "own" ? (
        <>
          <label>
            Марка
            <input name="ownMake" defaultValue={booking.ownMake ?? ""} required />
          </label>
          <label>
            Модель
            <input name="ownModel" defaultValue={booking.ownModel ?? ""} required />
          </label>
          <label>
            Госномер
            <input name="ownPlate" defaultValue={booking.ownPlate ?? ""} required />
          </label>
        </>
      ) : (
        <label>
          Машина автопарка
          <select name="fleetCarId" defaultValue={booking.fleetCarId ?? rentalOptions[0]?.id} required>
            {rentalOptions.map((car) => (
              <option key={car.id} value={car.id}>
                {car.name}
                {car.plate ? ` · ${car.plate}` : ""}
                {car.gearbox ? ` · ${car.gearbox}` : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      <button className="button button-outline" type="submit" disabled={pending}>
        Сменить машину
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

function DetailsForm({ booking }: { booking: AdminBooking }) {
  const [state, action, pending] = useActionState(updateBookingDetailsAction, initialState);
  return (
    <form className="admin-form admin-booking-form admin-booking-form-details" action={action}>
      <input type="hidden" name="id" value={booking.id} />
      <label>
        ФИО
        <input name="fullName" defaultValue={booking.fullName} required />
      </label>
      <label>
        Телефон
        <PhoneInput name="phone" defaultValue={booking.phone} required />
      </label>
      <label>
        Почта
        <input name="email" type="email" defaultValue={booking.email} required />
      </label>
      <label>
        Telegram
        <TelegramNickInput name="telegramNick" defaultValue={booking.telegramNick ?? ""} required />
      </label>
      <label>
        Комментарий
        <input name="comment" defaultValue={booking.comment ?? ""} />
      </label>
      <button className="button button-outline" type="submit" disabled={pending}>
        Сохранить данные
      </button>
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}

function BookingDetails({
  booking,
  sessions,
  cars,
}: {
  booking: AdminBooking;
  sessions: PublicSession[];
  cars: FleetCar[];
}) {
  return (
    <div className="admin-booking-card admin-booking-detail-panel">
      <div className="admin-session-meta">
        <p>
          {booking.phone} · {booking.email}
          {booking.telegramNick ? (
            <>
              {" · "}
              <TelegramNickLink nick={booking.telegramNick} />
            </>
          ) : null}
        </p>
        {booking.comment ? <p>Комментарий: {booking.comment}</p> : null}
        {booking.rejectReason ? <p>Причина отказа: {booking.rejectReason}</p> : null}
        {booking.cancelReason ? <p>Причина отмены: {booking.cancelReason}</p> : null}
        <p>Источник: {SOURCE_LABEL[booking.source]}</p>
        {booking.events.length > 0 ? (
          <p>
            История:{" "}
            {booking.events.map((event) => EVENT_LABEL[event.kind] ?? event.kind).join(" → ")}
          </p>
        ) : null}
        {booking.failedNotifications.length > 0 ? (
          <div className="admin-notify-failed">
            <p>Не доставлены уведомления:</p>
            <ul>
              {booking.failedNotifications.map((row) => (
                <li key={`${row.channel}-${row.event}-${row.createdAt}`}>
                  {CHANNEL_LABEL[row.channel] ?? row.channel}
                  {" · "}
                  {NOTIFY_EVENT_LABEL[row.event] ?? row.event}
                  {row.error ? ` · ${row.error}` : ""}
                </li>
              ))}
            </ul>
            <ActionButton
              action={retryFailedNotificationsAction}
              id={booking.id}
              label="Отправить повторно"
            />
          </div>
        ) : null}
      </div>

      <div className="admin-booking-actions">
        {booking.status === "pending" ? (
          <>
            <ActionButton action={approveBookingAction} id={booking.id} label="Одобрить" />
            <RejectForm id={booking.id} />
          </>
        ) : null}
        {occupying(booking.status) ? <CancelForm id={booking.id} /> : null}
      </div>

      {occupying(booking.status) ? (
        <>
          <TransferForm booking={booking} sessions={sessions} />
          <ChangeCarForm booking={booking} cars={cars} />
        </>
      ) : null}
      <DetailsForm booking={booking} />
    </div>
  );
}

function BookingTableRow({
  booking,
  sessions,
  cars,
  defaultOpen,
}: {
  booking: AdminBooking;
  sessions: PublicSession[];
  cars: FleetCar[];
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const detailsId = `booking-details-${booking.id}`;

  return (
    <>
      <tr>
        <td>#{booking.id}</td>
        <td>{booking.fullName}</td>
        <td>
          <span className="admin-table-primary">{formatDayMonth(booking.date)}</span>
          <span className="admin-table-secondary">
            {formatTimeRange(booking.startTime, booking.endTime)} · {venueLabel(booking.venue)}
            {booking.sessionStatus === "cancelled" ? " · занятие отменено" : ""}
          </span>
        </td>
        <td>
          <span className="admin-table-primary">{booking.phone}</span>
          <span className="admin-table-secondary">{booking.email}</span>
          {booking.telegramNick ? (
            <span className="admin-table-secondary">
              <TelegramNickLink nick={booking.telegramNick} />
            </span>
          ) : null}
        </td>
        <td>{carLabel(booking)}</td>
        <td>
          <span className="admin-table-primary">{STATUS_LABEL[booking.status]}</span>
          {booking.failedNotifications.length > 0 ? (
            <span className="admin-table-warn">уведомления не доставлены</span>
          ) : null}
        </td>
        <td>
          <button
            className="button button-outline admin-table-action"
            type="button"
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? "Скрыть" : "Открыть"}
          </button>
        </td>
      </tr>
      {open ? (
        <tr className="admin-booking-detail" id={detailsId}>
          <td colSpan={7}>
            <BookingDetails booking={booking} sessions={sessions} cars={cars} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

export function BookingTable({
  bookings,
  sessions,
  cars,
  openBookingId,
}: {
  bookings: AdminBooking[];
  sessions: PublicSession[];
  cars: FleetCar[];
  openBookingId?: number;
}) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <colgroup>
          <col className="admin-col-id" />
          <col className="admin-col-name" />
          <col className="admin-col-session" />
          <col className="admin-col-contacts" />
          <col className="admin-col-car" />
          <col className="admin-col-status" />
          <col className="admin-col-actions" />
        </colgroup>
        <thead>
          <tr>
            <th>№</th>
            <th>Ученик</th>
            <th>Занятие</th>
            <th>Контакты</th>
            <th>Машина</th>
            <th>Статус</th>
            <th>Действия</th>
          </tr>
        </thead>
        <tbody>
          {bookings.map((booking) => (
            <BookingTableRow
              booking={booking}
              cars={cars}
              defaultOpen={openBookingId === booking.id}
              key={booking.id}
              sessions={sessions}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CreateBookingPanel({
  sessions,
  defaultSessionId,
}: {
  sessions: PublicSession[];
  defaultSessionId?: number;
}) {
  const [open, setOpen] = useState(Boolean(defaultSessionId));

  return (
    <>
      <p className="admin-create-booking">
        <button className="button button-accent" type="button" onClick={() => setOpen(true)}>
          Создать заявку
        </button>
      </p>
      {open ? (
        <CreateBookingDialog
          defaultSessionId={defaultSessionId}
          sessions={sessions}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

export type BookingStudentDefaults = {
  fullName: string;
  phone: string;
  email: string;
  telegramNick?: string | null;
};

export type BookingCarDefaults = {
  carMode: CarMode;
  ownMake?: string | null;
  ownModel?: string | null;
  ownPlate?: string | null;
  fleetCarId?: number | null;
  fleetCarName?: string | null;
};

export function CreateBookingDialog({
  sessions,
  defaultSessionId,
  lockSession = false,
  defaultStudent,
  defaultCar,
  onClose,
}: {
  sessions: PublicSession[];
  defaultSessionId?: number;
  lockSession?: boolean;
  defaultStudent?: BookingStudentDefaults;
  defaultCar?: BookingCarDefaults;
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
      aria-labelledby="admin-booking-dialog-title"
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
        <h2 id="admin-booking-dialog-title">Новая заявка</h2>
        <ManualBookingForm
          defaultSessionId={defaultSessionId}
          lockSession={lockSession}
          defaultStudent={defaultStudent}
          defaultCar={defaultCar}
          sessions={sessions}
          onSuccess={onClose}
        />
      </div>
    </dialog>
  );
}

export function ManualBookingForm({
  sessions,
  defaultSessionId,
  lockSession = false,
  defaultStudent,
  defaultCar,
  onSuccess,
}: {
  sessions: PublicSession[];
  defaultSessionId?: number;
  lockSession?: boolean;
  defaultStudent?: BookingStudentDefaults;
  defaultCar?: BookingCarDefaults;
  onSuccess?: () => void;
}) {
  const openSessions = sessions.filter(adminCanBookSession);
  const [state, action, pending] = useActionState(createAdminBookingAction, initialState);
  const [sessionId, setSessionId] = useState(defaultSessionId ?? openSessions[0]?.id ?? 0);
  const selectedSession =
    sessions.find((session) => session.id === sessionId) ??
    openSessions.find((session) => session.id === sessionId);
  const [carMode, setCarMode] = useState<CarMode>(defaultCar?.carMode ?? "own");
  const [fleetCarId, setFleetCarId] = useState(defaultCar?.fleetCarId ?? 0);
  const [cars, setCars] = useState<FleetCar[]>([]);
  const skipHold = selectedSession?.capacity === 0;
  const hold = useSeatHold(skipHold || sessionId <= 0 ? null : sessionId);
  const wasPending = useRef(false);
  const fleetOptions: { id: number; name: string; gearbox: string; plate: string }[] =
    fleetCarId && !cars.some((car) => car.id === fleetCarId)
      ? [
          ...cars,
          {
            id: fleetCarId,
            name: defaultCar?.fleetCarName || "Машина ученика",
            gearbox: "",
            plate: "",
          },
        ]
      : cars;

  useEffect(() => {
    let cancelled = false;
    const request = sessionId
      ? listAdminFreeCarsAction(sessionId)
      : Promise.resolve([] as FleetCar[]);
    request.then((next) => {
      if (!cancelled) setCars(next);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  useEffect(() => {
    if (wasPending.current && !pending && !state.error) onSuccess?.();
    wasPending.current = pending;
  }, [pending, state.error, onSuccess]);

  if (openSessions.length === 0) {
    return <p>Нет открытых занятий, куда можно записать ученика.</p>;
  }

  return (
    <form className="admin-form" action={action}>
      {lockSession && selectedSession ? (
        <>
          <label>
            Дата
            <input readOnly value={formatDayMonth(selectedSession.date)} />
          </label>
          <label>
            Занятие
            <input
              readOnly
              value={`${formatTimeRange(selectedSession.startTime, selectedSession.endTime)} · ${venueLabel(selectedSession.venue)}`}
            />
          </label>
          <input type="hidden" name="sessionId" value={selectedSession.id} />
          <input type="hidden" name="holdToken" value={hold.token} />
        </>
      ) : (
        <label>
          Занятие
          <select
            name="sessionId"
            value={sessionId}
            onChange={(event) => setSessionId(Number(event.target.value))}
            required
          >
            {openSessions.map((session) => (
              <option key={session.id} value={session.id}>
                {sessionLabel(session)} · {adminSeatLabel(session)}
              </option>
            ))}
          </select>
          <input type="hidden" name="holdToken" value={hold.token} />
        </label>
      )}
      <label>
        ФИО
        <input name="fullName" defaultValue={defaultStudent?.fullName ?? ""} required />
      </label>
      <label>
        Телефон
        <PhoneInput name="phone" defaultValue={defaultStudent?.phone ?? ""} required />
      </label>
      <label>
        Почта
        <input name="email" type="email" defaultValue={defaultStudent?.email ?? ""} required />
      </label>
      <label>
        Telegram
        <TelegramNickInput name="telegramNick" defaultValue={defaultStudent?.telegramNick ?? ""} required />
      </label>
      <label>
        Машина
        <select
          name="carMode"
          value={carMode}
          onChange={(event) => setCarMode(event.target.value as CarMode)}
        >
          <option value="own">Своя</option>
          <option value="rental">Аренда</option>
        </select>
      </label>
      {carMode === "own" ? (
        <>
          <label>
            Марка
            <input name="ownMake" defaultValue={defaultCar?.ownMake ?? ""} required />
          </label>
          <label>
            Модель
            <input name="ownModel" defaultValue={defaultCar?.ownModel ?? ""} required />
          </label>
          <label>
            Госномер
            <input name="ownPlate" defaultValue={defaultCar?.ownPlate ?? ""} required />
          </label>
        </>
      ) : (
        <label>
          Машина автопарка
          <select
            name="fleetCarId"
            required
            value={fleetCarId || fleetOptions[0]?.id || ""}
            onChange={(event) => setFleetCarId(Number(event.target.value))}
          >
            {fleetOptions.map((car) => (
              <option key={car.id} value={car.id}>
                {[car.name, car.plate, car.gearbox].filter(Boolean).join(" · ")}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Комментарий
        <input name="comment" />
      </label>
      <button
        className="button button-accent"
        type="submit"
        disabled={pending || (!skipHold && (!hold.ready || Boolean(hold.error)))}
      >
        Записать
      </button>
      {!skipHold && hold.error ? <p className="admin-error">{hold.error}</p> : null}
      {state.error ? <p className="admin-error">{state.error}</p> : null}
    </form>
  );
}
