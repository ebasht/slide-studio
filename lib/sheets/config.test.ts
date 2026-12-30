import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { parseSpreadsheetId, readSheetsConfig } from "./config.ts";

const ID = "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms";
const URL_OK = `https://docs.google.com/spreadsheets/d/${ID}/edit?usp=sharing`;
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KEY = JSON.stringify(
  {
    type: "service_account",
    client_email: "bot@test.iam.gserviceaccount.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
  },
  null,
  2,
);

test("reads the spreadsheet id from a link", () => {
  for (const url of [
    URL_OK,
    `https://docs.google.com/spreadsheets/d/${ID}`,
    `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`,
    `https://docs.google.com/spreadsheets/u/1/d/${ID}/edit`,
    `https://docs.google.com/a/example.com/spreadsheets/d/${ID}/edit`,
  ]) {
    assert.equal(parseSpreadsheetId(url), ID, url);
  }
  for (const url of [
    "off",
    `http://docs.google.com/spreadsheets/d/${ID}/edit`,
    `https://docs.google.com.evil.test/spreadsheets/d/${ID}/edit`,
    `https://docs.google.com/document/d/${ID}/edit`,
    `https://docs.google.com/spreadsheets/d/e/2PACX-${ID}/pubhtml`,
  ]) {
    assert.equal(parseSpreadsheetId(url), null, url);
  }
});

test("sync is silently off without settings", () => {
  assert.deepEqual(readSheetsConfig({}), { enabled: false });
  assert.deepEqual(readSheetsConfig({ GOOGLE_SHEETS_URL: " ", GOOGLE_SERVICE_ACCOUNT_KEY: "" }), {
    enabled: false,
  });
});

test("accepts the key as JSON or base64", () => {
  for (const key of [KEY, Buffer.from(KEY).toString("base64")]) {
    const config = readSheetsConfig({ GOOGLE_SHEETS_URL: URL_OK, GOOGLE_SERVICE_ACCOUNT_KEY: key });
    assert.ok(config.enabled);
    assert.equal(config.spreadsheetId, ID);
    assert.equal(config.clientEmail, "bot@test.iam.gserviceaccount.com");
  }
});

test("incomplete or invalid settings explain the problem", () => {
  for (const [env, message] of [
    [{ GOOGLE_SHEETS_URL: URL_OK }, /GOOGLE_SERVICE_ACCOUNT_KEY is not set/],
    [{ GOOGLE_SERVICE_ACCOUNT_KEY: KEY }, /GOOGLE_SHEETS_URL is not set/],
    [{ GOOGLE_SHEETS_URL: "off", GOOGLE_SERVICE_ACCOUNT_KEY: "x" }, /GOOGLE_SHEETS_URL must/],
    [{ GOOGLE_SHEETS_URL: URL_OK, GOOGLE_SERVICE_ACCOUNT_KEY: "x" }, /GOOGLE_SERVICE_ACCOUNT_KEY must/],
    [
      { GOOGLE_SHEETS_URL: URL_OK, GOOGLE_SERVICE_ACCOUNT_KEY: '{"client_email":"a","private_key":"hidden"}' },
      /^(?!.*hidden).*GOOGLE_SERVICE_ACCOUNT_KEY must/,
    ],
  ] as const) {
    const config = readSheetsConfig(env);
    assert.ok(!config.enabled);
    assert.match(config.error ?? "", message);
  }
});
