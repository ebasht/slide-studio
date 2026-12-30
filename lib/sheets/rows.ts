import type { Pool, PoolClient } from "pg";
import { normalizeTelegramNick } from "@/lib/booking/contact-format";
import type { BookingSource, BookingStatus, CarMode, SessionStatus, Venue } from "@/lib/booking/types";
import { ensureDb } from "@/lib/db";
import { formatTimeRange, venueLabel } from "@/lib/schedule-format";

export const SHEET_HEADER = [
  "№",
  "Создана",
  "Статус",
  "Дата занятия",
  "Время",
  "Площадка",
  "ФИО",
  "Телефон",
  "Почта",
  "Telegram",
  "Тип машины",
  "Машина",
  "Госномер",
  "Комментарий",
  "Причина отказа или отмены",
  "Источник",
];

export const CREATED_COLUMN = SHEET_HEADER.indexOf("Создана");
export const DATE_COLUMN = SHEET_HEADER.indexOf("Дата занятия");

export type SheetRow = (string | number)[];
export type SheetSnapshot = { header: string[]; rows: SheetRow[] };

export type SheetBooking = {
  id: number;
  created_at: string;
  status: BookingStatus;
  source: BookingSource;
  comment: string | null;
  reject_reason: string | null;
  cancel_reason: string | null;
  car_mode: CarMode;
  own_make: string | null;
  own_model: string | null;
  own_plate: string | null;
  fleet_car_name: string | null;
  fleet_car_plate: string | null;
  full_name: string;
  phone: string;
  email: string;
  telegram_nick: string | null;
  venue: Venue;
  date: string;
  start_time: string;
  end_time: string;
  session_status: SessionStatus;
};

const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "На рассмотрении",
  confirmed: "Подтверждена",
  rejected: "Отклонена",
  cancelled: "Отмена",
};

const SOURCE_LABEL: Record<BookingSource, string> = {
  site: "сайт",
  admin: "админка",
};

// Google Sheets rejects cells over 50000 characters, which would block the whole sync.
const MAX_CELL_LENGTH = 10_000;

function text(value: string | null | undefined) {
  return (value ?? "").trim().slice(0, MAX_CELL_LENGTH);
}

function reason(booking: SheetBooking) {
  if (booking.status === "rejected") return text(booking.reject_reason);
  if (booking.status !== "cancelled") return "";
  return text(booking.cancel_reason) || (booking.session_status === "cancelled" ? "Занятие отменено" : "");
}

export function bookingSheetRow(booking: SheetBooking): SheetRow {
  const rental = booking.car_mode === "rental";
  const nick = normalizeTelegramNick(booking.telegram_nick);
  return [
    booking.id,
    booking.created_at,
    STATUS_LABEL[booking.status],
    booking.date,
    formatTimeRange(booking.start_time, booking.end_time),
    venueLabel(booking.venue),
    text(booking.full_name),
    text(booking.phone),
    text(booking.email),
    nick ? text(`@${nick}`) : "",
    rental ? "Аренда" : "Своя",
    rental ? text(booking.fleet_car_name) : text([booking.own_make, booking.own_model].filter(Boolean).join(" ")),
    text(rental ? booking.fleet_car_plate : booking.own_plate),
    text(booking.comment),
    reason(booking),
    SOURCE_LABEL[booking.source],
  ];
}

export async function loadSheetSnapshot(db?: Pool | PoolClient): Promise<SheetSnapshot> {
  db ??= await ensureDb();
  const result = await db.query<SheetBooking>(
    `SELECT b.id,
            to_char(b.created_at AT TIME ZONE 'Europe/Moscow', 'YYYY-MM-DD HH24:MI') AS created_at,
            b.status, b.source, b.comment, b.reject_reason, b.cancel_reason, b.car_mode,
            b.own_make, b.own_model, b.own_plate,
            c.name AS fleet_car_name, c.plate AS fleet_car_plate,
            st.full_name, st.phone, st.email, st.telegram_nick,
            s.venue, s.date::text AS date,
            to_char(s.start_time, 'HH24:MI') AS start_time,
            to_char(s.end_time, 'HH24:MI') AS end_time,
            s.status AS session_status
     FROM bookings b
     JOIN students st ON st.id = b.student_id
     JOIN sessions s ON s.id = b.session_id
     LEFT JOIN fleet_cars c ON c.id = b.fleet_car_id
     ORDER BY b.id ASC`,
  );
  return {
    header: SHEET_HEADER,
    rows: result.rows.map(bookingSheetRow),
  };
}
