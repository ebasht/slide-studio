import { createPrivateKey, type KeyObject } from "node:crypto";

export type SheetsTarget = { spreadsheetId: string; clientEmail: string; privateKey: KeyObject };
export type SheetsConfig = ({ enabled: true } & SheetsTarget) | { enabled: false; error?: string };

// Accepts /spreadsheets/d/<id>, /spreadsheets/u/1/d/<id> and /a/<domain>/spreadsheets/d/<id>.
const SPREADSHEET_PATH = /^(?:\/a\/[^/]+)?\/spreadsheets(?:\/u\/\d+)?\/d\/([\w-]{10,})(?:\/|$)/;

export function parseSpreadsheetId(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.host !== "docs.google.com") return null;
  return SPREADSHEET_PATH.exec(url.pathname)?.[1] ?? null;
}

// The JSON key file, either as is or base64-encoded.
function parseServiceAccount(value: string) {
  try {
    const json = value.startsWith("{") ? value : Buffer.from(value, "base64").toString("utf8");
    const { client_email: clientEmail, private_key: privateKey } = JSON.parse(json);
    if (typeof clientEmail !== "string" || !clientEmail || typeof privateKey !== "string") return null;
    const key = createPrivateKey(privateKey.replace(/\\n/g, "\n"));
    return key.asymmetricKeyType === "rsa" ? { clientEmail, privateKey: key } : null;
  } catch {
    return null;
  }
}

export function readSheetsConfig(env: Record<string, string | undefined> = process.env): SheetsConfig {
  const url = env.GOOGLE_SHEETS_URL?.trim() ?? "";
  const credentials = env.GOOGLE_SERVICE_ACCOUNT_KEY?.trim() ?? "";
  if (!url && !credentials) return { enabled: false };
  if (!url) return { enabled: false, error: "GOOGLE_SHEETS_URL is not set" };
  const spreadsheetId = parseSpreadsheetId(url);
  if (!spreadsheetId) {
    return { enabled: false, error: "GOOGLE_SHEETS_URL must look like https://docs.google.com/spreadsheets/d/.../edit" };
  }
  if (!credentials) return { enabled: false, error: "GOOGLE_SERVICE_ACCOUNT_KEY is not set" };
  const account = parseServiceAccount(credentials);
  if (!account) {
    return { enabled: false, error: "GOOGLE_SERVICE_ACCOUNT_KEY must be a service account JSON key or its base64" };
  }
  return { enabled: true, spreadsheetId, ...account };
}
