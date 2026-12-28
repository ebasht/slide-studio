import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { submitBookingAction, holdSeatAction } from "../../app/booking/actions.ts";
import { ensureDb } from "@/lib/db";
import { createAdminBooking } from "./bookings.ts";
import { createSession } from "./sessions.ts";
import {
  BOOKING_FORM_STARTED_FIELD,
  BOOKING_HONEYPOT_FIELD,
  BOOKING_RATE_LIMIT_ERROR,
  beginPublicBookingSubmit,
  bookingClientIp,
  consumePublicHoldAttempt,
  finishPublicBookingSubmit,
} from "./rate-limit.ts";
import { setPublicBookingTestClient } from "./test-request.ts";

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

const TEST_IP_PREFIX = "rate-test-";
const TEST_DATE_PREFIX = "2099-09-";
const TEST_PHONE_PREFIX = "rate-test-";

function uniqueClient() {
  return {
    ip: `${TEST_IP_PREFIX}${randomUUID()}`,
    clientId: randomUUID(),
  };
}

async function cleanupRateRows() {
  const db = await ensureDb();
  await db.query("DELETE FROM booking_rate_events WHERE ip LIKE $1", [`${TEST_IP_PREFIX}%`]);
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
  await db.query(
    `DELETE FROM seat_holds
     WHERE session_id IN (SELECT id FROM sessions WHERE date::text LIKE $1)`,
    [`${TEST_DATE_PREFIX}%`],
  );
  await db.query("DELETE FROM sessions WHERE date::text LIKE $1", [`${TEST_DATE_PREFIX}%`]);
  await db.query("DELETE FROM students WHERE phone LIKE $1 OR email LIKE $2", [
    `${TEST_PHONE_PREFIX}%`,
    "%@rate-limit.test",
  ]);
}

async function createTestSession(date: string, capacity = 9) {
  const created = await createSession({
    venue: "dzerzhinsky",
    date,
    startTime: "21:00",
    endTime: "23:00",
    capacity,
  });
  assert.equal(created.error, undefined);
  const db = await ensureDb();
  const result = await db.query<{ id: number }>(
    `SELECT id FROM sessions
     WHERE venue = 'dzerzhinsky' AND date = $1
     ORDER BY id DESC
     LIMIT 1`,
    [date],
  );
  const id = result.rows[0]?.id;
  assert.ok(id);
  return id;
}

function bookingForm(sessionId: number, overrides: Record<string, string> = {}) {
  const formData = new FormData();
  const fields = {
    sessionId: String(sessionId),
    fullName: "Иван Иванов",
    phone: `${TEST_PHONE_PREFIX}${randomUUID()}`,
    email: `${randomUUID()}@rate-limit.test`,
    telegramNick: "slide_user",
    carMode: "own",
    ownMake: "ВАЗ",
    ownModel: "2107",
    ownPlate: "А111АА777",
    consent: "on",
    [BOOKING_HONEYPOT_FIELD]: "",
    [BOOKING_FORM_STARTED_FIELD]: String(Date.now() - 5000),
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

async function occupyingCount(sessionId: number) {
  const db = await ensureDb();
  const result = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM bookings
     WHERE session_id = $1 AND status IN ('pending', 'confirmed')`,
    [sessionId],
  );
  return Number(result.rows[0]?.count ?? 0);
}

before(async () => {
  await cleanupRateRows();
});

after(async () => {
  await cleanupRateRows();
});

test("bookingClientIp prefers X-Real-IP over X-Forwarded-For", () => {
  const headers = new Headers({
    "x-real-ip": "203.0.113.10",
    "x-forwarded-for": "198.51.100.20, 192.0.2.1",
  });
  assert.equal(bookingClientIp(headers), "203.0.113.10");
});

test("bookingClientIp uses the first X-Forwarded-For address", () => {
  const headers = new Headers({
    "x-forwarded-for": "198.51.100.20, 192.0.2.1",
  });
  assert.equal(bookingClientIp(headers), "198.51.100.20");
});

test("bookingClientIp falls back to unknown", () => {
  assert.equal(bookingClientIp(new Headers()), "unknown");
});

async function recordSuccessfulSubmit(client: { ip: string; clientId: string }) {
  const started = await beginPublicBookingSubmit(client);
  assert.equal(started.error, undefined);
  await finishPublicBookingSubmit(client);
}

test("fourth successful site booking from the same IP is rejected", async () => {
  const client = uniqueClient();
  await recordSuccessfulSubmit(client);
  await recordSuccessfulSubmit({ ip: client.ip, clientId: randomUUID() });
  await recordSuccessfulSubmit({ ip: client.ip, clientId: randomUUID() });

  const fourth = await beginPublicBookingSubmit({ ip: client.ip, clientId: randomUUID() });
  assert.equal(fourth.error, BOOKING_RATE_LIMIT_ERROR);
});

test("fourth successful site booking from the same cookie is rejected", async () => {
  const client = uniqueClient();
  await recordSuccessfulSubmit(client);
  await recordSuccessfulSubmit({ ip: `${TEST_IP_PREFIX}${randomUUID()}`, clientId: client.clientId });
  await recordSuccessfulSubmit({ ip: `${TEST_IP_PREFIX}${randomUUID()}`, clientId: client.clientId });

  const fourth = await beginPublicBookingSubmit({
    ip: `${TEST_IP_PREFIX}${randomUUID()}`,
    clientId: client.clientId,
  });
  assert.equal(fourth.error, BOOKING_RATE_LIMIT_ERROR);
});

test("sixth submit attempt from the same IP within 10 minutes is rejected", async () => {
  const client = uniqueClient();
  for (let i = 0; i < 5; i += 1) {
    const result = await beginPublicBookingSubmit({ ip: client.ip, clientId: randomUUID() });
    assert.equal(result.error, undefined);
  }
  const sixth = await beginPublicBookingSubmit({ ip: client.ip, clientId: randomUUID() });
  assert.equal(sixth.error, BOOKING_RATE_LIMIT_ERROR);
});

test("21st hold attempt from the same IP within 10 minutes is rejected", async () => {
  const client = uniqueClient();
  for (let i = 0; i < 20; i += 1) {
    const result = await consumePublicHoldAttempt({ ip: client.ip, clientId: randomUUID() });
    assert.equal(result.error, undefined);
  }
  const extra = await consumePublicHoldAttempt({ ip: client.ip, clientId: randomUUID() });
  assert.equal(extra.error, BOOKING_RATE_LIMIT_ERROR);
});

test("different IPs and cookies are counted separately", async () => {
  const first = uniqueClient();
  const second = uniqueClient();
  await recordSuccessfulSubmit(first);
  await recordSuccessfulSubmit(first);
  await recordSuccessfulSubmit(first);

  const other = await beginPublicBookingSubmit(second);
  assert.equal(other.error, undefined);
});

test("submitBookingAction rejects a filled honeypot and does not occupy a seat", async () => {
  const client = uniqueClient();
  setPublicBookingTestClient(client);
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}01`);
  const result = await submitBookingAction(
    bookingForm(sessionId, { [BOOKING_HONEYPOT_FIELD]: "https://spam.test" }),
  );
  assert.equal(result.error, BOOKING_RATE_LIMIT_ERROR);
  assert.equal(result.bookingId, undefined);
  assert.equal(await occupyingCount(sessionId), 0);
});

test("submitBookingAction rejects a form submitted faster than 3 seconds", async () => {
  const client = uniqueClient();
  setPublicBookingTestClient(client);
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}02`);
  const result = await submitBookingAction(
    bookingForm(sessionId, { [BOOKING_FORM_STARTED_FIELD]: String(Date.now()) }),
  );
  assert.equal(result.error, BOOKING_RATE_LIMIT_ERROR);
  assert.equal(await occupyingCount(sessionId), 0);
});

test("submitBookingAction rejects a fourth successful booking from the same client", async () => {
  const client = uniqueClient();
  setPublicBookingTestClient(client);
  for (const day of ["03", "04", "05"]) {
    const sessionId = await createTestSession(`${TEST_DATE_PREFIX}${day}`);
    const result = await submitBookingAction(bookingForm(sessionId));
    assert.equal(result.error, undefined);
    assert.equal(typeof result.bookingId, "number");
  }
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}06`);
  const fourth = await submitBookingAction(bookingForm(sessionId));
  assert.equal(fourth.error, BOOKING_RATE_LIMIT_ERROR);
  assert.equal(await occupyingCount(sessionId), 0);
});

test("holdSeatAction rejects the 21st hold from the same client", async () => {
  const client = uniqueClient();
  setPublicBookingTestClient(client);
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}07`, 30);
  for (let i = 0; i < 20; i += 1) {
    const result = await holdSeatAction(sessionId, randomUUID());
    assert.equal("error" in result, false);
  }
  const extra = await holdSeatAction(sessionId, randomUUID());
  assert.equal("error" in extra && extra.error, BOOKING_RATE_LIMIT_ERROR);
});

test("createAdminBooking still works after the public client hits the daily limit", async () => {
  const client = uniqueClient();
  setPublicBookingTestClient(client);
  for (let i = 0; i < 3; i += 1) {
    await recordSuccessfulSubmit(client);
  }
  const blocked = await beginPublicBookingSubmit(client);
  assert.equal(blocked.error, BOOKING_RATE_LIMIT_ERROR);

  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}11`);
  const admin = await createAdminBooking({
    sessionId,
    fullName: "Админ Ученик",
    phone: `${TEST_PHONE_PREFIX}${randomUUID()}`,
    email: `${randomUUID()}@rate-limit.test`,
    telegramNick: "slide_user",
    carMode: "own",
    ownMake: "ВАЗ",
    ownModel: "2107",
    ownPlate: "А111АА777",
  });
  assert.equal("error" in admin, false);
  assert.equal(await occupyingCount(sessionId), 1);
});
