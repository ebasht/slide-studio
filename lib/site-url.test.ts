import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { absoluteUrl, getSiteUrl } from "./site-url.ts";

const original = process.env.SITE_URL;

afterEach(() => {
  if (original === undefined) delete process.env.SITE_URL;
  else process.env.SITE_URL = original;
});

test("defaults to https://slide-studio.ru", () => {
  delete process.env.SITE_URL;
  assert.equal(getSiteUrl(), "https://slide-studio.ru");
});

test("strips a trailing slash from SITE_URL", () => {
  process.env.SITE_URL = "https://www.example.com/";
  assert.equal(getSiteUrl(), "https://www.example.com");
});

test("builds absolute URLs from paths", () => {
  delete process.env.SITE_URL;
  assert.equal(absoluteUrl("/"), "https://slide-studio.ru/");
  assert.equal(absoluteUrl("/programs"), "https://slide-studio.ru/programs");
});
