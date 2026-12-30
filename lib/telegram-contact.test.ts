import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTelegramContact } from "./telegram-contact.ts";

test("accepts a nick or a t.me link", () => {
  for (const value of [
    "slide_studio",
    " @slide_studio ",
    "t.me/slide_studio",
    "https://t.me/slide_studio/",
    "https://telegram.me/slide_studio",
  ]) {
    assert.deepEqual(parseTelegramContact(value), {
      href: "https://t.me/slide_studio",
      label: "Telegram: @slide_studio",
      nick: "slide_studio",
    });
  }
});

test("accepts a phone or invite link without showing a nick", () => {
  assert.deepEqual(parseTelegramContact("https://t.me/+79990000000"), {
    href: "https://t.me/+79990000000",
    label: "Telegram",
    nick: null,
  });
});

test("returns null for empty or invalid values", () => {
  for (const value of [undefined, "", "  ", "@", "not a nick", "https://example.com/slide", "javascript:alert(1)"]) {
    assert.equal(parseTelegramContact(value), null);
  }
});
