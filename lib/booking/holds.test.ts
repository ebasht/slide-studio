import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { ensureDb } from "@/lib/db";
import { createSiteBooking } from "./bookings.ts";
import { holdSeat, releaseSeatHold } from "./holds.ts";
import { createSession, listOpenPublicSessions, updateSession } from "./sessions.ts";

const TEST_DATE_PREFIX = "2099-05-";
const TEST_PHONE_PREFIX = "hold-test-";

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
    `DELETE FROM seat_holds
     WHERE session_id IN (SELECT id FROM sessions WHERE date::text LIKE $1)`,
    [`${TEST_DATE_PREFIX}%`],
  );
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

async function createTestSession(date: string, capacity: number) {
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

function ownCarInput(sessionId: number, holdToken?: string) {
  const suffix = randomUUID();
  return {
    sessionId,
    fullName: "Hold Test",
    phone: `${TEST_PHONE_PREFIX}${suffix}`,
    email: `${suffix}@hold.test`,
    telegramNick: "hold_user",
    carMode: "own" as const,
    ownMake: "Lada",
    ownModel: "2107",
    ownPlate: "A111AA777",
    consent: true,
    holdToken,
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

test("holdSeat reserves the last seat for five minutes", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}01`, 1);
  const token = randomUUID();
  const held = await holdSeat(sessionId, token);
  assert.equal("error" in held, false);
  if ("error" in held) return;

  const expiresInMs = new Date(held.expiresAt).getTime() - Date.now();
  assert.ok(expiresInMs > 4 * 60 * 1000);
  assert.ok(expiresInMs <= 5 * 60 * 1000 + 2000);

  const blocked = await holdSeat(sessionId, randomUUID());
  assert.equal("error" in blocked, true);
  if ("error" in blocked) {
    assert.equal(blocked.error, "На это занятие мест нет");
  }

  const sessions = await listOpenPublicSessions();
  const session = sessions.find((item) => item.id === sessionId);
  assert.equal(session?.isFull, true);

  const ownView = await listOpenPublicSessions(undefined, token);
  assert.equal(ownView.find((item) => item.id === sessionId)?.isFull, false);
});

test("createSiteBooking cannot take a seat held by someone else", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}02`, 1);
  const held = await holdSeat(sessionId, randomUUID());
  assert.equal("error" in held, false);

  const booking = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("error" in booking, true);
  if ("error" in booking) {
    assert.equal(booking.error, "На это занятие мест нет");
  }
});

test("createSiteBooking consumes the holder's own seat hold", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}03`, 1);
  const token = randomUUID();
  const held = await holdSeat(sessionId, token);
  assert.equal("error" in held, false);

  const booking = await createSiteBooking(ownCarInput(sessionId, token));
  assert.equal("bookingId" in booking, true);

  const db = await ensureDb();
  const holds = await db.query("SELECT id FROM seat_holds WHERE token = $1", [token]);
  assert.equal(holds.rowCount, 0);
});

test("releaseSeatHold and expiry free the seat", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}04`, 1);
  const token = randomUUID();
  const held = await holdSeat(sessionId, token);
  assert.equal("error" in held, false);
  if ("error" in held) return;

  await releaseSeatHold(held.holdId);
  const afterRelease = await holdSeat(sessionId, randomUUID());
  assert.equal("error" in afterRelease, false);

  const db = await ensureDb();
  await db.query("UPDATE seat_holds SET expires_at = NOW() - INTERVAL '1 second' WHERE session_id = $1", [
    sessionId,
  ]);
  const afterExpiry = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in afterExpiry, true);
});

test("capacity cannot drop below bookings and active holds", async () => {
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}05`, 2);
  const held = await holdSeat(sessionId, randomUUID());
  assert.equal("error" in held, false);
  const booked = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in booked, true);

  const tooLow = await updateSession({
    id: sessionId,
    venue: "dzerzhinsky",
    date: `${TEST_DATE_PREFIX}05`,
    startTime: "21:00",
    endTime: "23:00",
    capacity: 1,
  });
  assert.equal(tooLow.error, "Лимит мест не может быть меньше числа занятых мест");
});
