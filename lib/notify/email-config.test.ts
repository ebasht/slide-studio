import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  emailEnabled,
  formatFromAddress,
  isValidEmail,
  readEmailConfig,
} from "./email-config.ts";

const KEYS = [
  "EMAIL_ENABLED",
  "EMAIL_PROVIDER",
  "POSTBOX_ENDPOINT",
  "POSTBOX_REGION",
  "POSTBOX_ACCESS_KEY_ID",
  "POSTBOX_SECRET_ACCESS_KEY",
  "EMAIL_FROM",
  "EMAIL_FROM_NAME",
  "EMAIL_REPLY_TO",
  "EMAIL_ADMIN",
] as const;

const previous = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of KEYS) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});

function setValidEnv() {
  process.env.EMAIL_ENABLED = "true";
  process.env.EMAIL_PROVIDER = "postbox";
  process.env.POSTBOX_ENDPOINT = "https://postbox.cloud.yandex.net";
  process.env.POSTBOX_REGION = "ru-central1";
  process.env.POSTBOX_ACCESS_KEY_ID = "key-id";
  process.env.POSTBOX_SECRET_ACCESS_KEY = "secret";
  process.env.EMAIL_FROM = "notifications@slide-studio.ru";
  process.env.EMAIL_FROM_NAME = "Slide Studio";
  process.env.EMAIL_REPLY_TO = "bashtan.e.a@gmail.com";
  process.env.EMAIL_ADMIN = "bashtan.e.a@gmail.com";
}

test("email is disabled unless EMAIL_ENABLED is true", () => {
  delete process.env.EMAIL_ENABLED;
  assert.equal(emailEnabled(), false);
  process.env.EMAIL_ENABLED = "false";
  assert.equal(emailEnabled(), false);
  process.env.EMAIL_ENABLED = "true";
  assert.equal(emailEnabled(), true);
});

test("isValidEmail accepts a normal address and rejects junk", () => {
  assert.equal(isValidEmail("ivan@example.com"), true);
  assert.equal(isValidEmail("  ivan@example.com  "), true);
  assert.equal(isValidEmail("not-an-email"), false);
  assert.equal(isValidEmail(""), false);
});

test("formatFromAddress includes the display name", () => {
  assert.equal(
    formatFromAddress("Slide Studio", "notifications@slide-studio.ru"),
    "Slide Studio <notifications@slide-studio.ru>",
  );
  assert.equal(formatFromAddress("", "notifications@slide-studio.ru"), "notifications@slide-studio.ru");
});

test("readEmailConfig returns Postbox settings when mail is enabled", () => {
  setValidEnv();
  const config = readEmailConfig();
  assert.equal(config.enabled, true);
  if (!config.enabled) return;
  assert.equal(config.provider, "postbox");
  assert.equal(config.endpoint, "https://postbox.cloud.yandex.net");
  assert.equal(config.region, "ru-central1");
  assert.equal(config.fromAddress, "Slide Studio <notifications@slide-studio.ru>");
  assert.equal(config.replyTo, "bashtan.e.a@gmail.com");
  assert.equal(config.admin, "bashtan.e.a@gmail.com");
});

test("readEmailConfig reports missing Postbox credentials", () => {
  setValidEnv();
  delete process.env.POSTBOX_SECRET_ACCESS_KEY;
  const config = readEmailConfig();
  assert.equal(config.enabled, true);
  if (!config.enabled) return;
  assert.equal(config.ready, false);
  assert.match(config.error ?? "", /Postbox|credentials|configured/i);
});
