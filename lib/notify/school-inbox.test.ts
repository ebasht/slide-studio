import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ensureDb } from "@/lib/db";
import {
  deliverStaffInboxReply,
  relaySchoolInboxMessage,
  type IncomingSchoolMessage,
  type SchoolInboxRelay,
  type StaffInboxReply,
} from "./school-inbox.ts";
import { loadSchoolInboxLink } from "./school-inbox-store.ts";

const CHAT_ID = "-100555";
const previousEnv: Record<string, string | undefined> = {};

function incoming(overrides: Partial<IncomingSchoolMessage> = {}): IncomingSchoolMessage {
  return {
    id: 101,
    isPrivate: true,
    out: false,
    text: "Когда занятие?",
    sender: {
      id: "9001",
      accessHash: "hash-9001",
      firstName: "Анна",
      username: "anna",
    },
    ...overrides,
  };
}

let nextStaffMessageId = 1000;

function fakeRelay() {
  const texts: string[] = [];
  const textReplyButtons: boolean[] = [];
  const files: { kind: string; filename: string; replyButton: boolean }[] = [];
  const messageIds: number[] = [];
  const relay: SchoolInboxRelay = {
    async sendText(_chatId, text, options) {
      texts.push(text);
      textReplyButtons.push(Boolean(options?.replyButton));
      nextStaffMessageId += 1;
      messageIds.push(nextStaffMessageId);
      return { messageId: nextStaffMessageId };
    },
    async sendAttachment(_chatId, attachment, _caption, options) {
      files.push({
        kind: attachment.kind,
        filename: attachment.filename,
        replyButton: Boolean(options?.replyButton),
      });
      nextStaffMessageId += 1;
      messageIds.push(nextStaffMessageId);
      return { messageId: nextStaffMessageId };
    },
  };
  return { relay, texts, textReplyButtons, files, messageIds };
}

before(async () => {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  for (const key of ["TELEGRAM_SCHOOL_INBOX", "TELEGRAM_STAFF_CHAT_ID"]) {
    previousEnv[key] = process.env[key];
  }
  process.env.TELEGRAM_SCHOOL_INBOX = "true";
  process.env.TELEGRAM_STAFF_CHAT_ID = CHAT_ID;
  process.env.TELEGRAM_SCHOOL_API_ID = "12345";
  process.env.TELEGRAM_SCHOOL_API_HASH = "hash";
  process.env.TELEGRAM_SCHOOL_SESSION = "session";
  process.env.TELEGRAM_STAFF_BOT_TOKEN = "token";
  process.env.TELEGRAM_STAFF_WEBHOOK_SECRET = "secret";
  const db = await ensureDb();
  await db.query("DELETE FROM school_inbox_messages WHERE client_id LIKE '9%'");
});

after(async () => {
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  const db = await ensureDb();
  await db.query("DELETE FROM school_inbox_messages WHERE client_id LIKE '9%'");
  await db.end();
});

test("incoming text is published to the staff chat and stored for Reply", async () => {
  const fake = fakeRelay();
  await relaySchoolInboxMessage(incoming({ id: 201 }), fake.relay);
  assert.deepEqual(fake.texts, [
    ["Сообщение клиента", "Имя: Анна", "Ник: @anna", "", "Когда занятие?"].join("\n"),
  ]);
  assert.deepEqual(fake.textReplyButtons, [true]);
  assert.equal(fake.files.length, 0);
  const link = await loadSchoolInboxLink(fake.messageIds[0]!);
  assert.equal(link?.clientId, "9001");
  assert.equal(link?.schoolMessageId, 201);
});

test("incoming attachment is published after the author line", async () => {
  const fake = fakeRelay();
  await relaySchoolInboxMessage(
    incoming({
      id: 202,
      text: "",
      attachment: {
        kind: "photo",
        bytes: Buffer.from("img"),
        filename: "photo.jpg",
        mimeType: "image/jpeg",
      },
    }),
    fake.relay,
  );
  assert.deepEqual(fake.texts, [["Сообщение клиента", "Имя: Анна", "Ник: @anna"].join("\n")]);
  assert.deepEqual(fake.textReplyButtons, [true]);
  assert.deepEqual(fake.files, [{ kind: "photo", filename: "photo.jpg", replyButton: true }]);
  assert.equal((await loadSchoolInboxLink(fake.messageIds[0]!))?.clientId, "9001");
  assert.equal((await loadSchoolInboxLink(fake.messageIds[1]!))?.clientId, "9001");
});

test("already published school message is not sent again", async () => {
  const fake = fakeRelay();
  await relaySchoolInboxMessage(incoming({ id: 203 }), fake.relay);
  await relaySchoolInboxMessage(incoming({ id: 203 }), fake.relay);
  assert.equal(fake.texts.length, 1);
});

test("outgoing and group messages are ignored", async () => {
  const fake = fakeRelay();
  await relaySchoolInboxMessage(incoming({ id: 204, out: true }), fake.relay);
  await relaySchoolInboxMessage(incoming({ id: 205, isPrivate: false }), fake.relay);
  assert.equal(fake.texts.length, 0);
});

test("disabled inbox does not publish incoming messages", async () => {
  process.env.TELEGRAM_SCHOOL_INBOX = "false";
  const fake = fakeRelay();
  await relaySchoolInboxMessage(incoming({ id: 206 }), fake.relay);
  process.env.TELEGRAM_SCHOOL_INBOX = "true";
  assert.equal(fake.texts.length, 0);
});

test("staff Reply sends text to the mapped client", async () => {
  const fake = fakeRelay();
  await relaySchoolInboxMessage(incoming({ id: 207 }), fake.relay);
  const sent: { clientId: string; text: string }[] = [];
  const reply: StaffInboxReply = {
    chatId: CHAT_ID,
    messageId: 80,
    replyToMessageId: fake.messageIds[0],
    text: "Завтра в 10",
  };
  const handled = await deliverStaffInboxReply(reply, {
    async sendText(client, text) {
      sent.push({ clientId: client.id, text });
    },
    async sendAttachment() {},
    async downloadStaffFile() {
      throw new Error("no file");
    },
    async notifyStaff() {},
  });
  assert.equal(handled, true);
  assert.deepEqual(sent, [{ clientId: "9001", text: "Завтра в 10" }]);
});

test("staff Reply sends an attachment to the mapped client", async () => {
  const fake = fakeRelay();
  await relaySchoolInboxMessage(incoming({ id: 209 }), fake.relay);
  const sent: { kind: string; caption?: string }[] = [];
  const handled = await deliverStaffInboxReply(
    {
      chatId: CHAT_ID,
      messageId: 83,
      replyToMessageId: fake.messageIds[0],
      caption: "Схема проезда",
      attachment: { kind: "photo", fileId: "file-1", filename: "map.jpg" },
    },
    {
      async sendText() {},
      async sendAttachment(_client, attachment, caption) {
        sent.push({ kind: attachment.kind, caption });
      },
      async downloadStaffFile() {
        return { bytes: Buffer.from("img"), filename: "map.jpg", mimeType: "image/jpeg" };
      },
      async notifyStaff() {},
    },
  );
  assert.equal(handled, true);
  assert.deepEqual(sent, [{ kind: "photo", caption: "Схема проезда" }]);
});

test("failed staff Reply tells the staff chat", async () => {
  const fake = fakeRelay();
  await relaySchoolInboxMessage(incoming({ id: 210 }), fake.relay);
  const notices: { text: string; replyTo: number }[] = [];
  const handled = await deliverStaffInboxReply(
    {
      chatId: CHAT_ID,
      messageId: 84,
      replyToMessageId: fake.messageIds[0],
      text: "ответ",
    },
    {
      async sendText() {
        throw new Error("send failed");
      },
      async sendAttachment() {},
      async downloadStaffFile() {
        throw new Error("no file");
      },
      async notifyStaff(text, replyTo) {
        notices.push({ text, replyTo });
      },
    },
  );
  assert.equal(handled, true);
  assert.deepEqual(notices, [{ text: "Не удалось отправить ответ клиенту", replyTo: 84 }]);
});

test("staff message without Reply is not sent to the client", async () => {
  const sent: string[] = [];
  const handled = await deliverStaffInboxReply(
    { chatId: CHAT_ID, messageId: 81, text: "просто текст" },
    {
      async sendText(_client, text) {
        sent.push(text);
      },
      async sendAttachment() {},
      async downloadStaffFile() {
        throw new Error("no file");
      },
      async notifyStaff() {},
    },
  );
  assert.equal(handled, false);
  assert.deepEqual(sent, []);
});

test("disabled inbox does not send a staff Reply to the client", async () => {
  const fake = fakeRelay();
  await relaySchoolInboxMessage(incoming({ id: 208 }), fake.relay);
  process.env.TELEGRAM_SCHOOL_INBOX = "false";
  const sent: string[] = [];
  const handled = await deliverStaffInboxReply(
    { chatId: CHAT_ID, messageId: 82, replyToMessageId: fake.messageIds[0], text: "ответ" },
    {
      async sendText(_client, text) {
        sent.push(text);
      },
      async sendAttachment() {},
      async downloadStaffFile() {
        throw new Error("no file");
      },
      async notifyStaff() {},
    },
  );
  process.env.TELEGRAM_SCHOOL_INBOX = "true";
  assert.equal(handled, false);
  assert.deepEqual(sent, []);
});
