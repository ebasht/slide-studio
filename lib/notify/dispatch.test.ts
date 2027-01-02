import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { ensureDb } from "@/lib/db";
import { approveBooking, cancelBooking, createAdminBooking, createSiteBooking, rejectBooking } from "@/lib/booking/bookings";
import { cancelSession, createSession } from "@/lib/booking/sessions";
import {
  listFailedNotifications,
  notifyBookingEvent,
  retryFailedNotifications,
  studentChannels,
  type NotifySenders,
} from "./dispatch.ts";

const TEST_DATE_PREFIX = "2099-10-";
const TEST_PHONE_PREFIX = "task10-test-";

function loadEnvFile() {
  if (process.env.DATABASE_URL) return;
  let text = "";
  try {
    text = readFileSync(".env", "utf8");
  } catch {
    return;
  }
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

function uniquePhone() {
  return `${TEST_PHONE_PREFIX}${randomUUID()}`;
}

function ownCarInput(sessionId: number, telegramNick: string | null = "slide_user") {
  return {
    sessionId,
    fullName: "Иван Иванов",
    phone: uniquePhone(),
    email: `${randomUUID()}@task10.test`,
    telegramNick,
    carMode: "own" as const,
    ownMake: "ВАЗ",
    ownModel: "2107",
    ownPlate: "А111АА777",
    comment: "Тест",
    consent: true,
  };
}

async function cleanupTestRows() {
  const db = await ensureDb();
  await db.query(
    `DELETE FROM booking_events
     WHERE booking_id IN (
       SELECT b.id FROM bookings b
       JOIN sessions s ON s.id = b.session_id
       WHERE s.date::text LIKE $1
          OR b.student_id IN (
            SELECT id FROM students
            WHERE phone LIKE $2 OR email LIKE $3
          )
     )`,
    [`${TEST_DATE_PREFIX}%`, `${TEST_PHONE_PREFIX}%`, "%@task10.test"],
  );
  await db.query(
    `DELETE FROM notification_log
     WHERE booking_id IN (
       SELECT b.id FROM bookings b
       JOIN sessions s ON s.id = b.session_id
       WHERE s.date::text LIKE $1
          OR b.student_id IN (
            SELECT id FROM students
            WHERE phone LIKE $2 OR email LIKE $3
          )
     )`,
    [`${TEST_DATE_PREFIX}%`, `${TEST_PHONE_PREFIX}%`, "%@task10.test"],
  );
  const movedSessions = await db.query<{ id: number }>(
    `SELECT DISTINCT b.session_id AS id
     FROM bookings b
     JOIN students st ON st.id = b.student_id
     JOIN sessions s ON s.id = b.session_id
     WHERE s.date = '2020-01-15'
       AND (st.phone LIKE $1 OR st.email LIKE $2)`,
    [`${TEST_PHONE_PREFIX}%`, "%@task10.test"],
  );
  await db.query(
    `DELETE FROM bookings
     WHERE session_id IN (SELECT id FROM sessions WHERE date::text LIKE $1)
        OR student_id IN (
          SELECT id FROM students
          WHERE phone LIKE $2 OR email LIKE $3
        )`,
    [`${TEST_DATE_PREFIX}%`, `${TEST_PHONE_PREFIX}%`, "%@task10.test"],
  );
  await db.query("DELETE FROM sessions WHERE date::text LIKE $1", [`${TEST_DATE_PREFIX}%`]);
  if (movedSessions.rows.length > 0) {
    await db.query("DELETE FROM sessions WHERE id = ANY($1::int[])", [
      movedSessions.rows.map((row) => row.id),
    ]);
  }
  await db.query(
    "DELETE FROM students WHERE phone LIKE $1 OR email LIKE $2",
    [`${TEST_PHONE_PREFIX}%`, "%@task10.test"],
  );
}

async function createTestSession(date: string, capacity = 3) {
  const created = await createSession({
    venue: "dmitrov",
    date,
    startTime: "21:00",
    endTime: "23:00",
    capacity,
  });
  assert.equal(created.error, undefined);
  const db = await ensureDb();
  const result = await db.query<{ id: number }>(
    `SELECT id FROM sessions
     WHERE venue = 'dmitrov' AND date = $1
       AND to_char(start_time, 'HH24:MI') = '21:00'
       AND to_char(end_time, 'HH24:MI') = '23:00'
     ORDER BY id DESC
     LIMIT 1`,
    [date],
  );
  const id = result.rows[0]?.id;
  assert.ok(id, `expected session ${date}`);
  return id;
}

type FakeLog = {
  students: { nick: string; phone: string; message: string }[];
  staff: { bookingId: number; text: string }[];
  emails: {
    to: string;
    subject: string;
    text: string;
    html: string;
    attachments?: { filename: string; contentType: string; content: Uint8Array }[];
  }[];
};

function fakeSenders(options?: {
  failStudent?: boolean;
  studentNotFound?: boolean;
  failStaff?: boolean;
  failEmail?: boolean;
}): { senders: NotifySenders; log: FakeLog } {
  const log: FakeLog = { students: [], staff: [], emails: [] };
  return {
    log,
    senders: {
      telegramStudent: async (input) => {
        if (options?.studentNotFound) throw new Error("Student Telegram not found");
        if (options?.failStudent) throw new Error("school telegram down");
        log.students.push(input);
      },
      telegramStaff: async (input) => {
        if (options?.failStaff) throw new Error("staff telegram down");
        log.staff.push(input);
      },
      email: async (input) => {
        if (options?.failEmail) throw new Error("postbox down");
        log.emails.push(input);
        return { messageId: `email-${log.emails.length}` };
      },
    },
  };
}

async function notificationRows(bookingId: number) {
  const db = await ensureDb();
  const result = await db.query<{
    channel: string;
    event: string;
    status: string;
    error: string | null;
  }>(
    `SELECT channel, event, status, error
     FROM notification_log
     WHERE booking_id = $1
     ORDER BY id ASC`,
    [bookingId],
  );
  return result.rows;
}

before(async () => {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set");
  }
  process.env.EMAIL_ENABLED = "true";
  process.env.EMAIL_ADMIN = "admin@task10.test";
  process.env.EMAIL_FROM = "notifications@slide-studio.ru";
  process.env.EMAIL_FROM_NAME = "Slide Studio";
  process.env.EMAIL_REPLY_TO = "admin@task10.test";
  await cleanupTestRows();
});

after(async () => {
  try {
    await cleanupTestRows();
  } finally {
    const db = await ensureDb();
    await db.end();
  }
});

test("student channels include email for a valid address and telegram when a nick or phone is present", () => {
  assert.deepEqual(studentChannels({ email: "ivan@example.com", telegramNick: null, phone: null }), [
    "email",
  ]);
  assert.deepEqual(
    studentChannels({ email: "ivan@example.com", telegramNick: null, phone: "+79001234567" }),
    ["email", "telegram_student"],
  );
  assert.deepEqual(
    studentChannels({ email: "ivan@example.com", telegramNick: "slide_user", phone: "+79001234567" }),
    ["email", "telegram_student"],
  );
  assert.deepEqual(studentChannels({ email: "not-an-email", telegramNick: "slide_user", phone: null }), [
    "telegram_student",
  ]);
});

test("notifyBookingEvent sends student telegram, plus staff for site received", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}01`);
  const created = await createSiteBooking(ownCarInput(sessionId, "slide_user"));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const { senders, log } = fakeSenders();
  await notifyBookingEvent(created.bookingId, "received", senders);

  assert.equal(log.students.length, 1);
  assert.equal(log.staff.length, 1);
  assert.equal(log.emails.length, 2);
  assert.equal(log.students[0]?.nick, "slide_user");
  assert.equal(Boolean(log.students[0]?.phone), true);
  assert.equal(log.emails.some((mail) => mail.subject === "Заявка принята"), true);
  assert.equal(log.emails.some((mail) => mail.subject.startsWith("Новая заявка #")), true);
  const studentMail = log.emails.find((mail) => mail.subject === "Заявка принята");
  const adminMail = log.emails.find((mail) => mail.subject.startsWith("Новая заявка #"));
  assert.equal(studentMail?.attachments?.length, 1);
  assert.equal(studentMail?.attachments?.[0]?.filename, "program_january27.docx");
  assert.equal((studentMail?.attachments?.[0]?.content.byteLength ?? 0) > 0, true);
  assert.equal(adminMail?.attachments, undefined);
  assert.match(studentMail?.text ?? "", /Ознакомьтесь с программой и ценами во вложении/);
  assert.doesNotMatch(adminMail?.text ?? "", /Ознакомьтесь с программой и ценами во вложении/);
  assert.match(log.students[0]?.message ?? "", /Описание программы и цены на занятие отправлены на почту/);
  assert.doesNotMatch(log.staff[0]?.text ?? "", /Описание программы и цены на занятие отправлены на почту/);
  assert.match(log.staff[0]?.text ?? "", new RegExp(`#${created.bookingId}`));
  assert.match(log.staff[0]?.text ?? "", /ФИО: Иван Иванов/);
  assert.match(log.staff[0]?.text ?? "", /Машина: ВАЗ 2107, А111АА777/);
  assert.match(log.staff[0]?.text ?? "", /Почта: /);
  assert.match(log.staff[0]?.text ?? "", /TG: @slide_user/);
  assert.doesNotMatch(log.staff[0]?.text ?? "", /Посетил занятий:/);

  const rows = await notificationRows(created.bookingId);
  assert.deepEqual(
    rows.map((row) => [row.channel, row.event, row.status]),
    [
      ["email", "received", "sent"],
      ["telegram_student", "received", "sent"],
      ["telegram_staff", "received", "sent"],
      ["email_admin", "received", "sent"],
    ],
  );
});

test("staff message includes contacts and past visit count", async () => {
  const pastSessionId = await createTestSession(`${TEST_DATE_PREFIX}11`);
  const phone = uniquePhone();
  const pastInput = { ...ownCarInput(pastSessionId, "slide_user"), phone };
  const pastBooking = await createAdminBooking(pastInput);
  assert.equal("bookingId" in pastBooking, true);

  const db = await ensureDb();
  await db.query("UPDATE sessions SET date = '2020-01-15' WHERE id = $1", [pastSessionId]);

  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}12`);
  const created = await createSiteBooking({ ...ownCarInput(sessionId, "slide_user"), phone });
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const { senders, log } = fakeSenders();
  await notifyBookingEvent(created.bookingId, "received", senders);
  assert.match(log.staff[0]?.text ?? "", /Посетил занятий: 1/);
  assert.match(log.staff[0]?.text ?? "", /Телефон: /);
});

test("staff message shows rental car name", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}13`);
  const db = await ensureDb();
  const fleet = await db.query<{ id: number; name: string; plate: string }>(
    "SELECT id, name, plate FROM fleet_cars WHERE rentable = TRUE ORDER BY id ASC LIMIT 1",
  );
  const car = fleet.rows[0];
  assert.ok(car);

  const created = await createSiteBooking({
    sessionId,
    fullName: "Иван Иванов",
    phone: uniquePhone(),
    email: `${randomUUID()}@task10.test`,
    telegramNick: "slide_user",
    carMode: "rental",
    fleetCarId: car.id,
    consent: true,
  });
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const { senders, log } = fakeSenders();
  await notifyBookingEvent(created.bookingId, "received", senders);
  assert.match(log.staff[0]?.text ?? "", new RegExp(`Машина: ${car.name}, ${car.plate}`));
  assert.match(log.staff[0]?.text ?? "", /TG: @slide_user/);
});

test("notifyBookingEvent still tries student telegram by phone when the nick is missing", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}02`);
  const created = await createSiteBooking(ownCarInput(sessionId, "slide_user"));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const db = await ensureDb();
  await db.query(
    `UPDATE students SET telegram_nick = NULL
     WHERE id = (SELECT student_id FROM bookings WHERE id = $1)`,
    [created.bookingId],
  );

  const { senders, log } = fakeSenders();
  await notifyBookingEvent(created.bookingId, "received", senders);

  assert.equal(log.students.length, 1);
  assert.equal(log.students[0]?.nick, "");
  assert.equal(Boolean(log.students[0]?.phone), true);
  assert.equal(log.staff.length, 1);
  assert.equal(log.emails.length, 2);
  const rows = await notificationRows(created.bookingId);
  assert.equal(
    rows.some((row) => row.channel === "telegram_student" && row.status === "sent"),
    true,
  );
});

test("notifyBookingEvent sends only email when the student is not found in telegram", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}20`);
  const created = await createSiteBooking(ownCarInput(sessionId, "missing_nick"));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const { senders, log } = fakeSenders({ studentNotFound: true });
  await notifyBookingEvent(created.bookingId, "received", senders);

  assert.equal(log.students.length, 0);
  assert.equal(log.emails.some((mail) => mail.subject === "Заявка принята"), true);
  const rows = await notificationRows(created.bookingId);
  assert.equal(
    rows.some((row) => row.channel === "telegram_student" && row.status === "skipped"),
    true,
  );
  assert.equal(
    rows.some((row) => row.channel === "email" && row.event === "received" && row.status === "sent"),
    true,
  );
});

test("staff bot is not sent for admin bookings or later events", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}03`);
  const adminCreated = await createAdminBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in adminCreated, true);
  if (!("bookingId" in adminCreated)) return;

  const adminNotify = fakeSenders();
  await notifyBookingEvent(adminCreated.bookingId, "approved", adminNotify.senders);
  assert.equal(adminNotify.log.students.length, 1);
  assert.equal(adminNotify.log.staff.length, 0);
  assert.equal(adminNotify.log.emails.length, 1);
  assert.equal(adminNotify.log.emails[0]?.subject, "Заявка одобрена");
  assert.equal(adminNotify.log.emails[0]?.attachments, undefined);
  assert.doesNotMatch(adminNotify.log.emails[0]?.text ?? "", /Ознакомьтесь с программой и ценами во вложении/);
  assert.doesNotMatch(
    adminNotify.log.students[0]?.message ?? "",
    /Описание программы и цены на занятие отправлены на почту/,
  );

  const siteCreated = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in siteCreated, true);
  if (!("bookingId" in siteCreated)) return;
  const approved = fakeSenders();
  await notifyBookingEvent(siteCreated.bookingId, "approved", approved.senders);
  assert.equal(approved.log.staff.length, 0);
});

test("notification failure writes failed log and does not throw or change booking status", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}04`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const { senders } = fakeSenders({ failStudent: true, failStaff: true, failEmail: true });
  await notifyBookingEvent(created.bookingId, "received", senders);

  const db = await ensureDb();
  const booking = await db.query<{ status: string }>("SELECT status FROM bookings WHERE id = $1", [
    created.bookingId,
  ]);
  assert.equal(booking.rows[0]?.status, "pending");

  const rows = await notificationRows(created.bookingId);
  assert.equal(rows.length, 4);
  assert.equal(
    rows.every((row) => row.status === "failed" && row.error),
    true,
  );
});

test("missing Telegram env writes failed without throwing", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}05`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const keys = [
    "TELEGRAM_STAFF_BOT_TOKEN",
    "TELEGRAM_STAFF_CHAT_ID",
    "TELEGRAM_SCHOOL_API_ID",
    "TELEGRAM_SCHOOL_API_HASH",
    "TELEGRAM_SCHOOL_SESSION",
  ] as const;
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) {
    delete process.env[key];
  }
  try {
    await notifyBookingEvent(created.bookingId, "received");
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }

  const rows = await notificationRows(created.bookingId);
  const telegramRows = rows.filter((row) => row.channel.startsWith("telegram_"));
  assert.equal(telegramRows.length >= 2, true);
  assert.equal(
    telegramRows.every((row) => row.status === "failed" && row.error),
    true,
  );
  assert.equal(
    rows.filter((row) => row.channel === "email" || row.channel === "email_admin").every((row) => row.status === "skipped"),
    true,
  );
});

test("a hung notification sender fails, writes failed, and does not change booking status", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}08`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const previousTimeout = process.env.NOTIFY_TIMEOUT_MS;
  process.env.NOTIFY_TIMEOUT_MS = "40";
  const started = Date.now();
  try {
    await notifyBookingEvent(created.bookingId, "received", {
      telegramStudent: () => new Promise(() => {}),
      telegramStaff: async () => {},
      email: async () => ({ messageId: "email-ok" }),
    });
  } finally {
    if (previousTimeout === undefined) delete process.env.NOTIFY_TIMEOUT_MS;
    else process.env.NOTIFY_TIMEOUT_MS = previousTimeout;
  }
  // Default notify timeout is 10s; 8s still catches a missing timeout
  // while allowing remote DB latency around the 40ms sender timeout.
  assert.equal(Date.now() - started < 8000, true);

  const db = await ensureDb();
  const booking = await db.query<{ status: string }>("SELECT status FROM bookings WHERE id = $1", [
    created.bookingId,
  ]);
  assert.equal(booking.rows[0]?.status, "pending");

  const rows = await notificationRows(created.bookingId);
  const student = rows.find((row) => row.channel === "telegram_student");
  assert.equal(student?.status, "failed");
  assert.match(student?.error ?? "", /timed out|timeout/i);
});

test("retryFailedNotifications resends only channels whose latest row is failed", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}06`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const first = fakeSenders({ failStudent: true, failEmail: true });
  await notifyBookingEvent(created.bookingId, "received", first.senders);

  const retry = fakeSenders();
  await retryFailedNotifications(created.bookingId, retry.senders);
  assert.equal(retry.log.students.length, 1);
  assert.equal(retry.log.staff.length, 0);
  assert.equal(retry.log.emails.length, 2);

  const rows = await notificationRows(created.bookingId);
  const studentRows = rows.filter((row) => row.channel === "telegram_student");
  assert.equal(studentRows.length, 2);
  assert.equal(studentRows[0]?.status, "failed");
  assert.equal(studentRows[1]?.status, "sent");
  assert.equal(
    rows.filter((row) => row.channel === "telegram_staff").every((row) => row.status === "sent"),
    true,
  );
});

test("failed received telegram stays listed and retryable after a later approved telegram succeeds", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}07`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const received = fakeSenders({ failStudent: true });
  await notifyBookingEvent(created.bookingId, "received", received.senders);

  const approved = fakeSenders();
  await notifyBookingEvent(created.bookingId, "approved", approved.senders);
  assert.equal(approved.log.students.length, 1);

  const listed = await listFailedNotifications([created.bookingId]);
  const failed = listed.get(created.bookingId) ?? [];
  assert.equal(
    failed.some((row) => row.channel === "telegram_student" && row.event === "received"),
    true,
  );

  const retry = fakeSenders();
  await retryFailedNotifications(created.bookingId, retry.senders);
  assert.equal(retry.log.students.length, 1);
  assert.match(retry.log.students[0]?.message ?? "", /Заявка принята/);
  assert.equal(retry.log.staff.length, 0);

  const afterRetry = await listFailedNotifications([created.bookingId]);
  const remaining = afterRetry.get(created.bookingId) ?? [];
  assert.equal(
    remaining.some((row) => row.channel === "telegram_student" && row.event === "received"),
    false,
  );

  const rows = await notificationRows(created.bookingId);
  const receivedStudent = rows.filter((row) => row.channel === "telegram_student" && row.event === "received");
  assert.equal(receivedStudent.length, 2);
  assert.equal(receivedStudent[0]?.status, "failed");
  assert.equal(receivedStudent[1]?.status, "sent");
});

test("invalid student email is skipped and later events still notify", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}14`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const db = await ensureDb();
  await db.query(
    `UPDATE students SET email = 'not-an-email'
     WHERE id = (SELECT student_id FROM bookings WHERE id = $1)`,
    [created.bookingId],
  );

  const received = fakeSenders();
  await notifyBookingEvent(created.bookingId, "received", received.senders);
  assert.equal(received.log.emails.some((mail) => mail.subject === "Заявка принята"), false);
  assert.equal(received.log.emails.some((mail) => mail.subject.startsWith("Новая заявка #")), true);

  const rows = await notificationRows(created.bookingId);
  assert.equal(
    rows.some((row) => row.channel === "email" && row.event === "received" && row.status === "skipped"),
    true,
  );

  const approved = fakeSenders();
  await notifyBookingEvent(created.bookingId, "approved", approved.senders);
  assert.equal(approved.log.emails.length, 0);
});

test("disabled email is skipped and does not call the provider", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}15`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const previous = process.env.EMAIL_ENABLED;
  process.env.EMAIL_ENABLED = "false";
  try {
    const { senders, log } = fakeSenders();
    await notifyBookingEvent(created.bookingId, "received", senders);
    assert.equal(log.emails.length, 0);
  } finally {
    if (previous === undefined) delete process.env.EMAIL_ENABLED;
    else process.env.EMAIL_ENABLED = previous;
  }

  const rows = await notificationRows(created.bookingId);
  assert.equal(
    rows.filter((row) => row.channel === "email" || row.channel === "email_admin").every((row) => row.status === "skipped"),
    true,
  );
});

test("rejected student email and telegram include the reject reason", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}18`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const rejected = await rejectBooking(created.bookingId, "Нет свободной машины");
  assert.equal("error" in rejected, false);

  const notify = fakeSenders();
  await notifyBookingEvent(created.bookingId, "rejected", notify.senders);
  assert.equal(notify.log.emails.length, 1);
  assert.match(notify.log.emails[0]?.text ?? "", /Причина: Нет свободной машины/);
  assert.equal(notify.log.students.length, 1);
  assert.match(notify.log.students[0]?.message ?? "", /Причина: Нет свободной машины/);
});

test("cancelled student email and telegram include the cancel reason", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}19`);
  const created = await createAdminBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const cancelled = await cancelBooking(created.bookingId, "Ученик не сможет приехать");
  assert.equal("error" in cancelled, false);

  const notify = fakeSenders();
  await notifyBookingEvent(created.bookingId, "cancelled", notify.senders);
  assert.equal(notify.log.emails.length, 1);
  assert.match(notify.log.emails[0]?.text ?? "", /Причина: Ученик не сможет приехать/);
  assert.equal(notify.log.students.length, 1);
  assert.match(notify.log.students[0]?.message ?? "", /Причина: Ученик не сможет приехать/);
});

test("cancelling a session tells the approved student that the session is cancelled", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}21`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.ok("bookingId" in created);
  assert.equal((await approveBooking(created.bookingId)).error, undefined);

  const cancelled = await cancelSession(sessionId);
  assert.deepEqual(cancelled.cancelledBookingIds, [created.bookingId]);

  const failing = fakeSenders({ failStudent: true });
  await notifyBookingEvent(created.bookingId, "session_cancelled", failing.senders);
  assert.equal(failing.log.emails.length, 1);
  assert.equal(failing.log.emails[0]?.subject, "Занятие отменено");
  assert.equal(failing.log.staff.length, 0);

  const retry = fakeSenders();
  await retryFailedNotifications(created.bookingId, retry.senders);
  assert.equal(retry.log.emails.length, 0);
  assert.equal(retry.log.students.length, 1);
  assert.match(retry.log.students[0]?.message ?? "", /^Занятие отменено\n/);
  assert.match(retry.log.students[0]?.message ?? "", /Школа отменила это занятие/);
});

test("student email is sent for approval, rejection, transfer, car change and cancel", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}17`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  for (const event of ["approved", "rejected", "transferred", "car_changed", "cancelled"] as const) {
    const notify = fakeSenders();
    await notifyBookingEvent(created.bookingId, event, notify.senders);
    assert.equal(notify.log.emails.length, 1);
    assert.equal(notify.log.staff.length, 0);
    assert.equal(
      notify.log.emails[0]?.subject,
      {
        approved: "Заявка одобрена",
        rejected: "Заявка отклонена",
        transferred: "Запись перенесена",
        car_changed: "Машина в заявке изменена",
        cancelled: "Запись отменена",
      }[event],
    );
  }
});

test("failed student email is listed and retried", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}16`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const first = fakeSenders({ failEmail: true });
  await notifyBookingEvent(created.bookingId, "received", first.senders);

  const listed = await listFailedNotifications([created.bookingId]);
  const failed = listed.get(created.bookingId) ?? [];
  assert.equal(
    failed.some((row) => row.channel === "email" && row.event === "received"),
    true,
  );

  const retry = fakeSenders();
  await retryFailedNotifications(created.bookingId, retry.senders);
  const retried = retry.log.emails.find((mail) => mail.subject === "Заявка принята");
  assert.equal(Boolean(retried), true);
  assert.equal(retried?.attachments?.[0]?.filename, "program_january27.docx");

  const afterRetry = await listFailedNotifications([created.bookingId]);
  const remaining = afterRetry.get(created.bookingId) ?? [];
  assert.equal(
    remaining.some((row) => row.channel === "email" && row.event === "received"),
    false,
  );
});
