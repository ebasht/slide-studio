import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { ensureDb } from "@/lib/db";
import { remainingSeats } from "./rules.ts";
import { listBookingSessionsAction, submitBookingAction } from "../../app/booking/actions.ts";
import { setPublicBookingTestClient } from "./test-request.ts";
import {
  approveBooking,
  cancelBooking,
  changeBookingCar,
  createAdminBooking,
  createSiteBooking,
  rejectBooking,
  transferBooking,
} from "./bookings.ts";
import { listFreeCarsForSession, listRentableCars } from "./fleet.ts";
import { createSession, listOpenPublicSessions, listSiteSessions, updateSession } from "./sessions.ts";
import { createStudent, normalizePhone, studentVisitCount, upsertStudent } from "./students.ts";

const TEST_DATE_PREFIX = "2099-06-";
const TEST_PHONE_PREFIX = "task6-test-";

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

function ownCarInput(sessionId: number, phone = uniquePhone()) {
  return {
    sessionId,
    fullName: "Иван Иванов",
    phone,
    email: `${randomUUID()}@task6.test`,
    telegramNick: "slide_user",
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
    [`${TEST_DATE_PREFIX}%`, `${TEST_PHONE_PREFIX}%`, "%@task6.test"],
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
    [`${TEST_DATE_PREFIX}%`, `${TEST_PHONE_PREFIX}%`, "%@task6.test"],
  );
  await db.query(
    `DELETE FROM bookings
     WHERE session_id IN (SELECT id FROM sessions WHERE date::text LIKE $1)
        OR student_id IN (
          SELECT id FROM students
          WHERE phone LIKE $2 OR email LIKE $3
        )`,
    [`${TEST_DATE_PREFIX}%`, `${TEST_PHONE_PREFIX}%`, "%@task6.test"],
  );
  await db.query("DELETE FROM sessions WHERE date::text LIKE $1", [`${TEST_DATE_PREFIX}%`]);
  await db.query(
    "DELETE FROM students WHERE phone LIKE $1 OR email LIKE $2",
    [`${TEST_PHONE_PREFIX}%`, "%@task6.test"],
  );
}

async function createTestSession({
  date,
  startTime = "21:00",
  endTime = "23:00",
  capacity = 3,
  venue = "dmitrov" as const,
}: {
  date: string;
  startTime?: string;
  endTime?: string;
  capacity?: number;
  venue?: "dmitrov" | "dzerzhinsky";
}) {
  const created = await createSession({ venue, date, startTime, endTime, capacity });
  assert.equal(created.error, undefined);
  const db = await ensureDb();
  const result = await db.query<{ id: number }>(
    `SELECT id FROM sessions
     WHERE venue = $1 AND date = $2
       AND to_char(start_time, 'HH24:MI') = $3
       AND to_char(end_time, 'HH24:MI') = $4
     ORDER BY id DESC
     LIMIT 1`,
    [venue, date, startTime, endTime],
  );
  const id = result.rows[0]?.id;
  assert.ok(id, `expected session ${date} ${startTime}-${endTime}`);
  return id;
}

async function activeCount(sessionId: number) {
  const db = await ensureDb();
  const result = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM bookings
     WHERE session_id = $1 AND status IN ('pending', 'confirmed')`,
    [sessionId],
  );
  return Number(result.rows[0]?.count ?? 0);
}

async function publicSession(sessionId: number) {
  const sessions = await listOpenPublicSessions();
  const session = sessions.find((item) => item.id === sessionId);
  assert.ok(session);
  return session;
}

before(async () => {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set");
  }
  await cleanupTestRows();
  await cleanupTask8Rows();
});

after(async () => {
  try {
    await cleanupTestRows();
    await cleanupTask8Rows();
  } finally {
    const db = await ensureDb();
    await db.end();
  }
});

test("last seat is gone after one confirmed booking", () => {
  assert.equal(remainingSeats(1, [{ status: "confirmed" }]), 0);
});

test("createSiteBooking rejects a missing email", async () => {
  const result = await createSiteBooking({ ...ownCarInput(1), email: "" });
  assert.equal("error" in result, true);
  if ("error" in result) {
    assert.match(result.error, /почт/i);
  }
});

test("createSiteBooking rejects a missing telegram nick", async () => {
  const result = await createSiteBooking({ ...ownCarInput(1), telegramNick: "" });
  assert.equal("error" in result, true);
  if ("error" in result) {
    assert.match(result.error, /Telegram/i);
  }
});

test("createSiteBooking rejects missing consent", async () => {
  const result = await createSiteBooking({ ...ownCarInput(1), consent: false });
  assert.equal("error" in result, true);
  if ("error" in result) {
    assert.match(result.error, /согласи/i);
  }
});

test("createSiteBooking saves a pending site booking without taking a seat", async () => {
  const sessionId = await createTestSession({ date: `${TEST_DATE_PREFIX}01`, capacity: 2 });
  const result = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in result, true);
  if (!("bookingId" in result)) return;

  const db = await ensureDb();
  const booking = await db.query<{
    status: string;
    source: string;
    car_mode: string;
  }>("SELECT status, source, car_mode FROM bookings WHERE id = $1", [result.bookingId]);
  assert.equal(booking.rows[0]?.status, "pending");
  assert.equal(booking.rows[0]?.source, "site");
  assert.equal(booking.rows[0]?.car_mode, "own");

  const event = await db.query<{ kind: string }>(
    "SELECT kind FROM booking_events WHERE booking_id = $1",
    [result.bookingId],
  );
  assert.equal(event.rows[0]?.kind, "created");
  assert.equal(await activeCount(sessionId), 1);
  assert.equal((await publicSession(sessionId)).occupyingCount, 0);
});

test("createSiteBooking rejects a second active booking for the same student and session", async () => {
  const sessionId = await createTestSession({ date: `${TEST_DATE_PREFIX}11`, capacity: 3 });
  const phone = uniquePhone();
  const first = await createSiteBooking(ownCarInput(sessionId, phone));
  assert.equal("bookingId" in first, true);

  const duplicatePending = await createSiteBooking(ownCarInput(sessionId, phone));
  assert.equal("error" in duplicatePending, true);
  if ("error" in duplicatePending) {
    assert.equal(duplicatePending.error, "Вы уже записаны на это занятие");
  }
  assert.equal(await activeCount(sessionId), 1);

  if (!("bookingId" in first)) return;
  const approved = await approveBooking(first.bookingId);
  assert.equal(approved.error, undefined);

  const duplicateConfirmed = await createSiteBooking(ownCarInput(sessionId, phone));
  assert.equal("error" in duplicateConfirmed, true);
  if ("error" in duplicateConfirmed) {
    assert.equal(duplicateConfirmed.error, "Вы уже записаны на это занятие");
  }
  assert.equal(await activeCount(sessionId), 1);
});

test("createSiteBooking allows the same student to book again after the previous booking is rejected", async () => {
  const sessionId = await createTestSession({ date: `${TEST_DATE_PREFIX}12`, capacity: 3 });
  const phone = uniquePhone();
  const first = await createSiteBooking(ownCarInput(sessionId, phone));
  assert.equal("bookingId" in first, true);
  if (!("bookingId" in first)) return;

  const rejected = await rejectBooking(first.bookingId, "Нет мест");
  assert.equal(rejected.error, undefined);

  const second = await createSiteBooking(ownCarInput(sessionId, phone));
  assert.equal("bookingId" in second, true);
  assert.equal(await activeCount(sessionId), 1);
});

test("createSiteBooking accepts applications until the last seat is approved", async () => {
  const sessionId = await createTestSession({ date: `${TEST_DATE_PREFIX}02`, capacity: 1 });
  const first = await createSiteBooking(ownCarInput(sessionId));
  const second = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in first, true);
  assert.equal("bookingId" in second, true);
  assert.equal((await publicSession(sessionId)).isFull, false);
  if (!("bookingId" in first)) return;

  const approved = await approveBooking(first.bookingId);
  assert.equal(approved.error, undefined);
  assert.equal((await publicSession(sessionId)).isFull, true);

  const third = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("error" in third && third.error, "На это занятие мест нет");
});

test("two concurrent approvals cannot both take the last seat", async () => {
  const sessionId = await createTestSession({ date: `${TEST_DATE_PREFIX}03`, capacity: 1 });
  const first = await createSiteBooking(ownCarInput(sessionId));
  const second = await createSiteBooking(ownCarInput(sessionId));
  assert.ok("bookingId" in first && "bookingId" in second);

  const results = await Promise.all([approveBooking(first.bookingId), approveBooking(second.bookingId)]);
  assert.equal(results.filter((result) => !result.error).length, 1);
  assert.equal(results.find((result) => result.error)?.error, "На это занятие мест нет");
  assert.equal((await publicSession(sessionId)).occupyingCount, 1);
});

test("createSiteBooking rejects a cancelled or ended session", async () => {
  const cancelledId = await createTestSession({ date: `${TEST_DATE_PREFIX}04` });
  const db = await ensureDb();
  await db.query("UPDATE sessions SET status = 'cancelled' WHERE id = $1", [cancelledId]);
  const cancelled = await createSiteBooking(ownCarInput(cancelledId));
  assert.equal("error" in cancelled, true);

  const ended = await db.query<{ id: number }>(
    `INSERT INTO sessions (venue, date, start_time, end_time, capacity, status)
     VALUES ('dmitrov', '2020-01-01', '21:00', '23:00', 3, 'open')
     RETURNING id`,
  );
  const endedId = ended.rows[0].id;
  try {
    const result = await createSiteBooking(ownCarInput(endedId));
    assert.equal("error" in result, true);
  } finally {
    await db.query("DELETE FROM sessions WHERE id = $1", [endedId]);
  }
});

test("dzerzhinsky sessions are closed for site booking and open in admin", async () => {
  const closedId = await createTestSession({ date: `${TEST_DATE_PREFIX}25`, venue: "dzerzhinsky" });
  const openId = await createTestSession({ date: `${TEST_DATE_PREFIX}25`, venue: "dmitrov" });

  for (const list of [await listSiteSessions(), await listBookingSessionsAction()]) {
    assert.equal(list.some((session) => session.id === closedId), false);
    assert.equal(list.some((session) => session.id === openId), true);
  }
  assert.equal((await publicSession(closedId)).venue, "dzerzhinsky");

  assert.deepEqual(await createSiteBooking(ownCarInput(closedId)), {
    error: "Запись на эту площадку через сайт недоступна",
  });
  assert.equal(await activeCount(closedId), 0);

  const admin = await createAdminBooking(ownCarInput(closedId));
  assert.equal("bookingId" in admin, true);
});

function uniqueRussianSubscriber() {
  const suffix = String(Math.floor(Math.random() * 10_000_000)).padStart(7, "0");
  return `900${suffix}`;
}

test("normalizePhone maps Russian formats to one canonical number", () => {
  assert.equal(normalizePhone("+7 900 000-00-01"), "+79000000001");
  assert.equal(normalizePhone("89000000001"), "+79000000001");
  assert.equal(normalizePhone("+79000000001"), "+79000000001");
});

test("createSiteBooking rejects a rental car taken on an overlapping session", async () => {
  const cars = await listRentableCars();
  assert.ok(cars.length > 0);
  const carId = cars[0].id;

  const morningId = await createTestSession({
    date: `${TEST_DATE_PREFIX}05`,
    venue: "dzerzhinsky",
    startTime: "10:00",
    endTime: "15:00",
    capacity: 9,
  });
  const overlapId = await createTestSession({
    date: `${TEST_DATE_PREFIX}05`,
    venue: "dmitrov",
    startTime: "14:00",
    endTime: "16:00",
    capacity: 3,
  });
  const eveningId = await createTestSession({
    date: `${TEST_DATE_PREFIX}05`,
    venue: "dmitrov",
    startTime: "21:00",
    endTime: "23:00",
    capacity: 3,
  });

  const first = await createAdminBooking({
    ...ownCarInput(morningId),
    carMode: "rental",
    fleetCarId: carId,
    ownMake: null,
    ownModel: null,
    ownPlate: null,
  });
  assert.equal("bookingId" in first, true);

  const overlap = await createSiteBooking({
    ...ownCarInput(overlapId),
    carMode: "rental",
    fleetCarId: carId,
    ownMake: null,
    ownModel: null,
    ownPlate: null,
  });
  assert.equal("error" in overlap, true);

  const evening = await createSiteBooking({
    ...ownCarInput(eveningId),
    carMode: "rental",
    fleetCarId: carId,
    ownMake: null,
    ownModel: null,
    ownPlate: null,
  });
  assert.equal("bookingId" in evening, true);
});

test("two concurrent overlapping rental approvals cannot both take the same car", async () => {
  const cars = await listRentableCars();
  assert.ok(cars.length > 0);
  const carId = cars[0].id;

  const morningId = await createTestSession({
    date: `${TEST_DATE_PREFIX}09`,
    venue: "dmitrov",
    startTime: "10:00",
    endTime: "15:00",
    capacity: 9,
  });
  const overlapId = await createTestSession({
    date: `${TEST_DATE_PREFIX}26`,
    startTime: "14:00",
    endTime: "16:00",
    capacity: 3,
  });

  const rentalInput = (sessionId: number) => ({
    ...ownCarInput(sessionId),
    carMode: "rental" as const,
    fleetCarId: carId,
    ownMake: null,
    ownModel: null,
    ownPlate: null,
  });

  const morning = await createSiteBooking(rentalInput(morningId));
  const overlap = await createSiteBooking(rentalInput(overlapId));
  assert.ok("bookingId" in morning && "bookingId" in overlap);
  // A pending booking on the other venue, as left from before site booking there closed.
  const db = await ensureDb();
  await db.query("UPDATE sessions SET venue = 'dzerzhinsky', date = $2 WHERE id = $1", [
    overlapId,
    `${TEST_DATE_PREFIX}09`,
  ]);

  const results = await Promise.all([approveBooking(morning.bookingId), approveBooking(overlap.bookingId)]);
  assert.equal(results.filter((result) => !result.error).length, 1);
  assert.equal(results.find((result) => result.error)?.error, "Выбранная машина занята");
});

test("upsertStudent finds the student by phone and updates contacts", async () => {
  const phone = uniquePhone();
  const firstId = await upsertStudent({
    fullName: "Первое Имя",
    phone,
    email: "first@task6.test",
    telegramNick: null,
  });
  const secondId = await upsertStudent({
    fullName: "Второе Имя",
    phone,
    email: "second@task6.test",
    telegramNick: "new_nick",
  });
  assert.equal(secondId, firstId);

  const db = await ensureDb();
  const row = await db.query<{
    full_name: string;
    email: string;
    telegram_nick: string | null;
  }>("SELECT full_name, email, telegram_nick FROM students WHERE id = $1", [firstId]);
  assert.equal(row.rows[0]?.full_name, "Второе Имя");
  assert.equal(row.rows[0]?.email, "second@task6.test");
  assert.equal(row.rows[0]?.telegram_nick, "new_nick");
});

test("upsertStudent treats formatted Russian phones as the same student", async () => {
  const subscriber = uniqueRussianSubscriber();
  const formatted = `+7 ${subscriber.slice(0, 3)} ${subscriber.slice(3, 6)}-${subscriber.slice(6, 8)}-${subscriber.slice(8, 10)}`;
  const withEight = `8${subscriber}`;
  const canonical = `+7${subscriber}`;

  const firstId = await upsertStudent({
    fullName: "Первое Имя",
    phone: formatted,
    email: "first-phone@task6.test",
    telegramNick: "keep_nick",
  });
  const secondId = await upsertStudent({
    fullName: "Второе Имя",
    phone: withEight,
    email: "second-phone@task6.test",
    telegramNick: "keep_nick",
  });
  const thirdId = await upsertStudent({
    fullName: "Третье Имя",
    phone: canonical,
    email: "third-phone@task6.test",
    telegramNick: "",
  });
  assert.equal(secondId, firstId);
  assert.equal(thirdId, firstId);

  const db = await ensureDb();
  const row = await db.query<{
    phone: string;
    full_name: string;
    email: string;
    telegram_nick: string | null;
  }>("SELECT phone, full_name, email, telegram_nick FROM students WHERE id = $1", [firstId]);
  assert.equal(row.rows[0]?.phone, canonical);
  assert.equal(row.rows[0]?.full_name, "Третье Имя");
  assert.equal(row.rows[0]?.email, "third-phone@task6.test");
  assert.equal(row.rows[0]?.telegram_nick, "keep_nick");

  const matches = await db.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM students WHERE phone = $1 OR phone = $2 OR phone = $3",
    [formatted, withEight, canonical],
  );
  assert.equal(Number(matches.rows[0]?.count ?? 0), 1);
});

test("createSiteBooking rejects a session with capacity 0", async () => {
  const sessionId = await createTestSession({ date: `${TEST_DATE_PREFIX}19`, capacity: 0 });
  const result = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("error" in result, true);
  if ("error" in result) {
    assert.equal(result.error, "На это занятие мест нет");
  }
  assert.equal(await activeCount(sessionId), 0);
});

test("createAdminBooking adds a student to a session with capacity 0", async () => {
  const sessionId = await createTestSession({ date: `${TEST_DATE_PREFIX}20`, capacity: 0 });
  const first = await createAdminBooking(ownCarInput(sessionId));
  const second = await createAdminBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in first, true);
  assert.equal("bookingId" in second, true);
  assert.equal(await activeCount(sessionId), 2);
});

test("createAdminBooking saves a confirmed admin booking", async () => {
  const sessionId = await createTestSession({ date: `${TEST_DATE_PREFIX}06`, capacity: 2 });
  const input = ownCarInput(sessionId);
  const result = await createAdminBooking({
    sessionId: input.sessionId,
    fullName: input.fullName,
    phone: input.phone,
    email: input.email,
    telegramNick: input.telegramNick,
    carMode: input.carMode,
    ownMake: input.ownMake,
    ownModel: input.ownModel,
    ownPlate: input.ownPlate,
    comment: input.comment,
  });
  assert.equal("bookingId" in result, true);
  if (!("bookingId" in result)) return;

  const db = await ensureDb();
  const booking = await db.query<{ status: string; source: string }>(
    "SELECT status, source FROM bookings WHERE id = $1",
    [result.bookingId],
  );
  assert.equal(booking.rows[0]?.status, "confirmed");
  assert.equal(booking.rows[0]?.source, "admin");
  assert.equal(await activeCount(sessionId), 1);
});

test("listRentableCars returns only cars available for rent", async () => {
  const cars = await listRentableCars();
  assert.ok(cars.length >= 5);
  assert.equal(
    cars.every((car) => car.rentable && car.name && car.gearbox && car.image),
    true,
  );
});

test("listFreeCarsForSession hides a car taken on an overlapping session", async () => {
  const cars = await listRentableCars();
  assert.ok(cars.length > 0);
  const carId = cars[0].id;

  const morningId = await createTestSession({
    date: `${TEST_DATE_PREFIX}10`,
    venue: "dmitrov",
    startTime: "10:00",
    endTime: "15:00",
    capacity: 9,
  });
  const overlapId = await createTestSession({
    date: `${TEST_DATE_PREFIX}10`,
    venue: "dzerzhinsky",
    startTime: "14:00",
    endTime: "16:00",
    capacity: 3,
  });
  const eveningId = await createTestSession({
    date: `${TEST_DATE_PREFIX}10`,
    venue: "dzerzhinsky",
    startTime: "21:00",
    endTime: "23:00",
    capacity: 3,
  });

  const booked = await createAdminBooking({
    ...ownCarInput(morningId),
    carMode: "rental",
    fleetCarId: carId,
    ownMake: null,
    ownModel: null,
    ownPlate: null,
  });
  assert.equal("bookingId" in booked, true);

  const overlapCars = await listFreeCarsForSession(overlapId);
  const eveningCars = await listFreeCarsForSession(eveningId);
  assert.equal(
    overlapCars.some((car) => car.id === carId),
    false,
  );
  assert.equal(
    eveningCars.some((car) => car.id === carId),
    true,
  );
  assert.equal(await listFreeCarsForSession(0).then((rows) => rows.length), 0);
});

function bookingForm(sessionId: number, overrides: Record<string, string> = {}) {
  const formData = new FormData();
  const fields = {
    sessionId: String(sessionId),
    fullName: "Иван Иванов",
    phone: uniquePhone(),
    email: `${randomUUID()}@task6.test`,
    telegramNick: "slide_user",
    carMode: "own",
    ownMake: "ВАЗ",
    ownModel: "2107",
    ownPlate: "А111АА777",
    consent: "on",
    website: "",
    formStartedAt: String(Date.now() - 5000),
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

test("submitBookingAction saves a booking without a consent checkbox", async () => {
  setPublicBookingTestClient({ ip: `task6-${randomUUID()}`, clientId: randomUUID() });
  const sessionId = await createTestSession({ date: `${TEST_DATE_PREFIX}07` });
  const formData = bookingForm(sessionId);
  formData.delete("consent");
  const result = await submitBookingAction(formData);
  assert.equal(result.error, undefined);
  assert.equal(typeof result.bookingId, "number");
  assert.equal(await activeCount(sessionId), 1);
});

test("submitBookingAction saves a pending booking", async () => {
  setPublicBookingTestClient({ ip: `task6-${randomUUID()}`, clientId: randomUUID() });
  const sessionId = await createTestSession({ date: `${TEST_DATE_PREFIX}08` });
  const result = await submitBookingAction(bookingForm(sessionId));
  assert.equal(result.error, undefined);
  assert.equal(typeof result.bookingId, "number");

  const db = await ensureDb();
  const booking = await db.query<{ status: string; source: string }>(
    "SELECT status, source FROM bookings WHERE id = $1",
    [result.bookingId],
  );
  assert.equal(booking.rows[0]?.status, "pending");
  assert.equal(booking.rows[0]?.source, "site");
});

const TASK8_DATE_PREFIX = "2099-08-";
const TASK8_PHONE_PREFIX = "task8-test-";

function task8Phone() {
  return `${TASK8_PHONE_PREFIX}${randomUUID()}`;
}

function task8OwnCar(sessionId: number, phone = task8Phone()) {
  return {
    ...ownCarInput(sessionId, phone),
    email: `${randomUUID()}@task8.test`,
  };
}

async function cleanupTask8Rows() {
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
    [`${TASK8_DATE_PREFIX}%`, `${TASK8_PHONE_PREFIX}%`, "%@task8.test"],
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
    [`${TASK8_DATE_PREFIX}%`, `${TASK8_PHONE_PREFIX}%`, "%@task8.test"],
  );
  await db.query(
    `DELETE FROM bookings
     WHERE session_id IN (SELECT id FROM sessions WHERE date::text LIKE $1)
        OR student_id IN (
          SELECT id FROM students
          WHERE phone LIKE $2 OR email LIKE $3
        )`,
    [`${TASK8_DATE_PREFIX}%`, `${TASK8_PHONE_PREFIX}%`, "%@task8.test"],
  );
  await db.query("DELETE FROM sessions WHERE date::text LIKE $1", [`${TASK8_DATE_PREFIX}%`]);
  await db.query(
    "DELETE FROM students WHERE phone LIKE $1 OR email LIKE $2",
    [`${TASK8_PHONE_PREFIX}%`, "%@task8.test"],
  );
}

async function bookingStatus(bookingId: number) {
  const db = await ensureDb();
  const result = await db.query<{ status: string; session_id: number }>(
    "SELECT status, session_id FROM bookings WHERE id = $1",
    [bookingId],
  );
  return result.rows[0];
}

async function bookingEventKinds(bookingId: number) {
  const db = await ensureDb();
  const result = await db.query<{ kind: string }>(
    "SELECT kind FROM booking_events WHERE booking_id = $1 ORDER BY id ASC",
    [bookingId],
  );
  return result.rows.map((row) => row.kind);
}

test("approveBooking confirms a pending booking", async () => {
  await cleanupTask8Rows();
  const sessionId = await createTestSession({ date: `${TASK8_DATE_PREFIX}01`, capacity: 2 });
  const created = await createSiteBooking(task8OwnCar(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const result = await approveBooking(created.bookingId);
  assert.equal("error" in result, false);
  assert.equal((await bookingStatus(created.bookingId))?.status, "confirmed");
  assert.equal((await bookingEventKinds(created.bookingId)).includes("approved"), true);
  assert.equal(await activeCount(sessionId), 1);
});

test("approveBooking keeps the booking pending when the session is full", async () => {
  await cleanupTask8Rows();
  const date = `${TASK8_DATE_PREFIX}21`;
  const sessionId = await createTestSession({ date, capacity: 1 });
  const waiting = await createSiteBooking(task8OwnCar(sessionId));
  const seated = await createAdminBooking(task8OwnCar(sessionId));
  assert.ok("bookingId" in waiting && "bookingId" in seated);

  const full = await approveBooking(waiting.bookingId);
  assert.equal(full.error, "На это занятие мест нет");
  assert.equal((await bookingStatus(waiting.bookingId))?.status, "pending");
  assert.equal((await bookingEventKinds(waiting.bookingId)).includes("approved"), false);

  const raised = await updateSession({
    id: sessionId,
    venue: "dmitrov",
    date,
    startTime: "21:00",
    endTime: "23:00",
    capacity: 2,
  });
  assert.equal(raised.error, undefined);
  const approved = await approveBooking(waiting.bookingId);
  assert.equal(approved.error, undefined);
  assert.equal((await bookingStatus(waiting.bookingId))?.status, "confirmed");
});

test("approveBooking ignores the limit on a session with capacity 0", async () => {
  await cleanupTask8Rows();
  const sourceId = await createTestSession({ date: `${TASK8_DATE_PREFIX}22`, capacity: 1 });
  const targetId = await createTestSession({ date: `${TASK8_DATE_PREFIX}23`, capacity: 0 });
  const created = await createSiteBooking(task8OwnCar(sourceId));
  assert.ok("bookingId" in created);
  assert.equal((await transferBooking(created.bookingId, targetId)).error, undefined);

  const approved = await approveBooking(created.bookingId);
  assert.equal(approved.error, undefined);
  assert.equal((await bookingStatus(created.bookingId))?.status, "confirmed");
});

test("approveBooking is a no-op success for an already confirmed booking", async () => {
  await cleanupTask8Rows();
  const sessionId = await createTestSession({ date: `${TASK8_DATE_PREFIX}02`, capacity: 2 });
  const created = await createAdminBooking(task8OwnCar(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const before = await bookingEventKinds(created.bookingId);
  const result = await approveBooking(created.bookingId);
  assert.equal("error" in result, false);
  assert.equal((await bookingStatus(created.bookingId))?.status, "confirmed");
  assert.deepEqual(await bookingEventKinds(created.bookingId), before);
});

test("approveBooking rejects a rejected or cancelled booking", async () => {
  await cleanupTask8Rows();
  const sessionId = await createTestSession({ date: `${TASK8_DATE_PREFIX}03`, capacity: 3 });
  const rejected = await createSiteBooking(task8OwnCar(sessionId));
  const cancelled = await createSiteBooking(task8OwnCar(sessionId));
  assert.equal("bookingId" in rejected, true);
  assert.equal("bookingId" in cancelled, true);
  if (!("bookingId" in rejected) || !("bookingId" in cancelled)) return;

  const db = await ensureDb();
  await db.query("UPDATE bookings SET status = 'rejected' WHERE id = $1", [rejected.bookingId]);
  await db.query("UPDATE bookings SET status = 'cancelled' WHERE id = $1", [cancelled.bookingId]);

  const rejectedResult = await approveBooking(rejected.bookingId);
  const cancelledResult = await approveBooking(cancelled.bookingId);
  assert.equal("error" in rejectedResult, true);
  assert.equal("error" in cancelledResult, true);
  if ("error" in rejectedResult) {
    assert.equal(rejectedResult.error, "Эту заявку нельзя одобрить");
  }
  if ("error" in cancelledResult) {
    assert.equal(cancelledResult.error, "Эту заявку нельзя одобрить");
  }
  assert.equal((await bookingStatus(rejected.bookingId))?.status, "rejected");
  assert.equal((await bookingStatus(cancelled.bookingId))?.status, "cancelled");
});

test("rejectBooking rejects a pending booking", async () => {
  await cleanupTask8Rows();
  const sessionId = await createTestSession({ date: `${TASK8_DATE_PREFIX}04`, capacity: 1 });
  const created = await createSiteBooking(task8OwnCar(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;
  assert.equal(await activeCount(sessionId), 1);

  const result = await rejectBooking(created.bookingId, "Нет свободной машины");
  assert.equal("error" in result, false);
  assert.equal((await bookingStatus(created.bookingId))?.status, "rejected");
  assert.equal((await bookingEventKinds(created.bookingId)).includes("rejected"), true);
  assert.equal(await activeCount(sessionId), 0);
});

test("rejectBooking requires a reason and stores it separately from the student comment", async () => {
  await cleanupTask8Rows();
  const sessionId = await createTestSession({ date: `${TASK8_DATE_PREFIX}18`, capacity: 2 });
  const created = await createSiteBooking({
    ...task8OwnCar(sessionId),
    comment: "Нужен шлем",
  });
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const empty = await rejectBooking(created.bookingId, "   ");
  assert.equal("error" in empty, true);
  if ("error" in empty) {
    assert.equal(empty.error, "Укажите причину отказа");
  }
  assert.equal((await bookingStatus(created.bookingId))?.status, "pending");

  const result = await rejectBooking(created.bookingId, "  Нет свободной машины  ");
  assert.equal("error" in result, false);

  const db = await ensureDb();
  const row = await db.query<{ status: string; comment: string | null; reject_reason: string | null }>(
    "SELECT status, comment, reject_reason FROM bookings WHERE id = $1",
    [created.bookingId],
  );
  assert.equal(row.rows[0]?.status, "rejected");
  assert.equal(row.rows[0]?.comment, "Нужен шлем");
  assert.equal(row.rows[0]?.reject_reason, "Нет свободной машины");
});

test("cancelBooking requires a reason and stores it separately from the student comment", async () => {
  await cleanupTask8Rows();
  const sessionId = await createTestSession({ date: `${TASK8_DATE_PREFIX}19`, capacity: 2 });
  const created = await createAdminBooking({
    ...task8OwnCar(sessionId),
    comment: "Нужен шлем",
  });
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const empty = await cancelBooking(created.bookingId, "   ");
  assert.equal("error" in empty, true);
  if ("error" in empty) {
    assert.equal(empty.error, "Укажите причину отмены");
  }
  assert.equal((await bookingStatus(created.bookingId))?.status, "confirmed");

  const result = await cancelBooking(created.bookingId, "  Ученик не сможет приехать  ");
  assert.equal("error" in result, false);

  const db = await ensureDb();
  const row = await db.query<{
    status: string;
    comment: string | null;
    cancel_reason: string | null;
  }>("SELECT status, comment, cancel_reason FROM bookings WHERE id = $1", [created.bookingId]);
  assert.equal(row.rows[0]?.status, "cancelled");
  assert.equal(row.rows[0]?.comment, "Нужен шлем");
  assert.equal(row.rows[0]?.cancel_reason, "Ученик не сможет приехать");
});

test("transferBooking moves a confirmed booking and keeps its status", async () => {
  await cleanupTask8Rows();
  const sourceId = await createTestSession({ date: `${TASK8_DATE_PREFIX}05`, capacity: 2 });
  const targetId = await createTestSession({
    date: `${TASK8_DATE_PREFIX}06`,
    capacity: 2,
    startTime: "21:00",
    endTime: "23:00",
  });
  const created = await createAdminBooking(task8OwnCar(sourceId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;
  assert.equal(await activeCount(sourceId), 1);

  const result = await transferBooking(created.bookingId, targetId);
  assert.equal("error" in result, false);
  const row = await bookingStatus(created.bookingId);
  assert.equal(row?.status, "confirmed");
  assert.equal(row?.session_id, targetId);
  assert.equal((await bookingEventKinds(created.bookingId)).includes("transferred"), true);
  assert.equal(await activeCount(sourceId), 0);
  assert.equal(await activeCount(targetId), 1);
});

test("transferBooking keeps a pending booking pending", async () => {
  await cleanupTask8Rows();
  const sourceId = await createTestSession({ date: `${TASK8_DATE_PREFIX}07`, capacity: 2 });
  const targetId = await createTestSession({ date: `${TASK8_DATE_PREFIX}08`, capacity: 2 });
  const created = await createSiteBooking(task8OwnCar(sourceId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const result = await transferBooking(created.bookingId, targetId);
  assert.equal("error" in result, false);
  const row = await bookingStatus(created.bookingId);
  assert.equal(row?.status, "pending");
  assert.equal(row?.session_id, targetId);
});

test("transferBooking rejects a full target session", async () => {
  await cleanupTask8Rows();
  const sourceId = await createTestSession({ date: `${TASK8_DATE_PREFIX}09`, capacity: 2 });
  const targetId = await createTestSession({ date: `${TASK8_DATE_PREFIX}10`, capacity: 1 });
  const moving = await createAdminBooking(task8OwnCar(sourceId));
  const occupying = await createAdminBooking(task8OwnCar(targetId));
  assert.equal("bookingId" in moving, true);
  assert.equal("bookingId" in occupying, true);
  if (!("bookingId" in moving)) return;

  const result = await transferBooking(moving.bookingId, targetId);
  assert.equal("error" in result, true);
  if ("error" in result) {
    assert.equal(result.error, "На это занятие мест нет");
  }
  assert.equal((await bookingStatus(moving.bookingId))?.session_id, sourceId);
  assert.equal(await activeCount(sourceId), 1);
  assert.equal(await activeCount(targetId), 1);
});

test("transferBooking moves a booking onto a session with capacity 0", async () => {
  await cleanupTask8Rows();
  const sourceId = await createTestSession({ date: `${TASK8_DATE_PREFIX}19`, capacity: 2 });
  const targetId = await createTestSession({ date: `${TASK8_DATE_PREFIX}20`, capacity: 0 });
  const moving = await createAdminBooking(task8OwnCar(sourceId));
  assert.equal("bookingId" in moving, true);
  if (!("bookingId" in moving)) return;

  const result = await transferBooking(moving.bookingId, targetId);
  assert.equal("error" in result, false);
  assert.equal((await bookingStatus(moving.bookingId))?.session_id, targetId);
  assert.equal(await activeCount(sourceId), 0);
  assert.equal(await activeCount(targetId), 1);
});

test("transferBooking rejects a cancelled or ended target session", async () => {
  await cleanupTask8Rows();
  const sourceId = await createTestSession({ date: `${TASK8_DATE_PREFIX}11`, capacity: 2 });
  const cancelledId = await createTestSession({ date: `${TASK8_DATE_PREFIX}12`, capacity: 2 });
  const created = await createAdminBooking(task8OwnCar(sourceId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const db = await ensureDb();
  await db.query("UPDATE sessions SET status = 'cancelled' WHERE id = $1", [cancelledId]);
  const cancelled = await transferBooking(created.bookingId, cancelledId);
  assert.equal("error" in cancelled, true);

  const ended = await db.query<{ id: number }>(
    `INSERT INTO sessions (venue, date, start_time, end_time, capacity, status)
     VALUES ('dzerzhinsky', '2020-01-02', '21:00', '23:00', 3, 'open')
     RETURNING id`,
  );
  const endedId = ended.rows[0].id;
  try {
    const result = await transferBooking(created.bookingId, endedId);
    assert.equal("error" in result, true);
    assert.equal((await bookingStatus(created.bookingId))?.session_id, sourceId);
  } finally {
    await db.query("DELETE FROM sessions WHERE id = $1", [endedId]);
  }
});

test("transferBooking rejects a rental car taken on an overlapping target session", async () => {
  await cleanupTask8Rows();
  const cars = await listRentableCars();
  assert.ok(cars.length > 0);
  const carId = cars[0].id;

  const morningId = await createTestSession({
    date: `${TASK8_DATE_PREFIX}13`,
    venue: "dmitrov",
    startTime: "10:00",
    endTime: "15:00",
    capacity: 9,
  });
  const eveningId = await createTestSession({
    date: `${TASK8_DATE_PREFIX}13`,
    venue: "dzerzhinsky",
    startTime: "21:00",
    endTime: "23:00",
    capacity: 3,
  });
  const overlapId = await createTestSession({
    date: `${TASK8_DATE_PREFIX}13`,
    venue: "dzerzhinsky",
    startTime: "14:00",
    endTime: "16:00",
    capacity: 3,
  });

  const rental = {
    carMode: "rental" as const,
    fleetCarId: carId,
    ownMake: null,
    ownModel: null,
    ownPlate: null,
  };
  const moving = await createAdminBooking({ ...task8OwnCar(eveningId), ...rental });
  const occupying = await createAdminBooking({ ...task8OwnCar(morningId), ...rental });
  assert.equal("bookingId" in moving, true);
  assert.equal("bookingId" in occupying, true);
  if (!("bookingId" in moving)) return;

  const blocked = await transferBooking(moving.bookingId, overlapId);
  assert.equal("error" in blocked, true);
  if ("error" in blocked) {
    assert.equal(blocked.error, "Выбранная машина занята");
  }
  assert.equal((await bookingStatus(moving.bookingId))?.session_id, eveningId);
});

test("studentVisitCount counts confirmed bookings on ended open sessions", async () => {
  await cleanupTask8Rows();
  const db = await ensureDb();
  const phone = task8Phone();
  const studentId = await upsertStudent({
    fullName: "Посетитель",
    phone,
    email: "visit@task8.test",
    telegramNick: null,
  });

  const ended = await db.query<{ id: number }>(
    `INSERT INTO sessions (venue, date, start_time, end_time, capacity, status)
     VALUES ('dzerzhinsky', '2020-02-01', '21:00', '23:00', 3, 'open')
     RETURNING id`,
  );
  const cancelledEnded = await db.query<{ id: number }>(
    `INSERT INTO sessions (venue, date, start_time, end_time, capacity, status)
     VALUES ('dzerzhinsky', '2020-02-02', '21:00', '23:00', 3, 'cancelled')
     RETURNING id`,
  );
  const futureId = await createTestSession({ date: `${TASK8_DATE_PREFIX}14`, capacity: 3 });
  const endedId = ended.rows[0].id;
  const cancelledId = cancelledEnded.rows[0].id;

  try {
    await db.query(
      `INSERT INTO bookings (session_id, student_id, status, car_mode, own_make, own_model, own_plate, source)
       VALUES
         ($1, $4, 'confirmed', 'own', 'ВАЗ', '2107', 'А111АА777', 'admin'),
         ($2, $4, 'confirmed', 'own', 'ВАЗ', '2107', 'А111АА777', 'admin'),
         ($3, $4, 'confirmed', 'own', 'ВАЗ', '2107', 'А111АА777', 'admin'),
         ($1, $4, 'pending', 'own', 'ВАЗ', '2107', 'А111АА777', 'site')`,
      [endedId, cancelledId, futureId, studentId],
    );
    assert.equal(await studentVisitCount(studentId), 1);
  } finally {
    await db.query("DELETE FROM booking_events WHERE booking_id IN (SELECT id FROM bookings WHERE student_id = $1)", [
      studentId,
    ]);
    await db.query("DELETE FROM bookings WHERE student_id = $1", [studentId]);
    await db.query("DELETE FROM sessions WHERE id = ANY($1::int[])", [[endedId, cancelledId]]);
  }
});

test("changeBookingCar updates the car on an occupying booking", async () => {
  await cleanupTask8Rows();
  const sessionId = await createTestSession({ date: `${TASK8_DATE_PREFIX}15`, capacity: 2 });
  const created = await createAdminBooking(task8OwnCar(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const result = await changeBookingCar(created.bookingId, {
    carMode: "own",
    ownMake: "Subaru",
    ownModel: "BRZ",
    ownPlate: "В222ВВ777",
  });
  assert.equal("error" in result, false);

  const db = await ensureDb();
  const row = await db.query<{
    status: string;
    car_mode: string;
    own_make: string | null;
    own_model: string | null;
    own_plate: string | null;
  }>("SELECT status, car_mode, own_make, own_model, own_plate FROM bookings WHERE id = $1", [
    created.bookingId,
  ]);
  assert.equal(row.rows[0]?.status, "confirmed");
  assert.equal(row.rows[0]?.car_mode, "own");
  assert.equal(row.rows[0]?.own_make, "Subaru");
  assert.equal(row.rows[0]?.own_model, "BRZ");
  assert.equal(row.rows[0]?.own_plate, "В222ВВ777");
  assert.equal((await bookingEventKinds(created.bookingId)).includes("car_changed"), true);
});

test("transferBooking and a concurrent booking on the target both finish", async () => {
  await cleanupTask8Rows();
  const sourceId = await createTestSession({ date: `${TASK8_DATE_PREFIX}16`, capacity: 2 });
  const targetId = await createTestSession({ date: `${TASK8_DATE_PREFIX}17`, capacity: 2 });
  const created = await createAdminBooking(task8OwnCar(sourceId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const [transfer, booking] = await Promise.all([
    transferBooking(created.bookingId, targetId),
    createSiteBooking(task8OwnCar(targetId)),
  ]);
  assert.equal("error" in transfer, false);
  assert.equal("bookingId" in booking, true);
  assert.equal((await bookingStatus(created.bookingId))?.session_id, targetId);
  assert.equal(await activeCount(sourceId), 0);
  assert.equal(await activeCount(targetId), 2);
});

test("createStudent rejects a phone that is already taken", async () => {
  await cleanupTask8Rows();
  const phone = task8Phone();
  const first = await createStudent({
    fullName: "Первый Ученик",
    phone,
    email: "first-student@task8.test",
    telegramNick: "first_student",
  });
  assert.equal("studentId" in first, true);

  const second = await createStudent({
    fullName: "Второй Ученик",
    phone,
    email: "second-student@task8.test",
    telegramNick: "second_student",
  });
  assert.equal("error" in second, true);
  if ("error" in second) {
    assert.equal(second.error, "Этот телефон уже занят");
  }
});

test("two concurrent createStudent calls cannot both take the same phone", async () => {
  await cleanupTask8Rows();
  const phone = task8Phone();
  const input = {
    fullName: "Гонка Телефона",
    phone,
    email: "race-student@task8.test",
    telegramNick: "race_student",
  };
  const [left, right] = await Promise.all([createStudent(input), createStudent(input)]);
  const successes = [left, right].filter((result) => "studentId" in result);
  const failures = [left, right].filter((result) => "error" in result);
  assert.equal(successes.length, 1);
  assert.equal(failures.length, 1);
  if ("error" in failures[0]) {
    assert.equal(failures[0].error, "Этот телефон уже занят");
  }
});
