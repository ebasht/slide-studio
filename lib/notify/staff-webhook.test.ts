import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { POST } from "../../app/api/telegram/staff/route.ts";
import { ensureDb } from "@/lib/db";
import { createAdminBooking, createSiteBooking } from "@/lib/booking/bookings";
import { createSession } from "@/lib/booking/sessions";
import { setStaffInboxDelivery } from "@/lib/notify/school-inbox";
import { loadSchoolInboxLink, saveSchoolInboxLink } from "@/lib/notify/school-inbox-store";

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
    `DELETE FROM staff_reject_prompts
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
  messageId?: number;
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
        from: { id: 555 },
        message: {
          message_id: options.messageId ?? 42,
          text: options.text ?? "Новая заявка #1\nИмя: Иван Иванов",
          chat: { id: options.chatId ?? CHAT_ID },
        },
      },
    }),
  });
}

function messageRequest(options: {
  secret?: string | null;
  chatId?: string | number;
  text?: string;
  userId?: number;
  replyToMessageId?: number;
  photoFileId?: string;
  caption?: string;
}) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (options.secret) {
    headers.set("X-Telegram-Bot-Api-Secret-Token", options.secret);
  }
  return new Request("http://localhost/api/telegram/staff", {
    method: "POST",
    headers,
    body: JSON.stringify({
      message: {
        message_id: 78,
        text: options.text,
        caption: options.caption,
        chat: { id: options.chatId ?? CHAT_ID },
        from: { id: options.userId ?? 555 },
        ...(options.replyToMessageId
          ? { reply_to_message: { message_id: options.replyToMessageId } }
          : {}),
        ...(options.photoFileId
          ? { photo: [{ file_id: options.photoFileId, width: 100, height: 100 }] }
          : {}),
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

async function bookingRejectReason(bookingId: number) {
  const db = await ensureDb();
  const result = await db.query<{ reject_reason: string | null }>(
    "SELECT reject_reason FROM bookings WHERE id = $1",
    [bookingId],
  );
  return result.rows[0]?.reject_reason ?? null;
}

async function bookingCancelReason(bookingId: number) {
  const db = await ensureDb();
  const result = await db.query<{ cancel_reason: string | null }>(
    "SELECT cancel_reason FROM bookings WHERE id = $1",
    [bookingId],
  );
  return result.rows[0]?.cancel_reason ?? null;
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
    "TELEGRAM_SCHOOL_INBOX",
    "TELEGRAM_SCHOOL_API_ID",
    "TELEGRAM_SCHOOL_API_HASH",
    "TELEGRAM_SCHOOL_SESSION",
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
      return new Response(JSON.stringify({ ok: true, result: { message_id: 77 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return originalFetch(input, init);
  }) as typeof fetch;
  await cleanupTestRows();
  const db = await ensureDb();
  await db.query("DELETE FROM school_inbox_messages WHERE client_id = '9001'");
});

after(async () => {
  setStaffInboxDelivery(undefined);
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    await cleanupTestRows();
    const db = await ensureDb();
    await db.query("DELETE FROM school_inbox_messages WHERE client_id = '9001'");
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
  assert.equal(
    JSON.stringify(edited?.body.reply_markup ?? {}).includes("Отменить"),
    true,
  );
});

test("staff webhook tells staff when there is no seat left to approve", async () => {
  telegramCalls.length = 0;
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}09`, 1);
  const waiting = await createSiteBooking(ownCarInput(sessionId));
  const seated = await createAdminBooking(ownCarInput(sessionId));
  assert.ok("bookingId" in waiting && "bookingId" in seated);

  const response = await POST(callbackRequest({ secret: SECRET, data: `approve:${waiting.bookingId}` }));
  assert.equal(response.status, 200);
  assert.equal(await bookingStatus(waiting.bookingId), "pending");
  assert.equal(await approvedLogCount(waiting.bookingId), 0);
  assert.equal(lastTelegramCall("answerCallbackQuery")?.body.text, "На это занятие мест нет");
  assert.equal(lastTelegramCall("editMessageText"), undefined);
});

test("staff webhook reject asks for a reason and keeps the booking pending", async () => {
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
  assert.equal(await bookingStatus(created.bookingId), "pending");
  const asked = lastTelegramCall("sendMessage");
  assert.match(String(asked?.body.text ?? ""), new RegExp(`Ответьте на это сообщение и напишите причину отказа заявки #${created.bookingId}`));
  assert.deepEqual(asked?.body.reply_markup, { force_reply: true });
  assert.equal(lastTelegramCall("editMessageText"), undefined);
});

test("staff webhook reject reason message rejects the booking", async () => {
  telegramCalls.length = 0;
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}04`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const asked = await POST(
    callbackRequest({
      secret: SECRET,
      data: `reject:${created.bookingId}`,
      text: `Новая заявка #${created.bookingId}\nИмя: Иван Иванов`,
    }),
  );
  assert.equal(asked.status, 200);

  telegramCalls.length = 0;
  const response = await POST(
    messageRequest({
      secret: SECRET,
      text: "Нет свободной машины",
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(await bookingStatus(created.bookingId), "rejected");
  assert.equal(await bookingRejectReason(created.bookingId), "Нет свободной машины");
  const edited = lastTelegramCall("editMessageText");
  assert.equal(edited?.body.message_id, 42);
  assert.match(String(edited?.body.text ?? ""), new RegExp(`Заявка #${created.bookingId} отклонена`));
  assert.equal(
    JSON.stringify(edited?.body.reply_markup ?? {}).includes("Отклонить"),
    false,
  );
});

test("staff webhook empty reject reason keeps the booking pending", async () => {
  telegramCalls.length = 0;
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}05`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  await POST(
    callbackRequest({
      secret: SECRET,
      data: `reject:${created.bookingId}`,
      text: `Новая заявка #${created.bookingId}\nИмя: Иван Иванов`,
    }),
  );

  const response = await POST(
    messageRequest({
      secret: SECRET,
      text: "   ",
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(await bookingStatus(created.bookingId), "pending");
  assert.equal(await bookingRejectReason(created.bookingId), null);
});

test("staff webhook cancel asks for a reason and keeps the booking confirmed", async () => {
  telegramCalls.length = 0;
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}06`);
  const created = await createAdminBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const response = await POST(
    callbackRequest({
      secret: SECRET,
      data: `cancel:${created.bookingId}`,
      text: `Заявка #${created.bookingId} одобрена\nИмя: Иван Иванов`,
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(await bookingStatus(created.bookingId), "confirmed");
  const asked = lastTelegramCall("sendMessage");
  assert.match(String(asked?.body.text ?? ""), new RegExp(`Ответьте на это сообщение и напишите причину отмены заявки #${created.bookingId}`));
  assert.deepEqual(asked?.body.reply_markup, { force_reply: true });
  assert.equal(lastTelegramCall("editMessageText"), undefined);
});

test("staff webhook cancel reason message cancels the booking", async () => {
  telegramCalls.length = 0;
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}07`);
  const created = await createAdminBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  const asked = await POST(
    callbackRequest({
      secret: SECRET,
      data: `cancel:${created.bookingId}`,
      text: `Заявка #${created.bookingId} одобрена\nИмя: Иван Иванов`,
    }),
  );
  assert.equal(asked.status, 200);

  telegramCalls.length = 0;
  const response = await POST(
    messageRequest({
      secret: SECRET,
      text: "Ученик не сможет приехать",
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(await bookingStatus(created.bookingId), "cancelled");
  assert.equal(await bookingCancelReason(created.bookingId), "Ученик не сможет приехать");
  const edited = lastTelegramCall("editMessageText");
  assert.equal(edited?.body.message_id, 42);
  assert.match(String(edited?.body.text ?? ""), new RegExp(`Заявка #${created.bookingId} отменена`));
  assert.equal(
    JSON.stringify(edited?.body.reply_markup ?? {}).includes("Отменить"),
    false,
  );
});

test("staff webhook empty cancel reason keeps the booking confirmed", async () => {
  telegramCalls.length = 0;
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}08`);
  const created = await createAdminBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  await POST(
    callbackRequest({
      secret: SECRET,
      data: `cancel:${created.bookingId}`,
      text: `Заявка #${created.bookingId} одобрена\nИмя: Иван Иванов`,
    }),
  );

  const response = await POST(
    messageRequest({
      secret: SECRET,
      text: "   ",
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(await bookingStatus(created.bookingId), "confirmed");
  assert.equal(await bookingCancelReason(created.bookingId), null);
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

async function enableInboxForWebhook() {
  process.env.TELEGRAM_SCHOOL_INBOX = "true";
  process.env.TELEGRAM_SCHOOL_API_ID = "12345";
  process.env.TELEGRAM_SCHOOL_API_HASH = "hash";
  process.env.TELEGRAM_SCHOOL_SESSION = "session";
  await saveSchoolInboxLink({
    staffMessageId: 501,
    clientId: "9001",
    clientAccessHash: "hash-9001",
    schoolMessageId: 301,
  });
}

test("staff webhook Reply sends text to the mapped client", async () => {
  await enableInboxForWebhook();
  const sent: { clientId: string; text: string }[] = [];
  setStaffInboxDelivery({
    async sendText(client, text) {
      sent.push({ clientId: client.id, text });
    },
    async sendAttachment() {},
    async downloadStaffFile() {
      throw new Error("no file");
    },
    async notifyStaff() {},
  });

  const response = await POST(
    messageRequest({
      secret: SECRET,
      text: "Завтра в 10",
      replyToMessageId: 501,
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(sent, [{ clientId: "9001", text: "Завтра в 10" }]);
});

test("staff webhook Reply sends a photo to the mapped client", async () => {
  await enableInboxForWebhook();
  const sent: { kind: string; caption?: string }[] = [];
  setStaffInboxDelivery({
    async sendText() {},
    async sendAttachment(_client, attachment, caption) {
      sent.push({ kind: attachment.kind, caption });
    },
    async downloadStaffFile() {
      return { bytes: Buffer.from("img"), filename: "map.jpg", mimeType: "image/jpeg" };
    },
    async notifyStaff() {},
  });

  const response = await POST(
    messageRequest({
      secret: SECRET,
      caption: "Схема",
      replyToMessageId: 501,
      photoFileId: "photo-1",
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(sent, [{ kind: "photo", caption: "Схема" }]);
});

test("staff webhook ignores a message without Reply when inbox is on", async () => {
  await enableInboxForWebhook();
  const sent: string[] = [];
  setStaffInboxDelivery({
    async sendText(_client, text) {
      sent.push(text);
    },
    async sendAttachment() {},
    async downloadStaffFile() {
      throw new Error("no file");
    },
    async notifyStaff() {},
  });

  const response = await POST(messageRequest({ secret: SECRET, text: "просто текст" }));
  assert.equal(response.status, 200);
  assert.deepEqual(sent, []);
});

test("staff webhook still accepts a reject reason when inbox is on", async () => {
  process.env.TELEGRAM_SCHOOL_INBOX = "true";
  process.env.TELEGRAM_SCHOOL_API_ID = "12345";
  process.env.TELEGRAM_SCHOOL_API_HASH = "hash";
  process.env.TELEGRAM_SCHOOL_SESSION = "session";
  telegramCalls.length = 0;
  const sessionId = await createTestSession(`${TEST_DATE_PREFIX}10`);
  const created = await createSiteBooking(ownCarInput(sessionId));
  assert.equal("bookingId" in created, true);
  if (!("bookingId" in created)) return;

  await POST(
    callbackRequest({
      secret: SECRET,
      data: `reject:${created.bookingId}`,
      text: `Новая заявка #${created.bookingId}\nИмя: Иван Иванов`,
    }),
  );
  const response = await POST(
    messageRequest({
      secret: SECRET,
      text: "Нет мест",
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(await bookingStatus(created.bookingId), "rejected");
  assert.equal(await bookingRejectReason(created.bookingId), "Нет мест");
});

test("staff webhook Reply button opens a force reply for the mapped client", async () => {
  await enableInboxForWebhook();
  telegramCalls.length = 0;
  const response = await POST(
    callbackRequest({
      secret: SECRET,
      data: "inbox_reply",
      messageId: 501,
      text: "Сообщение клиента\nИмя: Анна",
    }),
  );
  assert.equal(response.status, 200);
  const asked = lastTelegramCall("sendMessage");
  assert.equal(asked?.body.text, "Напишите ответ клиенту");
  assert.equal(asked?.body.reply_to_message_id, 501);
  assert.deepEqual(asked?.body.reply_markup, { force_reply: true });
  assert.equal((await loadSchoolInboxLink(77))?.clientId, "9001");
});

test("staff webhook Reply after the Reply button sends text to the mapped client", async () => {
  await enableInboxForWebhook();
  telegramCalls.length = 0;
  await POST(
    callbackRequest({
      secret: SECRET,
      data: "inbox_reply",
      messageId: 501,
    }),
  );
  const sent: { clientId: string; text: string }[] = [];
  setStaffInboxDelivery({
    async sendText(client, text) {
      sent.push({ clientId: client.id, text });
    },
    async sendAttachment() {},
    async downloadStaffFile() {
      throw new Error("no file");
    },
    async notifyStaff() {},
  });
  const response = await POST(
    messageRequest({
      secret: SECRET,
      text: "Завтра в 10",
      replyToMessageId: 77,
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(sent, [{ clientId: "9001", text: "Завтра в 10" }]);
});

test("staff webhook Reply button on an unknown message does not open a client reply", async () => {
  await enableInboxForWebhook();
  telegramCalls.length = 0;
  const response = await POST(
    callbackRequest({
      secret: SECRET,
      data: "inbox_reply",
      messageId: 999001,
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(lastTelegramCall("sendMessage"), undefined);
  const answered = lastTelegramCall("answerCallbackQuery");
  assert.equal(answered?.body.text, "На это сообщение уже нельзя ответить");
});

test("staff webhook does not send Reply to the client when inbox is off", async () => {
  await enableInboxForWebhook();
  process.env.TELEGRAM_SCHOOL_INBOX = "false";
  const sent: string[] = [];
  setStaffInboxDelivery({
    async sendText(_client, text) {
      sent.push(text);
    },
    async sendAttachment() {},
    async downloadStaffFile() {
      throw new Error("no file");
    },
    async notifyStaff() {},
  });

  const response = await POST(
    messageRequest({
      secret: SECRET,
      text: "ответ",
      replyToMessageId: 501,
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(sent, []);
});
