import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { ensureDb } from "@/lib/db";
import { cancelSession, createSession, updateSession, listAdminSessions } from "./sessions.ts";

const TEST_DATE_PREFIX = "2099-04-";
const TEST_PHONE_PREFIX = "task4-test-";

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

async function cleanupTestRows() {
  const db = await ensureDb();
  await db.query(
    `DELETE FROM booking_events
     WHERE booking_id IN (
       SELECT b.id FROM bookings b
       JOIN sessions s ON s.id = b.session_id
       WHERE s.date::text LIKE $1
     )`,
    [`${TEST_DATE_PREFIX}%`],
  );
  await db.query(
    `DELETE FROM notification_log
     WHERE booking_id IN (
       SELECT b.id FROM bookings b
       JOIN sessions s ON s.id = b.session_id
       WHERE s.date::text LIKE $1
     )`,
    [`${TEST_DATE_PREFIX}%`],
  );
  await db.query(
    `DELETE FROM bookings
     WHERE session_id IN (SELECT id FROM sessions WHERE date::text LIKE $1)`,
    [`${TEST_DATE_PREFIX}%`],
  );
  await db.query("DELETE FROM sessions WHERE date::text LIKE $1", [`${TEST_DATE_PREFIX}%`]);
  await db.query("DELETE FROM students WHERE phone LIKE $1", [`${TEST_PHONE_PREFIX}%`]);
}

async function findSessionId(date: string, startTime: string, endTime: string) {
  const db = await ensureDb();
  const result = await db.query<{ id: number }>(
    `SELECT id FROM sessions
     WHERE venue = 'dzerzhinsky' AND date = $1
       AND to_char(start_time, 'HH24:MI') = $2
       AND to_char(end_time, 'HH24:MI') = $3
     ORDER BY id DESC
     LIMIT 1`,
    [date, startTime, endTime],
  );
  const id = result.rows[0]?.id;
  assert.ok(id, `expected session ${date} ${startTime}-${endTime}`);
  return id;
}

async function insertBooking(sessionId: number, phoneSuffix: string, status: "pending" | "confirmed" = "pending") {
  const db = await ensureDb();
  const student = await db.query<{ id: number }>(
    `INSERT INTO students (full_name, phone, email)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [
      "Task 4 Test",
      `${TEST_PHONE_PREFIX}${phoneSuffix}-${randomUUID()}`,
      `${phoneSuffix}-${randomUUID()}@task4.test`,
    ],
  );
  const booking = await db.query<{ id: number }>(
    `INSERT INTO bookings (session_id, student_id, status, car_mode, source)
     VALUES ($1, $2, $3, 'own', 'admin')
     RETURNING id`,
    [sessionId, student.rows[0].id, status],
  );
  return booking.rows[0].id;
}

before(async () => {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set");
  }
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

test("createSession rejects overlapping open sessions on the same venue", async () => {
  const date = `${TEST_DATE_PREFIX}01`;
  const first = await createSession({
    venue: "dzerzhinsky",
    date,
    startTime: "18:00",
    endTime: "20:00",
    capacity: 3,
  });
  assert.equal(first.error, undefined);

  const adjacent = await createSession({
    venue: "dzerzhinsky",
    date,
    startTime: "20:00",
    endTime: "22:00",
    capacity: 3,
  });
  assert.equal(adjacent.error, undefined);

  const overlap = await createSession({
    venue: "dzerzhinsky",
    date,
    startTime: "19:00",
    endTime: "21:00",
    capacity: 3,
  });
  assert.equal(
    overlap.error,
    "На этой площадке уже есть занятие, которое пересекается по времени",
  );
});

test("createSession accepts a capacity of 0", async () => {
  const date = `${TEST_DATE_PREFIX}05`;
  const created = await createSession({
    venue: "dzerzhinsky",
    date,
    startTime: "18:00",
    endTime: "20:00",
    capacity: 0,
  });
  assert.equal(created.error, undefined);
  const id = await findSessionId(date, "18:00", "20:00");
  const db = await ensureDb();
  const row = await db.query<{ capacity: number }>("SELECT capacity FROM sessions WHERE id = $1", [id]);
  assert.equal(row.rows[0]?.capacity, 0);
});

test("createSession rejects a negative capacity", async () => {
  const created = await createSession({
    venue: "dzerzhinsky",
    date: `${TEST_DATE_PREFIX}06`,
    startTime: "18:00",
    endTime: "20:00",
    capacity: -1,
  });
  assert.equal(created.error, "Укажите лимит мест");
});

test("updateSession keeps capacity at or above confirmed bookings and ignores pending ones", async () => {
  const date = `${TEST_DATE_PREFIX}02`;
  const created = await createSession({
    venue: "dzerzhinsky",
    date,
    startTime: "21:00",
    endTime: "23:00",
    capacity: 3,
  });
  assert.equal(created.error, undefined);
  const id = await findSessionId(date, "21:00", "23:00");
  await insertBooking(id, "edit-block-a", "confirmed");
  await insertBooking(id, "edit-block-b", "confirmed");
  await insertBooking(id, "edit-block-c", "pending");

  const increased = await updateSession({
    id,
    venue: "dzerzhinsky",
    date,
    startTime: "21:00",
    endTime: "23:00",
    capacity: 4,
  });
  assert.equal(increased.error, undefined);

  const decreased = await updateSession({
    id,
    venue: "dzerzhinsky",
    date,
    startTime: "21:00",
    endTime: "23:00",
    capacity: 2,
  });
  assert.equal(decreased.error, undefined);

  const tooLow = await updateSession({
    id,
    venue: "dzerzhinsky",
    date,
    startTime: "21:00",
    endTime: "23:00",
    capacity: 1,
  });
  assert.equal(tooLow.error, "Лимит мест не может быть меньше числа занятых мест");

  const db = await ensureDb();
  const row = await db.query<{ capacity: number }>("SELECT capacity FROM sessions WHERE id = $1", [id]);
  assert.equal(row.rows[0]?.capacity, 2);
});

test("updateSession blocks schedule changes while a booking is pending", async () => {
  const date = `${TEST_DATE_PREFIX}05`;
  const created = await createSession({
    venue: "dzerzhinsky",
    date,
    startTime: "21:00",
    endTime: "23:00",
    capacity: 3,
  });
  assert.equal(created.error, undefined);
  const id = await findSessionId(date, "21:00", "23:00");
  await insertBooking(id, "edit-schedule");

  const blocked = await updateSession({
    id,
    venue: "dzerzhinsky",
    date,
    startTime: "18:00",
    endTime: "20:00",
    capacity: 3,
  });
  assert.equal(blocked.error, "Занятие с заявками нельзя изменить");

  const listed = (await listAdminSessions({ from: date, to: date })).find((session) => session.id === id);
  assert.equal(listed?.canEdit, false);
  assert.equal(listed?.occupyingCount, 0);
  assert.equal(listed?.pendingCount, 1);
  assert.equal(listed?.remainingSeats, 3);

  const db = await ensureDb();
  const row = await db.query<{ start_time: string }>(
    "SELECT to_char(start_time, 'HH24:MI') AS start_time FROM sessions WHERE id = $1",
    [id],
  );
  assert.equal(row.rows[0]?.start_time, "21:00");
});

test("updateSession succeeds when remaining bookings are not occupying", async () => {
  const date = `${TEST_DATE_PREFIX}03`;
  const created = await createSession({
    venue: "dzerzhinsky",
    date,
    startTime: "21:00",
    endTime: "23:00",
    capacity: 3,
  });
  assert.equal(created.error, undefined);
  const id = await findSessionId(date, "21:00", "23:00");
  const bookingId = await insertBooking(id, "edit-ok");
  const db = await ensureDb();
  await db.query("UPDATE bookings SET status = 'cancelled' WHERE id = $1", [bookingId]);

  const updated = await updateSession({
    id,
    venue: "dzerzhinsky",
    date,
    startTime: "21:00",
    endTime: "23:00",
    capacity: 4,
  });
  assert.equal(updated.error, undefined);
  const row = await db.query<{ capacity: number }>("SELECT capacity FROM sessions WHERE id = $1", [id]);
  assert.equal(row.rows[0]?.capacity, 4);
});

test("cancelSession cancels the session and its pending bookings", async () => {
  const date = `${TEST_DATE_PREFIX}04`;
  const created = await createSession({
    venue: "dzerzhinsky",
    date,
    startTime: "18:00",
    endTime: "20:00",
    capacity: 3,
  });
  assert.equal(created.error, undefined);
  const id = await findSessionId(date, "18:00", "20:00");
  const bookingId = await insertBooking(id, "cancel");

  const cancelled = await cancelSession(id);
  assert.equal(cancelled.error, undefined);
  assert.deepEqual(cancelled.cancelledBookingIds, [bookingId]);

  const db = await ensureDb();
  const session = await db.query<{ status: string }>("SELECT status FROM sessions WHERE id = $1", [id]);
  const booking = await db.query<{ status: string }>("SELECT status FROM bookings WHERE id = $1", [
    bookingId,
  ]);
  assert.equal(session.rows[0]?.status, "cancelled");
  assert.equal(booking.rows[0]?.status, "cancelled");

  const events = await db.query<{ kind: string }>(
    "SELECT kind FROM booking_events WHERE booking_id = $1 ORDER BY id ASC",
    [bookingId],
  );
  assert.equal(
    events.rows.some((row) => row.kind === "cancelled"),
    true,
  );
});

test("cancelSession returns an error for a missing or invalid id", async () => {
  const missing = await cancelSession(2_147_483_647);
  assert.equal(missing.error, "Занятие не найдено");
  assert.deepEqual(missing.cancelledBookingIds, []);

  const invalid = await cancelSession(Number.NaN);
  assert.equal(invalid.error, "Занятие не найдено");
  assert.deepEqual(invalid.cancelledBookingIds, []);
});
