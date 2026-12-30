import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { test } from "node:test";
import { createSheetsClient } from "./client.ts";
import { SHEET_HEADER, type SheetRow } from "./rows.ts";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const target = { spreadsheetId: "sheet-id", clientEmail: "bot@test.iam.gserviceaccount.com", privateKey };
const BASE = "https://sheets.googleapis.com/v4/spreadsheets/sheet-id";

function row(id: number, comment = ""): SheetRow {
  return [id, "2026-12-30 12:00", "Отмена", "2027-01-10", "10:00–15:00", "Полигон", "Иван",
    "+79990000000", "a@b.test", "@ivan", "Своя", "2107", "А1", comment, "", "сайт"];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

function fakeGoogle(sheets: object[], override?: (url: string) => Response | undefined) {
  const calls: { url: string; init: RequestInit }[] = [];
  const batches: Json[][] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const custom = override?.(url);
    if (custom) return custom;
    if (url === "https://oauth2.googleapis.com/token") {
      return Response.json({ access_token: "tok", expires_in: 3600 });
    }
    if (url.endsWith(":batchUpdate")) {
      batches.push(JSON.parse(String(init.body)).requests);
      return Response.json({});
    }
    return Response.json({ sheets: sheets.map((properties) => ({ properties })) });
  }) as typeof fetch;
  return { calls, batches, send: createSheetsClient(target, { fetchImpl }) };
}

test("signs in as the service account and reuses the token", async () => {
  const google = fakeGoogle([]);
  await google.send({ header: SHEET_HEADER, rows: [] });
  await google.send({ header: SHEET_HEADER, rows: [] });
  const auth = google.calls.filter((call) => call.url.includes("oauth2"));
  assert.equal(auth.length, 1);
  const [head, claims, signature] = (auth[0].init.body as URLSearchParams).get("assertion")!.split(".");
  assert.ok(verify("RSA-SHA256", Buffer.from(`${head}.${claims}`), publicKey, Buffer.from(signature, "base64url")));
  const payload = JSON.parse(Buffer.from(claims, "base64url").toString());
  assert.equal(payload.iss, target.clientEmail);
  assert.equal(payload.scope, "https://www.googleapis.com/auth/spreadsheets");
  assert.ok(google.calls[1].url.startsWith(`${BASE}?`));
  assert.equal((google.calls[1].init.headers as Record<string, string>).Authorization, "Bearer tok");
  assert.equal(google.calls[2].url, `${BASE}:batchUpdate`);
});

test("creates the sheet and writes numbers, dates and literal text", async () => {
  const google = fakeGoogle([{ title: "Лист1", gridProperties: { rowCount: 1000, columnCount: 26 } }]);
  await google.send({ header: SHEET_HEADER, rows: [row(7, '=IMPORTXML("x")')] });
  const [add, header, data] = google.batches[0];
  assert.equal(add.addSheet.properties.title, "Заявки с сайта");
  assert.equal(add.addSheet.properties.sheetId, 1);
  assert.equal(add.addSheet.properties.gridProperties.frozenRowCount, 1);
  assert.deepEqual(header.updateCells.rows[0].values[0], {
    userEnteredValue: { stringValue: "№" },
    userEnteredFormat: { textFormat: { bold: true } },
  });
  assert.deepEqual(data.updateCells.range, { sheetId: 1, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: 16 });
  const cells = data.updateCells.rows[0].values;
  assert.deepEqual(cells[0], { userEnteredValue: { numberValue: 7 } });
  assert.deepEqual(cells[1], {
    userEnteredValue: { numberValue: 46386.5 },
    userEnteredFormat: { numberFormat: { type: "DATE_TIME", pattern: "dd.MM.yyyy HH:mm" } },
  });
  assert.deepEqual(cells[3], {
    userEnteredValue: { numberValue: 46397 },
    userEnteredFormat: { numberFormat: { type: "DATE", pattern: "dd.MM.yyyy" } },
  });
  assert.deepEqual(cells[7], { userEnteredValue: { stringValue: "+79990000000" } });
  assert.deepEqual(cells[11], { userEnteredValue: { stringValue: "2107" } });
  assert.deepEqual(cells[13], { userEnteredValue: { stringValue: '=IMPORTXML("x")' } });
  assert.deepEqual(cells[14], {});
});

test("reuses the existing sheet and grows it when needed", async () => {
  const ready = fakeGoogle([{ title: "Заявки с сайта", gridProperties: { rowCount: 100, columnCount: 26, frozenRowCount: 1 } }]);
  await ready.send({ header: SHEET_HEADER, rows: [] });
  assert.equal(ready.batches[0].length, 2);
  assert.equal(ready.batches[0][1].updateCells.range.sheetId, 0);
  assert.deepEqual(ready.batches[0][1].updateCells.rows, []);

  const small = fakeGoogle([{ sheetId: 9, title: "Заявки с сайта", gridProperties: { rowCount: 2, columnCount: 10 } }]);
  await small.send({ header: SHEET_HEADER, rows: [row(1), row(2)] });
  const [rows, columns, freeze] = small.batches[0];
  assert.deepEqual(rows.appendDimension, { sheetId: 9, dimension: "ROWS", length: 2 });
  assert.deepEqual(columns.appendDimension, { sheetId: 9, dimension: "COLUMNS", length: 6 });
  assert.equal(freeze.updateSheetProperties.properties.gridProperties.frozenRowCount, 1);
});

test("reports Google errors", async () => {
  const snapshot = { header: SHEET_HEADER, rows: [] };
  const denied = fakeGoogle([], (url) =>
    url.startsWith(BASE) ? Response.json({ error: { message: "The caller does not have permission" } }, { status: 403 }) : undefined,
  );
  await assert.rejects(denied.send(snapshot), /HTTP 403: The caller does not have permission.*bot@test/);

  const badKey = fakeGoogle([], () =>
    Response.json({ error: "invalid_grant", error_description: "Invalid JWT Signature." }, { status: 400 }),
  );
  await assert.rejects(badKey.send(snapshot), /HTTP 400: Invalid JWT Signature/);

  const html = fakeGoogle([], (url) => (url.startsWith(BASE) ? new Response("<html>") : undefined));
  await assert.rejects(html.send(snapshot), /not JSON/);

  let expired = true;
  const stale = fakeGoogle([], (url) => (url.startsWith(BASE) && expired ? new Response("", { status: 401 }) : undefined));
  await assert.rejects(stale.send(snapshot), /HTTP 401/);
  expired = false;
  await stale.send(snapshot);
  assert.equal(stale.calls.filter((call) => call.url.includes("oauth2")).length, 2);
});

test("reports network failures and timeouts", async () => {
  const snapshot = { header: SHEET_HEADER, rows: [] };
  const offline = createSheetsClient(target, {
    fetchImpl: (async () => {
      throw new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } });
    }) as typeof fetch,
  });
  await assert.rejects(offline(snapshot), /request failed \(ENOTFOUND\)/);

  const keepAlive = setTimeout(() => {}, 1000);
  const slow = createSheetsClient(target, {
    timeoutMs: 10,
    fetchImpl: ((_url: string, init: RequestInit) =>
      new Promise((_, reject) => {
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })) as typeof fetch,
  });
  await assert.rejects(slow(snapshot), /timed out/);
  clearTimeout(keepAlive);
});
