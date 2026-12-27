import assert from "node:assert/strict";
import test from "node:test";
import {
  formatRuPhoneInput,
  formatTelegramNickInput,
  normalizeTelegramNick,
} from "./contact-format.ts";

test("formatRuPhoneInput adds +7 when the number starts with 9", () => {
  assert.equal(formatRuPhoneInput("9"), "+7 (9");
  assert.equal(formatRuPhoneInput("9122223344"), "+7 (912) 222-33-44");
});

test("formatRuPhoneInput keeps a Russian mask for 8 and +7 prefixes", () => {
  assert.equal(formatRuPhoneInput("89122223344"), "+7 (912) 222-33-44");
  assert.equal(formatRuPhoneInput("+7 912 222-33-44"), "+7 (912) 222-33-44");
  assert.equal(formatRuPhoneInput(""), "");
});

test("formatTelegramNickInput prefixes @ when it is missing", () => {
  assert.equal(formatTelegramNickInput("vlad"), "@vlad");
  assert.equal(formatTelegramNickInput("@vlad"), "@vlad");
  assert.equal(formatTelegramNickInput(""), "");
});

test("normalizeTelegramNick stores the nick without @", () => {
  assert.equal(normalizeTelegramNick("@vlad"), "vlad");
  assert.equal(normalizeTelegramNick("vlad"), "vlad");
  assert.equal(normalizeTelegramNick("  "), null);
});
