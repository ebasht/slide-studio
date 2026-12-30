import { io } from "next/cache";
import type { PoolClient } from "pg";
import { ensureDb } from "@/lib/db";
import {
  activeStatuses,
  carIsTaken,
  isPublicBookingVenue,
  occupyingStatuses,
  sessionIsFull,
} from "@/lib/booking/rules";
import { normalizeTelegramNick } from "@/lib/booking/contact-format";
import { normalizePhone, upsertStudentRow } from "@/lib/booking/students";
import { sessionHasEnded } from "@/lib/booking/time";
import type { BookingSource, BookingStatus, CarMode, SessionSlot, SessionStatus, Venue } from "@/lib/booking/types";
import { listFailedNotifications } from "@/lib/notify/dispatch";
import { requestSheetsSync } from "@/lib/sheets/sync";

export type SiteBookingInput = {
  sessionId: number;
  fullName: string;
  phone: string;
  email: string;
  telegramNick?: string | null;
  carMode: CarMode | string;
  ownMake?: string | null;
  ownModel?: string | null;
  ownPlate?: string | null;
  fleetCarId?: number | null;
  comment?: string | null;
  consent?: boolean;
};

export type AdminBookingInput = Omit<SiteBookingInput, "consent">;

type BookingWrite = {
  status: Extract<BookingStatus, "pending" | "confirmed">;
  source: BookingSource;
  requireConsent: boolean;
};

type SessionLockRow = {
  id: number;
  venue: Venue;
  date: string;
  start_time: string;
  end_time: string;
  capacity: number;
  status: SessionStatus;
};

const EMAIL_ERROR = "Укажите почту";
const TELEGRAM_ERROR = "Укажите ник Telegram";
const CONSENT_ERROR = "Нужно согласие на обработку персональных данных";
const NAME_ERROR = "Укажите ФИО";
const PHONE_ERROR = "Укажите телефон";
const SESSION_ERROR = "Укажите занятие";
const SESSION_MISSING_ERROR = "Занятие не найдено";
const SESSION_CANCELLED_ERROR = "Занятие отменено";
const SESSION_ENDED_ERROR = "Занятие уже прошло";
const VENUE_CLOSED_ERROR = "Запись на эту площадку через сайт недоступна";
const SESSION_FULL_ERROR = "На это занятие мест нет";
const CAR_MODE_ERROR = "Выберите свою машину или аренду";
const OWN_CAR_ERROR = "Укажите марку, модель и госномер";
const RENTAL_CAR_ERROR = "Выберите машину из автопарка";
const RENTAL_MISSING_ERROR = "Машина недоступна для аренды";
const RENTAL_TAKEN_ERROR = "Выбранная машина занята";
const DUPLICATE_BOOKING_ERROR = "Вы уже записаны на это занятие";

function trim(value: string | null | undefined) {
  return String(value ?? "").trim();
}

function emptyToNull(value: string | null | undefined) {
  const trimmed = trim(value);
  return trimmed ? trimmed : null;
}

function isCarMode(value: string): value is CarMode {
  return value === "own" || value === "rental";
}

export function validateBookingInput(
  input: SiteBookingInput | AdminBookingInput,
  options: { requireConsent: boolean },
): { error: string } | null {
  if (!Number.isInteger(input.sessionId) || input.sessionId <= 0) {
    return { error: SESSION_ERROR };
  }
  if (!trim(input.fullName)) {
    return { error: NAME_ERROR };
  }
  if (!normalizePhone(input.phone)) {
    return { error: PHONE_ERROR };
  }
  if (!trim(input.email)) {
    return { error: EMAIL_ERROR };
  }
  if (!normalizeTelegramNick(input.telegramNick)) {
    return { error: TELEGRAM_ERROR };
  }
  if (!isCarMode(String(input.carMode ?? ""))) {
    return { error: CAR_MODE_ERROR };
  }
  if (input.carMode === "own") {
    if (!trim(input.ownMake) || !trim(input.ownPlate)) {
      return { error: OWN_CAR_ERROR };
    }
  }
  if (input.carMode === "rental") {
    if (!Number.isInteger(input.fleetCarId) || Number(input.fleetCarId) <= 0) {
      return { error: RENTAL_CAR_ERROR };
    }
  }
  if (options.requireConsent && !("consent" in input && input.consent === true)) {
    return { error: CONSENT_ERROR };
  }
  return null;
}

function mapSlot(row: SessionLockRow): SessionSlot {
  return {
    id: row.id,
    venue: row.venue,
    date: row.date,
    startTime: row.start_time,
    endTime: row.end_time,
    capacity: row.capacity,
    status: row.status,
  };
}

async function sessionHasNoSeats(client: PoolClient, session: SessionSlot) {
  const bookings = await client.query<{ status: BookingStatus }>(
    `SELECT status FROM bookings
     WHERE session_id = $1 AND status = ANY($2::text[])
     FOR UPDATE`,
    [session.id, occupyingStatuses()],
  );
  return sessionIsFull(session.capacity, bookings.rows);
}

async function rejectRentalIfTaken(
  client: PoolClient,
  target: SessionSlot,
  fleetCarId: number,
  { excludeBookingId, allowHidden = false }: { excludeBookingId?: number; allowHidden?: boolean } = {},
): Promise<{ error: string } | null> {
  const car = await client.query<{ id: number; rentable: boolean }>(
    "SELECT id, rentable FROM fleet_cars WHERE id = $1 FOR UPDATE",
    [fleetCarId],
  );
  const fleetCar = car.rows[0];
  if (!fleetCar || (!fleetCar.rentable && !allowHidden)) {
    return { error: RENTAL_MISSING_ERROR };
  }

  const occupying = occupyingStatuses();
  const rentalBookings = await client.query<{
    session_id: number;
    fleet_car_id: number | null;
    status: BookingStatus;
  }>(
    `SELECT session_id, fleet_car_id, status
     FROM bookings
     WHERE fleet_car_id = $1 AND status = ANY($2::text[])
       AND ($3::int IS NULL OR id <> $3)`,
    [fleetCarId, occupying, excludeBookingId ?? null],
  );

  const sessionIds = [...new Set(rentalBookings.rows.map((row) => row.session_id))];
  const sessions =
    sessionIds.length === 0
      ? [target]
      : (
          await client.query<SessionLockRow>(
            `SELECT id, venue, date::text AS date,
                    to_char(start_time, 'HH24:MI') AS start_time,
                    to_char(end_time, 'HH24:MI') AS end_time,
                    capacity, status
             FROM sessions
             WHERE id = ANY($1::int[])`,
            [sessionIds],
          )
        ).rows.map(mapSlot);

  if (!sessions.some((session) => session.id === target.id)) {
    sessions.push(target);
  }

  if (
    carIsTaken({
      carId: fleetCarId,
      target,
      sessions,
      bookings: rentalBookings.rows.map((row) => ({
        sessionId: row.session_id,
        fleetCarId: row.fleet_car_id,
        status: row.status,
      })),
    })
  ) {
    return { error: RENTAL_TAKEN_ERROR };
  }
  return null;
}

async function createBooking(
  input: SiteBookingInput | AdminBookingInput,
  write: BookingWrite,
): Promise<{ bookingId: number } | { error: string }> {
  const invalid = validateBookingInput(input, { requireConsent: write.requireConsent });
  if (invalid) return invalid;

  const carMode = input.carMode as CarMode;
  const db = await ensureDb();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query<SessionLockRow>(
      `SELECT id, venue, date::text AS date,
              to_char(start_time, 'HH24:MI') AS start_time,
              to_char(end_time, 'HH24:MI') AS end_time,
              capacity, status
       FROM sessions WHERE id = $1 FOR UPDATE`,
      [input.sessionId],
    );
    const sessionRow = current.rows[0];
    if (!sessionRow) {
      await client.query("ROLLBACK");
      return { error: SESSION_MISSING_ERROR };
    }
    const session = mapSlot(sessionRow);
    if (session.status === "cancelled") {
      await client.query("ROLLBACK");
      return { error: SESSION_CANCELLED_ERROR };
    }
    if (sessionHasEnded(session)) {
      await client.query("ROLLBACK");
      return { error: SESSION_ENDED_ERROR };
    }
    if (write.source === "site" && !isPublicBookingVenue(session.venue)) {
      await client.query("ROLLBACK");
      return { error: VENUE_CLOSED_ERROR };
    }

    const adminUnlimited = write.source === "admin" && session.capacity === 0;
    if (!adminUnlimited && (await sessionHasNoSeats(client, session))) {
      await client.query("ROLLBACK");
      return { error: SESSION_FULL_ERROR };
    }

    if (carMode === "rental") {
      const rentalError = await rejectRentalIfTaken(client, session, Number(input.fleetCarId));
      if (rentalError) {
        await client.query("ROLLBACK");
        return rentalError;
      }
    }

    const studentId = await upsertStudentRow(client, {
      fullName: trim(input.fullName),
      phone: normalizePhone(input.phone),
      email: trim(input.email),
      telegramNick: input.telegramNick,
    });

    const duplicate = await client.query<{ id: number }>(
      `SELECT id FROM bookings
       WHERE session_id = $1 AND student_id = $2 AND status = ANY($3::text[])
       LIMIT 1`,
      [session.id, studentId, activeStatuses()],
    );
    if (duplicate.rows[0]) {
      await client.query("ROLLBACK");
      return { error: DUPLICATE_BOOKING_ERROR };
    }

    const inserted = await client.query<{ id: number }>(
      `INSERT INTO bookings (
         session_id, student_id, status, car_mode,
         own_make, own_model, own_plate, fleet_car_id, comment, source
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        session.id,
        studentId,
        write.status,
        carMode,
        carMode === "own" ? trim(input.ownMake) : null,
        carMode === "own" ? trim(input.ownModel) : null,
        carMode === "own" ? trim(input.ownPlate) : null,
        carMode === "rental" ? Number(input.fleetCarId) : null,
        emptyToNull(input.comment),
        write.source,
      ],
    );
    const bookingId = inserted.rows[0].id;
    await client.query(
      "INSERT INTO booking_events (booking_id, kind) VALUES ($1, 'created')",
      [bookingId],
    );
    await client.query("COMMIT");
    requestSheetsSync();
    return { bookingId };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function createSiteBooking(
  input: SiteBookingInput,
): Promise<{ bookingId: number } | { error: string }> {
  return createBooking(input, { status: "pending", source: "site", requireConsent: true });
}

export async function createAdminBooking(
  input: AdminBookingInput,
): Promise<{ bookingId: number } | { error: string }> {
  return createBooking(input, { status: "confirmed", source: "admin", requireConsent: false });
}

export type BookingMutationResult = { error?: string; bookingId?: number };

export type BookingCarInput = {
  carMode: CarMode | string;
  ownMake?: string | null;
  ownModel?: string | null;
  ownPlate?: string | null;
  fleetCarId?: number | null;
};

export type BookingDetailsInput = {
  fullName: string;
  phone: string;
  email: string;
  telegramNick?: string | null;
  comment?: string | null;
};

export type BookingListFilters = {
  status?: BookingStatus | "";
  date?: string;
  id?: number;
  sessionIds?: number[];
};

export type AdminBookingEvent = {
  kind: string;
  detail: string | null;
  createdAt: string;
};

export type AdminFailedNotification = {
  channel: string;
  event: string;
  error: string | null;
  createdAt: string;
};

export type AdminBooking = {
  id: number;
  status: BookingStatus;
  source: BookingSource;
  comment: string | null;
  rejectReason: string | null;
  cancelReason: string | null;
  carMode: CarMode;
  ownMake: string | null;
  ownModel: string | null;
  ownPlate: string | null;
  fleetCarId: number | null;
  fleetCarName: string | null;
  fleetCarPlate: string | null;
  studentId: number;
  fullName: string;
  phone: string;
  email: string;
  telegramNick: string | null;
  sessionId: number;
  venue: Venue;
  date: string;
  startTime: string;
  endTime: string;
  sessionStatus: SessionStatus;
  events: AdminBookingEvent[];
  failedNotifications: AdminFailedNotification[];
};

const BOOKING_MISSING_ERROR = "Заявка не найдена";
const APPROVE_ERROR = "Эту заявку нельзя одобрить";
const REJECT_ERROR = "Эту заявку нельзя отклонить";
const REJECT_REASON_ERROR = "Укажите причину отказа";
const CANCEL_ERROR = "Эту заявку нельзя отменить";
const CANCEL_REASON_ERROR = "Укажите причину отмены";
const TRANSFER_ERROR = "Эту заявку нельзя перенести";
const CAR_CHANGE_ERROR = "Машину можно сменить только у активной заявки";
const PHONE_TAKEN_ERROR = "Этот телефон уже занят";

type BookingLockRow = {
  id: number;
  session_id: number;
  student_id: number;
  status: BookingStatus;
  car_mode: CarMode;
  own_make: string | null;
  own_model: string | null;
  own_plate: string | null;
  fleet_car_id: number | null;
  comment: string | null;
};

function isBookingStatus(value: string): value is BookingStatus {
  return value === "pending" || value === "confirmed" || value === "rejected" || value === "cancelled";
}

function isActive(status: BookingStatus) {
  return activeStatuses().includes(status);
}

function parseBookingId(id: number) {
  return Number.isInteger(id) && id > 0 ? id : null;
}

const SESSION_BOOKING_LOCK_RETRIES = 8;

async function lockBooking(client: PoolClient, id: number) {
  const result = await client.query<BookingLockRow>(
    `SELECT id, session_id, student_id, status, car_mode,
            own_make, own_model, own_plate, fleet_car_id, comment
     FROM bookings WHERE id = $1 FOR UPDATE`,
    [id],
  );
  return result.rows[0] ?? null;
}

async function peekBookingSessionId(client: PoolClient, id: number) {
  const result = await client.query<{ session_id: number }>(
    "SELECT session_id FROM bookings WHERE id = $1",
    [id],
  );
  return result.rows[0]?.session_id ?? null;
}

type LockedBookingSessions =
  | { kind: "missing-booking" }
  | { kind: "retry" }
  | { kind: "ok"; booking: BookingLockRow; sessions: Map<number, SessionLockRow> };

async function lockSessionsThenBooking(
  client: PoolClient,
  bookingId: number,
  extraSessionIds: number[] = [],
): Promise<LockedBookingSessions> {
  const peekedSessionId = await peekBookingSessionId(client, bookingId);
  if (peekedSessionId == null) {
    return { kind: "missing-booking" };
  }
  const sessions = await lockSessions(client, [peekedSessionId, ...extraSessionIds]);
  const booking = await lockBooking(client, bookingId);
  if (!booking) {
    return { kind: "missing-booking" };
  }
  if (booking.session_id !== peekedSessionId) {
    return { kind: "retry" };
  }
  return { kind: "ok", booking, sessions };
}

async function lockSessions(client: PoolClient, ids: number[]) {
  const unique = [...new Set(ids)].sort((left, right) => left - right);
  const rows = new Map<number, SessionLockRow>();
  for (const id of unique) {
    const result = await client.query<SessionLockRow>(
      `SELECT id, venue, date::text AS date,
              to_char(start_time, 'HH24:MI') AS start_time,
              to_char(end_time, 'HH24:MI') AS end_time,
              capacity, status
       FROM sessions WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (result.rows[0]) {
      rows.set(id, result.rows[0]);
    }
  }
  return rows;
}

async function writeEvent(client: PoolClient, bookingId: number, kind: string, detail?: string | null) {
  await client.query("INSERT INTO booking_events (booking_id, kind, detail) VALUES ($1, $2, $3)", [
    bookingId,
    kind,
    detail ?? null,
  ]);
}

function validateCarInput(car: BookingCarInput): { error: string } | { carMode: CarMode } {
  const carMode = String(car.carMode ?? "");
  if (!isCarMode(carMode)) {
    return { error: CAR_MODE_ERROR };
  }
  if (carMode === "own") {
    if (!trim(car.ownMake) || !trim(car.ownPlate)) {
      return { error: OWN_CAR_ERROR };
    }
  }
  if (carMode === "rental") {
    if (!Number.isInteger(car.fleetCarId) || Number(car.fleetCarId) <= 0) {
      return { error: RENTAL_CAR_ERROR };
    }
  }
  return { carMode };
}

export async function approveBooking(id: number): Promise<BookingMutationResult> {
  const bookingId = parseBookingId(id);
  if (!bookingId) return { error: BOOKING_MISSING_ERROR };

  const db = await ensureDb();
  const client = await db.connect();
  try {
    for (let attempt = 0; attempt < SESSION_BOOKING_LOCK_RETRIES; attempt += 1) {
      await client.query("BEGIN");
      // The session lock makes concurrent approvals wait for each other, so
      // they cannot both take the last seat.
      const locked = await lockSessionsThenBooking(client, bookingId);
      if (locked.kind === "retry") {
        await client.query("ROLLBACK");
        continue;
      }
      if (locked.kind === "missing-booking") {
        await client.query("ROLLBACK");
        return { error: BOOKING_MISSING_ERROR };
      }
      const { booking, sessions } = locked;
      if (booking.status === "confirmed") {
        await client.query("COMMIT");
        return { bookingId };
      }
      if (booking.status !== "pending") {
        await client.query("ROLLBACK");
        return { error: APPROVE_ERROR };
      }

      const sessionRow = sessions.get(booking.session_id);
      if (!sessionRow) {
        await client.query("ROLLBACK");
        return { error: SESSION_MISSING_ERROR };
      }
      const session = mapSlot(sessionRow);
      if (session.capacity !== 0 && (await sessionHasNoSeats(client, session))) {
        await client.query("ROLLBACK");
        return { error: SESSION_FULL_ERROR };
      }

      if (booking.car_mode === "rental" && booking.fleet_car_id) {
        const rentalError = await rejectRentalIfTaken(client, session, booking.fleet_car_id, {
          excludeBookingId: booking.id,
          allowHidden: true,
        });
        if (rentalError) {
          await client.query("ROLLBACK");
          return rentalError;
        }
      }

      await client.query("UPDATE bookings SET status = 'confirmed' WHERE id = $1", [bookingId]);
      await writeEvent(client, bookingId, "approved");
      await client.query("COMMIT");
      requestSheetsSync();
      return { bookingId };
    }
    throw new Error("Не удалось заблокировать заявку для одобрения");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function rejectBooking(id: number, reason: string): Promise<BookingMutationResult> {
  const bookingId = parseBookingId(id);
  if (!bookingId) return { error: BOOKING_MISSING_ERROR };
  const rejectReason = reason.trim();
  if (!rejectReason) return { error: REJECT_REASON_ERROR };

  const db = await ensureDb();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const booking = await lockBooking(client, bookingId);
    if (!booking) {
      await client.query("ROLLBACK");
      return { error: BOOKING_MISSING_ERROR };
    }
    if (booking.status === "rejected") {
      await client.query("COMMIT");
      return { bookingId };
    }
    if (booking.status !== "pending") {
      await client.query("ROLLBACK");
      return { error: REJECT_ERROR };
    }
    await client.query("UPDATE bookings SET status = 'rejected', reject_reason = $2 WHERE id = $1", [
      bookingId,
      rejectReason,
    ]);
    await writeEvent(client, bookingId, "rejected", rejectReason);
    await client.query("COMMIT");
    requestSheetsSync();
    return { bookingId };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function cancelBooking(id: number, reason: string): Promise<BookingMutationResult> {
  const bookingId = parseBookingId(id);
  if (!bookingId) return { error: BOOKING_MISSING_ERROR };
  const cancelReason = reason.trim();
  if (!cancelReason) return { error: CANCEL_REASON_ERROR };

  const db = await ensureDb();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const booking = await lockBooking(client, bookingId);
    if (!booking) {
      await client.query("ROLLBACK");
      return { error: BOOKING_MISSING_ERROR };
    }
    if (booking.status === "cancelled") {
      await client.query("COMMIT");
      return { bookingId };
    }
    if (!isActive(booking.status)) {
      await client.query("ROLLBACK");
      return { error: CANCEL_ERROR };
    }
    await client.query("UPDATE bookings SET status = 'cancelled', cancel_reason = $2 WHERE id = $1", [
      bookingId,
      cancelReason,
    ]);
    await writeEvent(client, bookingId, "cancelled", cancelReason);
    await client.query("COMMIT");
    requestSheetsSync();
    return { bookingId };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function transferBooking(id: number, sessionId: number): Promise<BookingMutationResult> {
  const bookingId = parseBookingId(id);
  if (!bookingId) return { error: BOOKING_MISSING_ERROR };
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return { error: SESSION_ERROR };
  }

  const db = await ensureDb();
  const client = await db.connect();
  try {
    for (let attempt = 0; attempt < SESSION_BOOKING_LOCK_RETRIES; attempt += 1) {
      await client.query("BEGIN");
      const locked = await lockSessionsThenBooking(client, bookingId, [sessionId]);
      if (locked.kind === "retry") {
        await client.query("ROLLBACK");
        continue;
      }
      if (locked.kind === "missing-booking") {
        await client.query("ROLLBACK");
        return { error: BOOKING_MISSING_ERROR };
      }
      const { booking, sessions } = locked;
      if (!isActive(booking.status)) {
        await client.query("ROLLBACK");
        return { error: TRANSFER_ERROR };
      }
      if (booking.session_id === sessionId) {
        await client.query("COMMIT");
        return { bookingId };
      }

      const targetRow = sessions.get(sessionId);
      if (!targetRow) {
        await client.query("ROLLBACK");
        return { error: SESSION_MISSING_ERROR };
      }
      const target = mapSlot(targetRow);
      if (target.status !== "open") {
        await client.query("ROLLBACK");
        return { error: SESSION_CANCELLED_ERROR };
      }
      if (sessionHasEnded(target)) {
        await client.query("ROLLBACK");
        return { error: SESSION_ENDED_ERROR };
      }

      if (target.capacity !== 0 && (await sessionHasNoSeats(client, target))) {
        await client.query("ROLLBACK");
        return { error: SESSION_FULL_ERROR };
      }

      if (booking.car_mode === "rental" && booking.fleet_car_id) {
        const rentalError = await rejectRentalIfTaken(client, target, booking.fleet_car_id, {
          excludeBookingId: booking.id,
        });
        if (rentalError) {
          await client.query("ROLLBACK");
          return rentalError;
        }
      }

      await client.query("UPDATE bookings SET session_id = $1 WHERE id = $2", [target.id, bookingId]);
      await writeEvent(client, bookingId, "transferred", `${booking.session_id}->${target.id}`);
      await client.query("COMMIT");
      requestSheetsSync();
      return { bookingId };
    }
    throw new Error("Не удалось заблокировать заявку для переноса");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function changeBookingCar(
  id: number,
  car: BookingCarInput,
): Promise<BookingMutationResult> {
  const bookingId = parseBookingId(id);
  if (!bookingId) return { error: BOOKING_MISSING_ERROR };
  const parsed = validateCarInput(car);
  if ("error" in parsed) return parsed;

  const db = await ensureDb();
  const client = await db.connect();
  try {
    for (let attempt = 0; attempt < SESSION_BOOKING_LOCK_RETRIES; attempt += 1) {
      await client.query("BEGIN");
      const locked = await lockSessionsThenBooking(client, bookingId);
      if (locked.kind === "retry") {
        await client.query("ROLLBACK");
        continue;
      }
      if (locked.kind === "missing-booking") {
        await client.query("ROLLBACK");
        return { error: BOOKING_MISSING_ERROR };
      }
      const { booking, sessions } = locked;
      if (!isActive(booking.status)) {
        await client.query("ROLLBACK");
        return { error: CAR_CHANGE_ERROR };
      }

      const sessionRow = sessions.get(booking.session_id);
      if (!sessionRow) {
        await client.query("ROLLBACK");
        return { error: SESSION_MISSING_ERROR };
      }
      const session = mapSlot(sessionRow);

      if (parsed.carMode === "rental") {
        const rentalError = await rejectRentalIfTaken(client, session, Number(car.fleetCarId), {
          excludeBookingId: booking.id,
        });
        if (rentalError) {
          await client.query("ROLLBACK");
          return rentalError;
        }
      }

      await client.query(
        `UPDATE bookings
         SET car_mode = $1, own_make = $2, own_model = $3, own_plate = $4, fleet_car_id = $5
         WHERE id = $6`,
        [
          parsed.carMode,
          parsed.carMode === "own" ? trim(car.ownMake) : null,
          parsed.carMode === "own" ? trim(car.ownModel) : null,
          parsed.carMode === "own" ? trim(car.ownPlate) : null,
          parsed.carMode === "rental" ? Number(car.fleetCarId) : null,
          bookingId,
        ],
      );
      await writeEvent(client, bookingId, "car_changed");
      await client.query("COMMIT");
      requestSheetsSync();
      return { bookingId };
    }
    throw new Error("Не удалось заблокировать заявку для смены машины");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function updateBookingDetails(
  id: number,
  input: BookingDetailsInput,
): Promise<BookingMutationResult> {
  const bookingId = parseBookingId(id);
  if (!bookingId) return { error: BOOKING_MISSING_ERROR };
  if (!trim(input.fullName)) return { error: NAME_ERROR };
  if (!normalizePhone(input.phone)) return { error: PHONE_ERROR };
  if (!trim(input.email)) return { error: EMAIL_ERROR };
  if (!normalizeTelegramNick(input.telegramNick)) return { error: TELEGRAM_ERROR };

  const phone = normalizePhone(input.phone);
  const db = await ensureDb();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const booking = await lockBooking(client, bookingId);
    if (!booking) {
      await client.query("ROLLBACK");
      return { error: BOOKING_MISSING_ERROR };
    }

    const taken = await client.query<{ id: number }>(
      "SELECT id FROM students WHERE phone = $1 AND id <> $2",
      [phone, booking.student_id],
    );
    if (taken.rows[0]) {
      await client.query("ROLLBACK");
      return { error: PHONE_TAKEN_ERROR };
    }

    await client.query(
      `UPDATE students
       SET full_name = $1, phone = $2, email = $3, telegram_nick = $4
       WHERE id = $5`,
      [
        trim(input.fullName),
        phone,
        trim(input.email),
        normalizeTelegramNick(input.telegramNick),
        booking.student_id,
      ],
    );
    await client.query("UPDATE bookings SET comment = $1 WHERE id = $2", [
      emptyToNull(input.comment),
      bookingId,
    ]);
    await writeEvent(client, bookingId, "details_updated");
    await client.query("COMMIT");
    requestSheetsSync();
    return { bookingId };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function listBookings(filters: BookingListFilters = {}): Promise<AdminBooking[]> {
  await io();
  const db = await ensureDb();
  const status = filters.status && isBookingStatus(filters.status) ? filters.status : null;
  const date = filters.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date) ? filters.date : null;
  const id = filters.id && Number.isInteger(filters.id) && filters.id > 0 ? filters.id : null;
  const sessionIds = filters.sessionIds
    ? [...new Set(filters.sessionIds.filter((value) => Number.isInteger(value) && value > 0))]
    : null;
  if (filters.sessionIds && sessionIds?.length === 0) {
    return [];
  }

  const result = await db.query<{
    id: number;
    status: BookingStatus;
    source: BookingSource;
    comment: string | null;
    reject_reason: string | null;
    cancel_reason: string | null;
    car_mode: CarMode;
    own_make: string | null;
    own_model: string | null;
    own_plate: string | null;
    fleet_car_id: number | null;
    fleet_car_name: string | null;
    fleet_car_plate: string | null;
    student_id: number;
    full_name: string;
    phone: string;
    email: string;
    telegram_nick: string | null;
    session_id: number;
    venue: Venue;
    date: string;
    start_time: string;
    end_time: string;
    session_status: SessionStatus;
  }>(
    `SELECT b.id, b.status, b.source, b.comment, b.reject_reason, b.cancel_reason, b.car_mode,
            b.own_make, b.own_model, b.own_plate, b.fleet_car_id,
            c.name AS fleet_car_name, c.plate AS fleet_car_plate,
            st.id AS student_id, st.full_name, st.phone, st.email, st.telegram_nick,
            s.id AS session_id, s.venue, s.date::text AS date,
            to_char(s.start_time, 'HH24:MI') AS start_time,
            to_char(s.end_time, 'HH24:MI') AS end_time,
            s.status AS session_status
     FROM bookings b
     JOIN students st ON st.id = b.student_id
     JOIN sessions s ON s.id = b.session_id
     LEFT JOIN fleet_cars c ON c.id = b.fleet_car_id
     WHERE ($1::text IS NULL OR b.status = $1)
       AND ($2::text IS NULL OR s.date::text = $2)
       AND ($3::int IS NULL OR b.id = $3)
       AND ($4::int[] IS NULL OR b.session_id = ANY($4::int[]))
     ORDER BY s.date DESC, s.start_time DESC, b.id DESC`,
    [status, date, id, sessionIds],
  );

  const bookingIds = result.rows.map((row) => row.id);
  const events =
    bookingIds.length === 0
      ? []
      : (
          await db.query<{
            booking_id: number;
            kind: string;
            detail: string | null;
            created_at: Date | string;
          }>(
            `SELECT booking_id, kind, detail, created_at
             FROM booking_events
             WHERE booking_id = ANY($1::int[])
             ORDER BY id ASC`,
            [bookingIds],
          )
        ).rows;

  const eventsByBooking = new Map<number, AdminBookingEvent[]>();
  for (const event of events) {
    const list = eventsByBooking.get(event.booking_id) ?? [];
    list.push({
      kind: event.kind,
      detail: event.detail,
      createdAt:
        event.created_at instanceof Date
          ? event.created_at.toISOString()
          : String(event.created_at),
    });
    eventsByBooking.set(event.booking_id, list);
  }

  const failedByBooking = await listFailedNotifications(bookingIds);

  return result.rows.map((row) => ({
    id: row.id,
    status: row.status,
    source: row.source,
    comment: row.comment,
    rejectReason: row.reject_reason,
    cancelReason: row.cancel_reason,
    carMode: row.car_mode,
    ownMake: row.own_make,
    ownModel: row.own_model,
    ownPlate: row.own_plate,
    fleetCarId: row.fleet_car_id,
    fleetCarName: row.fleet_car_name,
    fleetCarPlate: row.fleet_car_plate,
    studentId: row.student_id,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    telegramNick: row.telegram_nick,
    sessionId: row.session_id,
    venue: row.venue,
    date: row.date,
    startTime: row.start_time,
    endTime: row.end_time,
    sessionStatus: row.session_status,
    events: eventsByBooking.get(row.id) ?? [],
    failedNotifications: failedByBooking.get(row.id) ?? [],
  }));
}
