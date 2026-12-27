import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { POST } from "../../app/api/telegram/staff/route.ts";
import { ensureDb } from "@/lib/db";
import { createAdminBooking, createSiteBooking } from "@/lib/booking/bookings";
import { createSession } from "@/lib/booking/sessions";

const TEST_DATE_PREFIX = "2099-11-";
const TEST_PHONE_PREFIX = "task10-hook-";
const SECRET = "test-staff-webhook-secret";
const CHAT_ID = "-1001234567890";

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

function ownCarInput(sessionId: number) {
  return {
    sessionId,
    fullName: "Иван Иванов",
    phone: uniquePhone(),
    email: `${randomUUID()}@task10hook.test`,
    telegramNick: "slide_user",
    carMode: "own" as const,
    ownMake: "ВАЗ",
    ownModel: "2107",
    ownPlate: "А111АА777",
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
    [`${TEST_DATE_PREFIX}%`, `${TEST_PHONE_PREFIX}%`, "%@task10hook.test"],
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
    [`${TEST_DATE_PREFIX}%`, `${TEST_PHONE_PREFIX}%`, "%@task10hook.test"],
  );
  await db.query(
    `DELETE FROM bookings
     WHERE session_id IN (SELECT id FROM sessions WHERE date::text LIKE $1)
        OR student_id IN (
          SELECT id FROM students
          WHERE phone LIKE $2 OR email LIKE $3
        )`,
    [`${TEST_DATE_PREFIX}%`, `${TEST_PHONE_PREFIX}%`, "%@task10hook.test"],
  );
  await db.query("DELETE FROM sessions WHERE date::text LIKE $1", [`${TEST_DATE_PREFIX}%`]);
  await db.query(
    "DELETE FROM students WHERE phone LIKE $1 OR email LIKE $2",
    [`${TEST_PHONE_PREFIX}%`, "%@task10hook.test"],
  );
}

async function createTestSession(date: string) {
  const created = await createSession({
    venue: "dzerzhinsky",
    date,
    startTime: "21:00",
    endTime: "23:00",
    capacity: 3,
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

const telegramCalls: { method: string; body: Record<string, unknown> }[] = [];

function callbackRequest(options: {
  secret?: string | null;
  chatId?: string | number;
  data: string;
  text?: string;
}) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (options.secret) {
    headers.set("X-Telegram-Bot-Api-Secret-Token", options.secret);
  }
  return new Request("http://localhost/api/telegram/staff", {
    method: "POST",
    headers,
    body: JSON.stringify({
      callback_query: {
        id: "cb-1",
        data: options.data,
        message: {
          message_id: 42,
          text: options.text ?? "Новая заявка #1\nИмя: Иван Иванов",
          chat: { id: options.chatId ?? CHAT_ID },
        },
      },
    }),
  });
}

function lastTelegramCall(method: string) {
  return [...telegramCalls].reverse().find((call) => call.method === method);
}

async function bookingStatus(bookingId: number) {
  const db = await ensureDb();
  const result = await db.query<{ status: string }>("SELECT status FROM bookings WHERE id = $1", [
    bookingId,
  ]);
  return result.rows[0]?.status;
}

async function approvedLogCount(bookingId: number) {
  const db = await ensureDb();
  const result = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM notification_log
     WHERE booking_id = $1 AND event = 'approved'`,
    [bookingId],
  );
  return Number(result.rows[0]?.count ?? 0);
}

const previousEnv: Record<string, string | undefined> = {};
const originalFetch = globalThis.fetch;

before(async () => {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set");
  }
  for (const key of [
    "TELEGRAM_STAFF_WEBHOOK_SECRET",
    "TELEGRAM_STAFF_CHAT_ID",
    "TELEGRAM_STAFF_BOT_TOKEN",
  ]) {
    previousEnv[key] = process.env[key];
  }
  process.env.TELEGRAM_STAFF_WEBHOOK_SECRET = SECRET;
  process.env.TELEGRAM_STAFF_CHAT_ID = CHAT_ID;
  process.env.TELEGRAM_STAFF_BOT_TOKEN = "test-staff-bot-token";
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("api.telegram.org")) {
      const method = url.split("/").pop() ?? "";
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      telegramCalls.push({ method, body });
      return new Response(JSON.stringify({ ok: true, result: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return originalFetch(input, init);
  }) as typeof fetch;
  await cleanupTestRows();
});

after(async () => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    await cleanupTestRows();
  } finally {
    const db = await ensureDb();
    await db.end();
  }
});

test("staff webhook rejects a missing or wrong secret", async () => {
  const missing = await POST(callbackRequest({ data: "approve:1" }));
  assert.equal(missing.status, 401);

  const wrong = await POST(callbackRequest({ secret: "nope", data: "approve:1" }));
  assert.equal(wrong.status, 401);
});

test("staff webhook rejects a callback from another chat", async () => {
  const response = await POST(
    callbackRequest({ secret: SECRET, chatId: "999", data: "approve:1" }),
  );
  assert.equal(response.status, 403);
});

test("staff webhook approves a pending booking", async () => {
  telegramCalls.length = 0;
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}01`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const response = await POST(
    callbackRequest({
      secret: SECRET,
      data: `approve:${created.bookingId}`,
      text: `Новая заявка #${created.bookingId}\nИмя: Иван Иванов`,
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(await bookingStatus(created.bookingId), "confirmed");
  assert.equal((await approvedLogCount(created.bookingId)) > 0, true);
  const edited = lastTelegramCall("editMessageText");
  assert.equal(edited?.body.message_id, 42);
  assert.match(String(edited?.body.text ?? ""), new RegExp(`Заявка #${created.bookingId} одобрена`));
  assert.match(String(edited?.body.text ?? ""), /Имя: Иван Иванов/);
  assert.equal(
    JSON.stringify(edited?.body.reply_markup ?? {}).includes("Одобрить"),
    false,
  );
});

test("staff webhook reject sets rejected", async () => {
  telegramCalls.length = 0;
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}02`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const response = await POST(
    callbackRequest({
      secret: SECRET,
      data: `reject:${created.bookingId}`,
      text: `Новая заявка #${created.bookingId}\nИмя: Иван Иванов`,
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(await bookingStatus(created.bookingId), "rejected");
  const edited = lastTelegramCall("editMessageText");
  assert.match(String(edited?.body.text ?? ""), new RegExp(`Заявка #${created.bookingId} отклонена`));
  assert.equal(
    JSON.stringify(edited?.body.reply_markup ?? {}).includes("Отклонить"),
    false,
  );
});

test("staff webhook does not notify again when approve is a no-op", async () => {
  telegramCalls.length = 0;
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}03`);
  const created = await createAdminBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;
  assert.equal(await bookingStatus(created.bookingId), "confirmed");

  const before = await approvedLogCount(created.bookingId);
  const response = await POST(
    callbackRequest({
      secret: SECRET,
      data: `approve:${created.bookingId}`,
      text: `Новая заявка #${created.bookingId}\nИмя: Иван Иванов`,
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(await bookingStatus(created.bookingId), "confirmed");
  assert.equal(await approvedLogCount(created.bookingId), before);
  const edited = lastTelegramCall("editMessageText");
  assert.match(String(edited?.body.text ?? ""), new RegExp(`Заявка #${created.bookingId} одобрена`));
});
