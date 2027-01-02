import "server-only";
import { ensureDb } from "@/lib/db";
import { formatRuPhoneInput, formatTelegramNickInput } from "@/lib/booking/contact-format";
import { occupyingStatuses } from "@/lib/booking/rules";
import { studentVisitCount } from "@/lib/booking/students";
import { formatDayMonth, formatTimeRange, venueLabel } from "@/lib/schedule-format";
import { absoluteUrl } from "@/lib/site-url";
import type { BookingSource, BookingStatus, CarMode, Venue } from "@/lib/booking/types";
import { emailEnabled, isValidEmail, readEmailConfig } from "@/lib/notify/email-config";
import { createEmailProvider, type EmailMessage } from "@/lib/notify/email-provider";
import { adminReceivedEmail, studentBookingEmail, type BookingEmailData } from "@/lib/notify/email-templates";
import { loadProgramAttachment } from "@/lib/notify/program-attachment";
import {
  STUDENT_TELEGRAM_NOT_FOUND,
  schoolTelegramConfigured,
  sendSchoolTelegram,
} from "@/lib/notify/telegram-school";
import { sendStaffTelegram, staffTelegramConfigured } from "@/lib/notify/telegram-staff";
import { withNotifyTimeout } from "@/lib/notify/timeout";

export type NotifyEvent =
  | "received"
  | "approved"
  | "rejected"
  | "transferred"
  | "car_changed"
  | "cancelled"
  | "session_cancelled";

export type StudentChannel = "email" | "telegram_student";
export type NotifyChannel = StudentChannel | "telegram_staff" | "email_admin";
export type NotifyStatus = "sent" | "failed" | "skipped";

export type NotifySenders = {
  telegramStudent?: (input: { nick: string; phone: string; message: string }) => Promise<void>;
  telegramStaff?: (input: { bookingId: number; text: string }) => Promise<void>;
  email?: (input: EmailMessage) => Promise<{ messageId: string } | void>;
};

type BookingNotifyRow = {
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
  fleet_car_name: string | null;
  fleet_car_plate: string | null;
  student_id: number;
  full_name: string;
  phone: string;
  email: string;
  telegram_nick: string | null;
  visit_count: number;
  venue: Venue;
  date: string;
  start_time: string;
  end_time: string;
  capacity: number;
  occupying_count: string | number;
};

const EVENT_SUBJECT: Record<NotifyEvent, string> = {
  received: "Заявка принята",
  approved: "Заявка одобрена",
  rejected: "Заявка отклонена",
  transferred: "Запись перенесена",
  car_changed: "Машина в заявке изменена",
  cancelled: "Запись отменена",
  session_cancelled: "Занятие отменено",
};

export function studentChannels(student: {
  email?: string | null;
  telegramNick: string | null;
  phone?: string | null;
}): StudentChannel[] {
  const channels: StudentChannel[] = [];
  if (isValidEmail(student.email)) {
    channels.push("email");
  }
  if (student.telegramNick?.trim() || student.phone?.trim()) {
    channels.push("telegram_student");
  }
  return channels;
}

function errorMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

function safeErrorMessage(error: unknown) {
  let message = errorMessage(error);
  for (const secret of [process.env.POSTBOX_SECRET_ACCESS_KEY, process.env.POSTBOX_ACCESS_KEY_ID]) {
    const value = secret?.trim();
    if (value) message = message.split(value).join("[redacted]");
  }
  return message;
}

function carLabel(booking: BookingNotifyRow) {
  if (booking.car_mode === "rental") {
    const car = [booking.fleet_car_name, booking.fleet_car_plate].filter(Boolean).join(" ");
    return car ? `аренда ${car}` : "аренда";
  }
  return [booking.own_make, booking.own_model, booking.own_plate].filter(Boolean).join(" ") || "своя машина";
}

function sessionLabel(booking: BookingNotifyRow) {
  return `${formatDayMonth(booking.date)} · ${formatTimeRange(booking.start_time, booking.end_time)} · ${venueLabel(booking.venue)}`;
}

function studentMessage(booking: BookingNotifyRow, event: NotifyEvent) {
  const lines = [
    EVENT_SUBJECT[event],
    `Заявка #${booking.id}`,
    `Занятие: ${sessionLabel(booking)}`,
    `Машина: ${carLabel(booking)}`,
  ];
  if (event === "received") {
    lines.push("Дождитесь подтверждения от школы.");
    lines.push("Описание программы и цены на занятие отправлены на почту.");
  }
  if (event === "rejected" && booking.reject_reason?.trim()) {
    lines.push(`Причина: ${booking.reject_reason.trim()}`);
  }
  if (event === "session_cancelled") {
    lines.push("Школа отменила это занятие. Ваша запись на него снята.");
  }
  if (event === "cancelled" && booking.cancel_reason?.trim()) {
    lines.push(`Причина: ${booking.cancel_reason.trim()}`);
  }
  return lines.join("\n");
}

function staffPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 10 ? formatRuPhoneInput(phone) : phone;
}

function staffCarLabel(booking: BookingNotifyRow) {
  if (booking.car_mode === "rental") {
    const car = [booking.fleet_car_name, booking.fleet_car_plate].filter(Boolean).join(", ");
    return car || "аренда";
  }
  const model = [booking.own_make, booking.own_model].filter(Boolean).join(" ");
  if (model && booking.own_plate) return `${model}, ${booking.own_plate}`;
  return model || booking.own_plate || "своя машина";
}

function staffMessage(booking: BookingNotifyRow) {
  const occupying = Number(booking.occupying_count) || 0;
  const lines = [
    `Новая заявка #${booking.id}`,
    `Занятие: ${sessionLabel(booking)}`,
    `ФИО: ${booking.full_name}`,
    `Машина: ${staffCarLabel(booking)}`,
    `Телефон: ${staffPhone(booking.phone)}`,
    `Почта: ${booking.email}`,
    `TG: ${booking.telegram_nick ? formatTelegramNickInput(booking.telegram_nick) : "не указан"}`,
    `Мест занято: ${occupying} из ${booking.capacity}`,
  ];
  if (booking.visit_count > 0) {
    lines.push(`Посетил занятий: ${booking.visit_count}`);
  }
  return lines.join("\n");
}

function bookingEmailData(booking: BookingNotifyRow): BookingEmailData {
  return {
    id: booking.id,
    fullName: booking.full_name,
    phone: staffPhone(booking.phone),
    email: booking.email,
    telegramNick: booking.telegram_nick,
    comment: booking.comment,
    rejectReason: booking.reject_reason,
    cancelReason: booking.cancel_reason,
    carLabel: staffCarLabel(booking),
    sessionLabel: sessionLabel(booking),
    occupyingCount: Number(booking.occupying_count) || 0,
    capacity: booking.capacity,
    visitCount: booking.visit_count,
    adminUrl: absoluteUrl(`/admin/bookings?id=${booking.id}`),
  };
}

function automatedTestRun() {
  return Boolean(process.env.NODE_TEST_CONTEXT);
}

async function loadBooking(bookingId: number) {
  const db = await ensureDb();
  const occupying = occupyingStatuses();
  const result = await db.query<BookingNotifyRow>(
    `SELECT b.id, b.status, b.source, b.comment, b.reject_reason, b.cancel_reason, b.car_mode,
            b.own_make, b.own_model, b.own_plate,
            c.name AS fleet_car_name, c.plate AS fleet_car_plate,
            st.id AS student_id, st.full_name, st.phone, st.email, st.telegram_nick,
            s.venue, s.date::text AS date,
            to_char(s.start_time, 'HH24:MI') AS start_time,
            to_char(s.end_time, 'HH24:MI') AS end_time,
            s.capacity,
            (
              SELECT COUNT(*) FROM bookings occupying
              WHERE occupying.session_id = s.id AND occupying.status = ANY($2::text[])
            ) AS occupying_count
     FROM bookings b
     JOIN students st ON st.id = b.student_id
     JOIN sessions s ON s.id = b.session_id
     LEFT JOIN fleet_cars c ON c.id = b.fleet_car_id
     WHERE b.id = $1`,
    [bookingId, occupying],
  );
  const booking = result.rows[0];
  if (!booking) return null;
  return {
    ...booking,
    visit_count: await studentVisitCount(booking.student_id),
  };
}

async function latestLogStatus(bookingId: number, channel: NotifyChannel, event: NotifyEvent) {
  const db = await ensureDb();
  const latest = await db.query<{ status: NotifyStatus }>(
    `SELECT status FROM notification_log
     WHERE booking_id = $1 AND channel = $2 AND event = $3
     ORDER BY id DESC LIMIT 1`,
    [bookingId, channel, event],
  );
  return latest.rows[0]?.status ?? null;
}

async function writeLog(
  bookingId: number,
  channel: NotifyChannel,
  event: NotifyEvent,
  status: NotifyStatus,
  error?: string | null,
) {
  const db = await ensureDb();
  await db.query(
    `INSERT INTO notification_log (booking_id, channel, event, status, error)
     VALUES ($1, $2, $3, $4, $5)`,
    [bookingId, channel, event, status, error ?? null],
  );
}

async function sendEmail(message: EmailMessage, senders: NotifySenders | undefined) {
  if (senders?.email) {
    const result = await senders.email(message);
    if (result && !result.messageId?.trim()) {
      throw new Error("Postbox did not return MessageId");
    }
    return;
  }
  if (automatedTestRun()) {
    throw new Error("Email sending is disabled in tests");
  }
  const provider = createEmailProvider();
  await provider.send(message);
}

async function deliverEmail(
  booking: BookingNotifyRow,
  event: NotifyEvent,
  channel: "email" | "email_admin",
  senders: NotifySenders | undefined,
) {
  const explicitlyDisabled = process.env.EMAIL_ENABLED?.trim().toLowerCase() === "false";
  if (explicitlyDisabled || (!senders?.email && !emailEnabled())) {
    await writeLog(booking.id, channel, event, "skipped", "Email is disabled");
    return;
  }
  if (!senders?.email && automatedTestRun()) {
    await writeLog(booking.id, channel, event, "skipped", "Email sending is disabled in tests");
    return;
  }

  const config = readEmailConfig();
  if (channel === "email" && !isValidEmail(booking.email)) {
    await writeLog(booking.id, channel, event, "skipped", "Student email is invalid");
    return;
  }
  if (channel === "email_admin") {
    const admin = config.enabled ? config.admin : process.env.EMAIL_ADMIN?.trim() ?? "";
    if (!isValidEmail(admin)) {
      await writeLog(booking.id, channel, event, "failed", "EMAIL_ADMIN is not configured");
      return;
    }
  }
  if (!senders?.email) {
    if (!config.enabled) {
      await writeLog(booking.id, channel, event, "skipped", "Email is disabled");
      return;
    }
    if (!config.ready) {
      await writeLog(booking.id, channel, event, "failed", config.error || "Email is not configured");
      return;
    }
  }

  const data = bookingEmailData(booking);
  const content = channel === "email_admin" ? adminReceivedEmail(data) : studentBookingEmail(data, event);
  const to =
    channel === "email_admin"
      ? (config.enabled ? config.admin : process.env.EMAIL_ADMIN?.trim() ?? "")
      : booking.email.trim();

  const attachments =
    channel === "email" && event === "received" ? [loadProgramAttachment()] : undefined;

  await withNotifyTimeout(
    sendEmail(
      {
        to,
        subject: content.subject,
        text: content.text,
        html: content.html,
        ...(attachments ? { attachments } : {}),
      },
      senders,
    ),
    channel === "email_admin" ? "Admin email send" : "Student email send",
  );
}

async function deliverChannel(
  booking: BookingNotifyRow,
  event: NotifyEvent,
  channel: NotifyChannel,
  senders: NotifySenders | undefined,
) {
  try {
    if (channel === "email" || channel === "email_admin") {
      const before = await latestLogStatus(booking.id, channel, event);
      await deliverEmail(booking, event, channel, senders);
      const after = await latestLogStatus(booking.id, channel, event);
      if (after && after !== before) {
        return;
      }
    } else if (channel === "telegram_student") {
      const nick = booking.telegram_nick?.trim() ?? "";
      const phone = booking.phone?.trim() ?? "";
      if (!nick && !phone) {
        await writeLog(booking.id, channel, event, "skipped", STUDENT_TELEGRAM_NOT_FOUND);
        return;
      }
      if (!senders?.telegramStudent && !schoolTelegramConfigured()) {
        await writeLog(booking.id, channel, event, "failed", "School Telegram is not configured");
        return;
      }
      const send = senders?.telegramStudent ?? sendSchoolTelegram;
      try {
        await withNotifyTimeout(
          send({ nick, phone, message: studentMessage(booking, event) }),
          "School Telegram send",
        );
      } catch (error) {
        if (error instanceof Error && error.message === STUDENT_TELEGRAM_NOT_FOUND) {
          await writeLog(booking.id, channel, event, "skipped", STUDENT_TELEGRAM_NOT_FOUND);
          return;
        }
        throw error;
      }
    } else {
      if (!senders?.telegramStaff && !staffTelegramConfigured()) {
        await writeLog(booking.id, channel, event, "failed", "Staff Telegram is not configured");
        return;
      }
      const send = senders?.telegramStaff ?? sendStaffTelegram;
      await withNotifyTimeout(
        send({ bookingId: booking.id, text: staffMessage(booking) }),
        "Staff Telegram send",
      );
    }
    await writeLog(booking.id, channel, event, "sent");
  } catch (error) {
    await writeLog(booking.id, channel, event, "failed", safeErrorMessage(error));
  }
}

function channelsForEvent(booking: BookingNotifyRow, event: NotifyEvent): NotifyChannel[] {
  const channels: NotifyChannel[] = ["email"];
  if (booking.telegram_nick?.trim() || booking.phone?.trim()) {
    channels.push("telegram_student");
  }
  if (booking.source === "site" && event === "received") {
    channels.push("telegram_staff", "email_admin");
  }
  return channels;
}

export async function notifyBookingEvent(
  bookingId: number,
  event: NotifyEvent,
  senders?: NotifySenders,
): Promise<void> {
  try {
    if (!Number.isInteger(bookingId) || bookingId <= 0) return;
    const booking = await loadBooking(bookingId);
    if (!booking) return;
    for (const channel of channelsForEvent(booking, event)) {
      await deliverChannel(booking, event, channel, senders);
    }
  } catch {
    // Notification failures must not fail the booking mutation.
  }
}

export async function retryFailedNotifications(
  bookingId: number,
  senders?: NotifySenders,
): Promise<void> {
  try {
    if (!Number.isInteger(bookingId) || bookingId <= 0) return;
    const booking = await loadBooking(bookingId);
    if (!booking) return;

    const db = await ensureDb();
    const latest = await db.query<{
      channel: NotifyChannel;
      event: NotifyEvent;
      status: NotifyStatus;
    }>(
      `SELECT DISTINCT ON (channel, event) channel, event, status
       FROM notification_log
       WHERE booking_id = $1
       ORDER BY channel, event, id DESC`,
      [bookingId],
    );

    for (const row of latest.rows) {
      if (row.status !== "failed") continue;
      await deliverChannel(booking, row.event, row.channel, senders);
    }
  } catch {
    // Retry failures stay in the log and must not throw to the admin action.
  }
}

export type FailedNotification = {
  channel: NotifyChannel;
  event: string;
  error: string | null;
  createdAt: string;
};

export async function listFailedNotifications(bookingIds: number[]): Promise<Map<number, FailedNotification[]>> {
  const failed = new Map<number, FailedNotification[]>();
  if (bookingIds.length === 0) return failed;

  const db = await ensureDb();
  const result = await db.query<{
    booking_id: number;
    channel: NotifyChannel;
    event: string;
    error: string | null;
    created_at: Date | string;
  }>(
    `SELECT booking_id, channel, event, error, created_at
     FROM (
       SELECT DISTINCT ON (booking_id, channel, event)
              booking_id, channel, event, status, error, created_at, id
       FROM notification_log
       WHERE booking_id = ANY($1::int[])
       ORDER BY booking_id, channel, event, id DESC
     ) latest
     WHERE status = 'failed'
     ORDER BY id ASC`,
    [bookingIds],
  );

  for (const row of result.rows) {
    const list = failed.get(row.booking_id) ?? [];
    list.push({
      channel: row.channel,
      event: row.event,
      error: row.error,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    });
    failed.set(row.booking_id, list);
  }
  return failed;
}
