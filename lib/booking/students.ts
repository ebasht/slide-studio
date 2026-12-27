import { io } from "next/cache";
import type { Pool, PoolClient } from "pg";
import { ensureDb } from "@/lib/db";
import { normalizeTelegramNick } from "@/lib/booking/contact-format";
import { sessionHasEnded } from "@/lib/booking/time";
import type { BookingStatus, CarMode, SessionStatus, Venue } from "@/lib/booking/types";

export type StudentInput = {
  fullName: string;
  phone: string;
  email: string;
  telegramNick?: string | null;
};

export function normalizePhone(phone: string): string {
  const trimmed = String(phone ?? "").trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 11 && (digits.startsWith("7") || digits.startsWith("8"))) {
    return `+7${digits.slice(1)}`;
  }
  if (digits.length === 10) {
    return `+7${digits}`;
  }
  return trimmed;
}

export async function upsertStudentRow(
  db: Pool | PoolClient,
  input: StudentInput,
): Promise<number> {
  const result = await db.query<{ id: number }>(
    `INSERT INTO students (full_name, phone, email, telegram_nick)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (phone) DO UPDATE SET
       full_name = EXCLUDED.full_name,
       email = EXCLUDED.email,
       telegram_nick = COALESCE(EXCLUDED.telegram_nick, students.telegram_nick)
     RETURNING id`,
    [
      input.fullName.trim(),
      normalizePhone(input.phone),
      input.email.trim(),
      normalizeTelegramNick(input.telegramNick),
    ],
  );
  return result.rows[0].id;
}

export async function upsertStudent(input: StudentInput): Promise<number> {
  const db = await ensureDb();
  return upsertStudentRow(db, input);
}

export type StudentBooking = {
  id: number;
  status: BookingStatus;
  date: string;
  startTime: string;
  endTime: string;
  venue: Venue;
  sessionStatus: SessionStatus;
  carMode: CarMode;
  ownMake: string | null;
  ownModel: string | null;
  ownPlate: string | null;
  fleetCarId: number | null;
  fleetCarName: string | null;
  carLabel: string;
};

export type AdminStudent = {
  id: number;
  fullName: string;
  phone: string;
  email: string;
  telegramNick: string | null;
  visitCount: number;
  bookings: StudentBooking[];
};

const NAME_ERROR = "Укажите ФИО";
const PHONE_ERROR = "Укажите телефон";
const EMAIL_ERROR = "Укажите почту";
const TELEGRAM_ERROR = "Укажите ник Telegram";
const PHONE_TAKEN_ERROR = "Этот телефон уже занят";

function isUniqueViolation(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === "23505"
  );
}

function carLabel(row: {
  car_mode: string;
  own_make: string | null;
  own_model: string | null;
  own_plate: string | null;
  fleet_car_name: string | null;
  fleet_car_plate: string | null;
}) {
  if (row.car_mode === "rental") {
    const car = [row.fleet_car_name, row.fleet_car_plate].filter(Boolean).join(" ");
    return car ? `Аренда: ${car}` : "Аренда";
  }
  return [row.own_make, row.own_model, row.own_plate].filter(Boolean).join(" ") || "Своя машина";
}

export async function studentVisitCount(studentId: number): Promise<number> {
  if (!Number.isInteger(studentId) || studentId <= 0) return 0;
  const db = await ensureDb();
  const result = await db.query<{
    date: string;
    end_time: string;
    status: SessionStatus;
  }>(
    `SELECT s.date::text AS date,
            to_char(s.end_time, 'HH24:MI') AS end_time,
            s.status
     FROM bookings b
     JOIN sessions s ON s.id = b.session_id
     WHERE b.student_id = $1 AND b.status = 'confirmed'`,
    [studentId],
  );
  return result.rows.filter(
    (row) => row.status !== "cancelled" && sessionHasEnded({ date: row.date, endTime: row.end_time }),
  ).length;
}

export async function createStudent(
  input: StudentInput,
): Promise<{ studentId: number } | { error: string }> {
  const fullName = String(input.fullName ?? "").trim();
  const phone = normalizePhone(input.phone);
  const email = String(input.email ?? "").trim();
  if (!fullName) return { error: NAME_ERROR };
  if (!phone) return { error: PHONE_ERROR };
  if (!email) return { error: EMAIL_ERROR };
  if (!normalizeTelegramNick(input.telegramNick)) return { error: TELEGRAM_ERROR };

  const db = await ensureDb();
  const existing = await db.query<{ id: number }>("SELECT id FROM students WHERE phone = $1", [phone]);
  if (existing.rows[0]) {
    return { error: PHONE_TAKEN_ERROR };
  }
  try {
    const inserted = await db.query<{ id: number }>(
      `INSERT INTO students (full_name, phone, email, telegram_nick)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [fullName, phone, email, normalizeTelegramNick(input.telegramNick)],
    );
    return { studentId: inserted.rows[0].id };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { error: PHONE_TAKEN_ERROR };
    }
    throw error;
  }
}

export async function listStudents(query = ""): Promise<AdminStudent[]> {
  await io();
  const db = await ensureDb();
  const needle = String(query ?? "").trim();
  const like = needle ? `%${needle}%` : null;
  const phoneNeedle = needle ? `%${normalizePhone(needle)}%` : null;

  const students = await db.query<{
    id: number;
    full_name: string;
    phone: string;
    email: string;
    telegram_nick: string | null;
  }>(
    `SELECT DISTINCT st.id, st.full_name, st.phone, st.email, st.telegram_nick
     FROM students st
     LEFT JOIN bookings b ON b.student_id = st.id
     LEFT JOIN fleet_cars c ON c.id = b.fleet_car_id
     WHERE $1::text IS NULL
        OR st.full_name ILIKE $1
        OR st.phone ILIKE $1
        OR st.phone ILIKE $2
        OR COALESCE(b.own_make, '') ILIKE $1
        OR COALESCE(b.own_model, '') ILIKE $1
        OR COALESCE(b.own_plate, '') ILIKE $1
        OR COALESCE(c.name, '') ILIKE $1
        OR COALESCE(c.plate, '') ILIKE $1
     ORDER BY st.full_name ASC, st.id ASC`,
    [like, phoneNeedle],
  );

  const ids = students.rows.map((row) => row.id);
  if (ids.length === 0) return [];

  const bookings = await db.query<{
    id: number;
    student_id: number;
    status: BookingStatus;
    date: string;
    start_time: string;
    end_time: string;
    venue: Venue;
    session_status: SessionStatus;
    car_mode: CarMode;
    own_make: string | null;
    own_model: string | null;
    own_plate: string | null;
    fleet_car_id: number | null;
    fleet_car_name: string | null;
    fleet_car_plate: string | null;
  }>(
    `SELECT b.id, b.student_id, b.status, b.car_mode,
            b.own_make, b.own_model, b.own_plate, b.fleet_car_id, c.name AS fleet_car_name,
            c.plate AS fleet_car_plate,
            s.date::text AS date,
            to_char(s.start_time, 'HH24:MI') AS start_time,
            to_char(s.end_time, 'HH24:MI') AS end_time,
            s.venue, s.status AS session_status
     FROM bookings b
     JOIN sessions s ON s.id = b.session_id
     LEFT JOIN fleet_cars c ON c.id = b.fleet_car_id
     WHERE b.student_id = ANY($1::int[])
     ORDER BY s.date DESC, s.start_time DESC, b.id DESC`,
    [ids],
  );

  const visits = await db.query<{
    student_id: number;
    date: string;
    end_time: string;
    status: SessionStatus;
  }>(
    `SELECT b.student_id, s.date::text AS date,
            to_char(s.end_time, 'HH24:MI') AS end_time,
            s.status
     FROM bookings b
     JOIN sessions s ON s.id = b.session_id
     WHERE b.student_id = ANY($1::int[]) AND b.status = 'confirmed'`,
    [ids],
  );

  const bookingsByStudent = new Map<number, StudentBooking[]>();
  for (const row of bookings.rows) {
    const list = bookingsByStudent.get(row.student_id) ?? [];
    list.push({
      id: row.id,
      status: row.status,
      date: row.date,
      startTime: row.start_time,
      endTime: row.end_time,
      venue: row.venue,
      sessionStatus: row.session_status,
      carMode: row.car_mode,
      ownMake: row.own_make,
      ownModel: row.own_model,
      ownPlate: row.own_plate,
      fleetCarId: row.fleet_car_id,
      fleetCarName: row.fleet_car_name,
      carLabel: carLabel(row),
    });
    bookingsByStudent.set(row.student_id, list);
  }

  const visitCountByStudent = new Map<number, number>();
  for (const row of visits.rows) {
    if (row.status === "cancelled") continue;
    if (!sessionHasEnded({ date: row.date, endTime: row.end_time })) continue;
    visitCountByStudent.set(row.student_id, (visitCountByStudent.get(row.student_id) ?? 0) + 1);
  }

  return students.rows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    telegramNick: row.telegram_nick,
    visitCount: visitCountByStudent.get(row.id) ?? 0,
    bookings: bookingsByStudent.get(row.id) ?? [],
  }));
}
