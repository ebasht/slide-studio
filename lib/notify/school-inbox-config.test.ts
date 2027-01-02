import assert from "node:assert/strict";
import { test } from "node:test";
import { readSchoolInboxConfig, schoolInboxEnabled } from "./school-inbox-config.ts";

const READY = {
  TELEGRAM_SCHOOL_INBOX: "true",
  TELEGRAM_SCHOOL_API_ID: "12345",
  TELEGRAM_SCHOOL_API_HASH: "hash",
  TELEGRAM_SCHOOL_SESSION: "session",
  TELEGRAM_STAFF_BOT_TOKEN: "token",
  TELEGRAM_STAFF_CHAT_ID: "-1001",
  TELEGRAM_STAFF_WEBHOOK_SECRET: "secret",
};

test("inbox stays off unless TELEGRAM_SCHOOL_INBOX is true", () => {
  assert.equal(schoolInboxEnabled({}), false);
  assert.equal(schoolInboxEnabled({ TELEGRAM_SCHOOL_INBOX: "" }), false);
  assert.equal(schoolInboxEnabled({ TELEGRAM_SCHOOL_INBOX: "false" }), false);
  assert.equal(schoolInboxEnabled({ TELEGRAM_SCHOOL_INBOX: "TRUE" }), true);
  assert.equal(schoolInboxEnabled({ TELEGRAM_SCHOOL_INBOX: " true " }), true);
});

test("enabled inbox needs the school account and the staff bot", () => {
  assert.deepEqual(readSchoolInboxConfig({}), { enabled: false });
  assert.deepEqual(readSchoolInboxConfig({ TELEGRAM_SCHOOL_INBOX: "true" }), {
    enabled: false,
    error: "TELEGRAM_SCHOOL_API_ID is not set",
  });
  assert.deepEqual(readSchoolInboxConfig(READY), {
    enabled: true,
    apiId: 12345,
    apiHash: "hash",
    session: "session",
    chatId: "-1001",
  });
});
