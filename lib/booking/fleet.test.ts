import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { ensureDb } from "@/lib/db";
import { approveBooking, createSiteBooking } from "./bookings.ts";
import {
  createFleetCar,
  deleteFleetCar,
  listFleetWithBookings,
  listFreeCarsForSession,
  listRentableCars,
  setFleetCarRentable,
} from "./fleet.ts";
import { createSession } from "./sessions.ts";

const TEST_DATE_PREFIX = "2099-09-";
const TEST_PHONE_PREFIX = "task9-test-";
const TEST_SLUG_PREFIX = "task9-";
const TEST_EMAIL_SUFFIX = "@task9.test";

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

function uniqueSlug() {
  return `${TEST_SLUG_PREFIX}${randomUUID()}`;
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
    [`${TEST_DATE_PREFIX}%`, `${TEST_PHONE_PREFIX}%`, `%${TEST_EMAIL_SUFFIX}`],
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
    [`${TEST_DATE_PREFIX}%`, `${TEST_PHONE_PREFIX}%`, `%${TEST_EMAIL_SUFFIX}`],
  );
  await db.query(
    `DELETE FROM bookings
     WHERE session_id IN (SELECT id FROM sessions WHERE date::text LIKE $1)
        OR student_id IN (
          SELECT id FROM students
          WHERE phone LIKE $2 OR email LIKE $3
        )
        OR fleet_car_id IN (SELECT id FROM fleet_cars WHERE slug LIKE $4)`,
    [`${TEST_DATE_PREFIX}%`, `${TEST_PHONE_PREFIX}%`, `%${TEST_EMAIL_SUFFIX}`, `${TEST_SLUG_PREFIX}%`],
  );
  await db.query("DELETE FROM sessions WHERE date::text LIKE $1", [`${TEST_DATE_PREFIX}%`]);
  await db.query(
    "DELETE FROM students WHERE phone LIKE $1 OR email LIKE $2",
    [`${TEST_PHONE_PREFIX}%`, `%${TEST_EMAIL_SUFFIX}`],
  );
  await db.query("DELETE FROM fleet_cars WHERE slug LIKE $1", [`${TEST_SLUG_PREFIX}%`]);
}

async function createTestSession({
  date,
  startTime = "21:00",
  endTime = "23:00",
  capacity = 3,
  venue = "dzerzhinsky" as const,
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

async function createTestCar() {
  const slug = uniqueSlug();
  const created = await createFleetCar({
    name: "Тестовая машина",
    gearbox: "МКПП",
    image: "/cars/vaz-2105.webp",
    slug,
    plate: "А111АА777",
  });
  assert.equal("carId" in created, true);
  if (!("carId" in created)) {
    throw new Error("expected fleet car");
  }
  return created.carId;
}

function rentalInput(sessionId: number, fleetCarId: number) {
  return {
    sessionId,
    fullName: "Иван Иванов",
    phone: uniquePhone(),
    email: `${randomUUID()}${TEST_EMAIL_SUFFIX}`,
    telegramNick: "slide_user",
    carMode: "rental" as const,
    ownMake: null,
    ownModel: null,
    ownPlate: null,
    fleetCarId,
    comment: "Тест",
    consent: true,
  };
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

test("hiding a car removes it from rental lists", async () => {
  const carId = await createTestCar();
  const hidden = await setFleetCarRentable(carId, false);
  assert.equal(hidden.error, undefined);

  const rentable = await listRentableCars();
  assert.equal(
    rentable.some((car) => car.id === carId),
    false,
  );

  const fleet = await listFleetWithBookings();
  const listed = fleet.find((car) => car.id === carId);
  assert.ok(listed);
  assert.equal(listed.rentable, false);
});

test("hidden car is unavailable for a session even when free", async () => {
  const carId = await createTestCar();
  const sessionId = await createTestSession({
    date: `${TEST_DATE_PREFIX}01`,
    venue: "dmitrov",
    startTime: "10:00",
    endTime: "15:00",
    capacity: 9,
  });

  const beforeHide = await listFreeCarsForSession(sessionId);
  assert.equal(
    beforeHide.some((car) => car.id === carId),
    true,
  );

  const hidden = await setFleetCarRentable(carId, false);
  assert.equal(hidden.error, undefined);

  const afterHide = await listFreeCarsForSession(sessionId);
  assert.equal(
    afterHide.some((car) => car.id === carId),
    false,
  );
});

test("delete is refused when a pending booking references the car", async () => {
  const carId = await createTestCar();
  const sessionId = await createTestSession({
    date: `${TEST_DATE_PREFIX}02`,
    venue: "dzerzhinsky",
    startTime: "21:00",
    endTime: "23:00",
    capacity: 3,
  });
  const booked = await createSiteBooking(rentalInput(sessionId, carId));
  assert.equal("bookingId" in booked, true);

  const deleted = await deleteFleetCar(carId);
  assert.equal(deleted.error, "Машину с активными бронями можно только скрыть");

  const fleet = await listFleetWithBookings();
  const listed = fleet.find((car) => car.id === carId);
  assert.ok(listed);
  assert.equal(listed.bookings.length > 0, true);
});

test("delete succeeds when the car has no active bookings", async () => {
  const carId = await createTestCar();
  const deleted = await deleteFleetCar(carId);
  assert.equal(deleted.error, undefined);

  const fleet = await listFleetWithBookings();
  assert.equal(
    fleet.some((car) => car.id === carId),
    false,
  );
});

test("a pending rental leaves the car free until it is approved", async () => {
  const carId = await createTestCar();
  const sessionId = await createTestSession({ date: `${TEST_DATE_PREFIX}03`, capacity: 3 });
  const first = await createSiteBooking(rentalInput(sessionId, carId));
  const second = await createSiteBooking(rentalInput(sessionId, carId));
  assert.ok("bookingId" in first && "bookingId" in second);
  const isFree = async () => (await listFreeCarsForSession(sessionId)).some((car) => car.id === carId);
  assert.equal(await isFree(), true);

  assert.equal((await approveBooking(first.bookingId)).error, undefined);
  assert.equal(await isFree(), false);
  assert.equal((await approveBooking(second.bookingId)).error, "Выбранная машина занята");
});

test("a pending rental can be approved after the car is hidden", async () => {
  const carId = await createTestCar();
  const sessionId = await createTestSession({ date: `${TEST_DATE_PREFIX}04`, capacity: 3 });
  const booked = await createSiteBooking(rentalInput(sessionId, carId));
  assert.ok("bookingId" in booked);
  assert.equal((await setFleetCarRentable(carId, false)).error, undefined);

  assert.equal((await approveBooking(booked.bookingId)).error, undefined);
});
