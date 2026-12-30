import { sign } from "node:crypto";
import type { SheetsTarget } from "@/lib/sheets/config";
import { CREATED_COLUMN, DATE_COLUMN, type SheetRow, type SheetSnapshot } from "@/lib/sheets/rows";

const TIMEOUT_MS = 30_000;
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API_URL = "https://sheets.googleapis.com/v4/spreadsheets";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const SHEET_TITLE = "Заявки с сайта";
const EPOCH_MS = Date.UTC(1899, 11, 30);

const DATE_FORMATS: Record<number, { type: string; pattern: string }> = {
  [CREATED_COLUMN]: { type: "DATE_TIME", pattern: "dd.MM.yyyy HH:mm" },
  [DATE_COLUMN]: { type: "DATE", pattern: "dd.MM.yyyy" },
};

type SheetProperties = {
  sheetId?: number;
  title?: string;
  gridProperties?: { rowCount?: number; columnCount?: number; frozenRowCount?: number };
};

function base64url(value: object) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function signedAssertion({ clientEmail, privateKey }: SheetsTarget, now: number) {
  const iat = Math.floor(now / 1000);
  const unsigned = `${base64url({ alg: "RS256", typ: "JWT" })}.${base64url({
    iss: clientEmail,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat,
    exp: iat + 3600,
  })}`;
  return `${unsigned}.${sign("RSA-SHA256", Buffer.from(unsigned), privateKey).toString("base64url")}`;
}

// Spreadsheet serial date: days since 1899-12-30, independent of time zones.
function serialDate(value: string) {
  const [year, month, day, hour = 0, minute = 0] = value.split(/[- :]/).map(Number);
  return (Date.UTC(year, month - 1, day, hour, minute) - EPOCH_MS) / 86_400_000;
}

// stringValue is stored verbatim, so user input is never run as a formula.
function textCell(value: string | number) {
  if (typeof value === "number") return { userEnteredValue: { numberValue: value } };
  return value ? { userEnteredValue: { stringValue: value } } : {};
}

function dataCell(value: string | number, column: number) {
  const numberFormat = DATE_FORMATS[column];
  if (!numberFormat) return textCell(value);
  return {
    userEnteredValue: { numberValue: serialDate(String(value)) },
    userEnteredFormat: { numberFormat },
  };
}

function buildRequests(sheets: SheetProperties[], { header, rows }: SheetSnapshot) {
  const requests: object[] = [];
  const width = header.length;
  // One spare row keeps the clearing range and the frozen header valid on an empty list.
  const height = rows.length + 2;
  const existing = sheets.find((sheet) => sheet.title === SHEET_TITLE);
  // Google omits sheetId when it is 0.
  const sheetId = existing ? (existing.sheetId ?? 0) : Math.max(0, ...sheets.map((s) => s.sheetId ?? 0)) + 1;

  if (existing) {
    const { rowCount = 0, columnCount = 0, frozenRowCount = 0 } = existing.gridProperties ?? {};
    if (height > rowCount) {
      requests.push({ appendDimension: { sheetId, dimension: "ROWS", length: height - rowCount } });
    }
    if (width > columnCount) {
      requests.push({ appendDimension: { sheetId, dimension: "COLUMNS", length: width - columnCount } });
    }
    if (frozenRowCount !== 1) {
      requests.push({
        updateSheetProperties: {
          properties: { sheetId, gridProperties: { frozenRowCount: 1 } },
          fields: "gridProperties.frozenRowCount",
        },
      });
    }
  } else {
    requests.push({
      addSheet: {
        properties: {
          sheetId,
          title: SHEET_TITLE,
          gridProperties: { rowCount: Math.max(1000, height), columnCount: 26, frozenRowCount: 1 },
        },
      },
    });
  }

  requests.push({
    updateCells: {
      start: { sheetId, rowIndex: 0, columnIndex: 0 },
      rows: [
        {
          values: header.map((title) => ({
            ...textCell(title),
            userEnteredFormat: { textFormat: { bold: true } },
          })),
        },
      ],
      fields: "userEnteredValue,userEnteredFormat.textFormat.bold",
    },
  });
  // The range runs to the bottom of the sheet, so leftover rows are cleared.
  requests.push({
    updateCells: {
      range: { sheetId, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: width },
      rows: rows.map((row: SheetRow) => ({ values: row.map(dataCell) })),
      fields: "userEnteredValue,userEnteredFormat.numberFormat",
    },
  });
  return requests;
}

export function createSheetsClient(
  target: SheetsTarget,
  { fetchImpl = fetch, timeoutMs = TIMEOUT_MS }: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
) {
  let token: { value: string; expiresAt: number } | undefined;

  async function request<T>(url: string, init: RequestInit, signal: AbortSignal): Promise<T> {
    let status: number;
    let body: string;
    try {
      const response = await fetchImpl(url, { ...init, cache: "no-store", signal });
      status = response.status;
      body = await response.text();
    } catch (error) {
      if (signal.aborted) throw new Error(`request timed out after ${timeoutMs} ms`);
      const cause = error instanceof Error ? (error.cause as { code?: string } | undefined) : undefined;
      throw new Error(`request failed${cause?.code ? ` (${cause.code})` : ""}`);
    }

    let json: { error?: string | { message?: string }; error_description?: string } | undefined;
    try {
      json = JSON.parse(body);
    } catch {
      json = undefined;
    }
    if (status >= 200 && status < 300) {
      if (!json) throw new Error("response is not JSON");
      return json as T;
    }

    if (status === 401) token = undefined;
    const detail = (typeof json?.error === "string" ? (json.error_description ?? json.error) : json?.error?.message) ?? "";
    const hint =
      status === 403 && url.startsWith(API_URL) ? ` (check that ${target.clientEmail} can edit the spreadsheet)` : "";
    throw new Error(`HTTP ${status}${detail ? `: ${detail.slice(0, 300)}` : ""}${hint}`);
  }

  async function accessToken(signal: AbortSignal) {
    const now = Date.now();
    if (token && token.expiresAt > now) return token.value;
    const result = await request<{ access_token?: string; expires_in?: number }>(
      TOKEN_URL,
      {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion: signedAssertion(target, now),
        }),
      },
      signal,
    );
    if (!result.access_token) throw new Error("Google returned no access token");
    token = { value: result.access_token, expiresAt: now + ((result.expires_in ?? 3600) - 60) * 1000 };
    return token.value;
  }

  return async function sendSheetSnapshot(snapshot: SheetSnapshot) {
    const signal = AbortSignal.timeout(timeoutMs);
    const headers = { Authorization: `Bearer ${await accessToken(signal)}`, "Content-Type": "application/json" };
    const base = `${API_URL}/${target.spreadsheetId}`;
    const meta = await request<{ sheets?: { properties?: SheetProperties }[] }>(
      `${base}?fields=sheets.properties(sheetId,title,gridProperties)`,
      { headers },
      signal,
    );
    const sheets = (meta.sheets ?? []).map((sheet) => sheet.properties ?? {});
    await request(
      `${base}:batchUpdate`,
      { method: "POST", headers, body: JSON.stringify({ requests: buildRequests(sheets, snapshot) }) },
      signal,
    );
  };
}
