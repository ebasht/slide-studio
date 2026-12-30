import { io } from "next/cache";
import { ensureDb } from "@/lib/db";
import { requestSheetsSync } from "@/lib/sheets/sync";
import { activeStatuses, carIsTaken, occupyingStatuses } from "@/lib/booking/rules";
import { sessionHasEnded } from "@/lib/booking/time";
import type { BookingStatus, SessionSlot, SessionStatus, Venue } from "@/lib/booking/types";

export type FleetCar = {
  id: number;
  slug: string;
  name: string;
  gearbox: string;
  image: string;
  rentable: boolean;
  plate: string;
};

export type FleetCarInput = {
  name: string;
  gearbox: string;
  image: string;
  slug: string;
  plate: string;
};

export type FleetActiveBooking = {
  id: number;
  status: BookingStatus;
  date: string;
  startTime: string;
  endTime: string;
  venue: Venue;
  studentName: string;
};

export type FleetCarWithBookings = FleetCar & {
  bookings: FleetActiveBooking[];
};

const NAME_ERROR = "Укажите название";
const GEARBOX_ERROR = "Укажите коробку";
const IMAGE_ERROR = "Укажите путь к фото";
const PLATE_ERROR = "Укажите госномер";
const SLUG_ERROR = "Укажите slug";
const SLUG_TAKEN_ERROR = "Такой slug уже есть";
const CAR_MISSING_ERROR = "Машина не найдена";
const DELETE_ACTIVE_ERROR = "Машину с активными бронями можно только скрыть";

function isUniqueViolation(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === "23505"
  );
}

function parseCarId(id: number) {
  return Number.isInteger(id) && id > 0 ? id : null;
}

type SessionRow = {
  id: number;
  venue: Venue;
  date: string;
  start_time: string;
  end_time: string;
  capacity: number;
  status: SessionStatus;
};

function mapSlot(row: SessionRow): SessionSlot {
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

export async function listRentableCars(): Promise<FleetCar[]> {
  await io();
  const db = await ensureDb();
  const result = await db.query<FleetCar>(
    `SELECT id, slug, name, gearbox, image, rentable, plate
     FROM fleet_cars
     WHERE rentable = TRUE
     ORDER BY id ASC`,
  );
  return result.rows;
}

export async function listFreeCarsForSession(
  sessionId: number,
  excludeBookingId?: number,
): Promise<FleetCar[]> {
  await io();
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return [];
  }

  const db = await ensureDb();
  const sessionResult = await db.query<SessionRow>(
    `SELECT id, venue, date::text AS date,
            to_char(start_time, 'HH24:MI') AS start_time,
            to_char(end_time, 'HH24:MI') AS end_time,
            capacity, status
     FROM sessions WHERE id = $1`,
    [sessionId],
  );
  const sessionRow = sessionResult.rows[0];
  if (!sessionRow || sessionRow.status !== "open") {
    return [];
  }

  const target = mapSlot(sessionRow);
  if (sessionHasEnded(target)) {
    return [];
  }

  const cars = await db.query<FleetCar>(
    `SELECT id, slug, name, gearbox, image, rentable, plate
     FROM fleet_cars
     WHERE rentable = TRUE
     ORDER BY id ASC`,
  );

  const occupying = occupyingStatuses();
  const rentalBookings = await db.query<{
    session_id: number;
    fleet_car_id: number | null;
    status: BookingStatus;
  }>(
    `SELECT session_id, fleet_car_id, status
     FROM bookings
     WHERE fleet_car_id IS NOT NULL AND status = ANY($1::text[])
       AND ($2::int IS NULL OR id <> $2)`,
    [occupying, excludeBookingId ?? null],
  );

  const sessionIds = [...new Set(rentalBookings.rows.map((row) => row.session_id))];
  const sessions: SessionSlot[] = [target];
  if (sessionIds.length > 0) {
    const bookedSessions = await db.query<SessionRow>(
      `SELECT id, venue, date::text AS date,
              to_char(start_time, 'HH24:MI') AS start_time,
              to_char(end_time, 'HH24:MI') AS end_time,
              capacity, status
       FROM sessions
       WHERE id = ANY($1::int[])`,
      [sessionIds],
    );
    for (const row of bookedSessions.rows) {
      if (row.id !== target.id) {
        sessions.push(mapSlot(row));
      }
    }
  }

  const bookings = rentalBookings.rows.map((row) => ({
    sessionId: row.session_id,
    fleetCarId: row.fleet_car_id,
    status: row.status,
  }));

  return cars.rows.filter(
    (car) =>
      !carIsTaken({
        carId: car.id,
        target,
        sessions,
        bookings,
      }),
  );
}

export async function createFleetCar(
  input: FleetCarInput,
): Promise<{ carId: number } | { error: string }> {
  const name = String(input.name ?? "").trim();
  const gearbox = String(input.gearbox ?? "").trim();
  const image = String(input.image ?? "").trim();
  const slug = String(input.slug ?? "").trim();
  const plate = String(input.plate ?? "")
    .trim()
    .replace(/\s+/g, "")
    .toLocaleUpperCase("ru-RU");
  if (!name) return { error: NAME_ERROR };
  if (!gearbox) return { error: GEARBOX_ERROR };
  if (!image) return { error: IMAGE_ERROR };
  if (!plate) return { error: PLATE_ERROR };
  if (!slug) return { error: SLUG_ERROR };

  const db = await ensureDb();
  try {
    const inserted = await db.query<{ id: number }>(
      `INSERT INTO fleet_cars (slug, name, gearbox, image, rentable, plate)
       VALUES ($1, $2, $3, $4, TRUE, $5)
       RETURNING id`,
      [slug, name, gearbox, image, plate],
    );
    return { carId: inserted.rows[0].id };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { error: SLUG_TAKEN_ERROR };
    }
    throw error;
  }
}

export async function setFleetCarRentable(
  id: number,
  rentable: boolean,
): Promise<{ error?: string }> {
  const carId = parseCarId(id);
  if (!carId) return { error: CAR_MISSING_ERROR };

  const db = await ensureDb();
  const updated = await db.query<{ id: number }>(
    `UPDATE fleet_cars SET rentable = $2 WHERE id = $1 RETURNING id`,
    [carId, rentable],
  );
  if (!updated.rows[0]) return { error: CAR_MISSING_ERROR };
  return {};
}

export async function deleteFleetCar(id: number): Promise<{ error?: string }> {
  const carId = parseCarId(id);
  if (!carId) return { error: CAR_MISSING_ERROR };

  const db = await ensureDb();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const car = await client.query<{ id: number }>(
      "SELECT id FROM fleet_cars WHERE id = $1 FOR UPDATE",
      [carId],
    );
    if (!car.rows[0]) {
      await client.query("ROLLBACK");
      return { error: CAR_MISSING_ERROR };
    }

    const activeBookings = await client.query<{ id: number }>(
      `SELECT id FROM bookings
       WHERE fleet_car_id = $1 AND status = ANY($2::text[])`,
      [carId, activeStatuses()],
    );
    if (activeBookings.rows.length > 0) {
      await client.query("ROLLBACK");
      return { error: DELETE_ACTIVE_ERROR };
    }

    const detached = await client.query(
      `UPDATE bookings SET fleet_car_id = NULL WHERE fleet_car_id = $1`,
      [carId],
    );
    await client.query("DELETE FROM fleet_cars WHERE id = $1", [carId]);
    await client.query("COMMIT");
    if (detached.rowCount) requestSheetsSync();
    return {};
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function listFleetWithBookings(): Promise<FleetCarWithBookings[]> {
  await io();
  const db = await ensureDb();
  const cars = await db.query<FleetCar>(
    `SELECT id, slug, name, gearbox, image, rentable, plate
     FROM fleet_cars
     ORDER BY id ASC`,
  );

  const bookings = await db.query<{
    id: number;
    fleet_car_id: number;
    status: BookingStatus;
    date: string;
    start_time: string;
    end_time: string;
    venue: Venue;
    student_name: string;
  }>(
    `SELECT b.id, b.fleet_car_id, b.status, st.full_name AS student_name,
            s.date::text AS date,
            to_char(s.start_time, 'HH24:MI') AS start_time,
            to_char(s.end_time, 'HH24:MI') AS end_time,
            s.venue
     FROM bookings b
     JOIN sessions s ON s.id = b.session_id
     JOIN students st ON st.id = b.student_id
     WHERE b.fleet_car_id IS NOT NULL AND b.status = ANY($1::text[])
     ORDER BY s.date ASC, s.start_time ASC, b.id ASC`,
    [activeStatuses()],
  );

  const bookingsByCar = new Map<number, FleetActiveBooking[]>();
  for (const row of bookings.rows) {
    const list = bookingsByCar.get(row.fleet_car_id) ?? [];
    list.push({
      id: row.id,
      status: row.status,
      date: row.date,
      startTime: row.start_time,
      endTime: row.end_time,
      venue: row.venue,
      studentName: row.student_name,
    });
    bookingsByCar.set(row.fleet_car_id, list);
  }

  return cars.rows.map((car) => ({
    ...car,
    bookings: bookingsByCar.get(car.id) ?? [],
  }));
}
