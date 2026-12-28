import "server-only";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type EmailConfig =
  | { enabled: false }
  | {
      enabled: true;
      ready: boolean;
      error?: string;
      provider: string;
      endpoint: string;
      region: string;
      accessKeyId: string;
      secretAccessKey: string;
      fromAddress: string;
      replyTo: string;
      admin: string;
    };

function trimEnv(name: string) {
  return process.env[name]?.trim() ?? "";
}

export function emailEnabled() {
  return trimEnv("EMAIL_ENABLED").toLowerCase() === "true";
}

export function isValidEmail(value: string | null | undefined) {
  return EMAIL_PATTERN.test(String(value ?? "").trim());
}

export function formatFromAddress(name: string, address: string) {
  const fromName = name.trim();
  const fromAddress = address.trim();
  if (!fromName) return fromAddress;
  return `${fromName} <${fromAddress}>`;
}

export function readEmailConfig(): EmailConfig {
  if (!emailEnabled()) {
    return { enabled: false };
  }

  const provider = trimEnv("EMAIL_PROVIDER") || "postbox";
  const endpoint = trimEnv("POSTBOX_ENDPOINT") || "https://postbox.cloud.yandex.net";
  const region = trimEnv("POSTBOX_REGION") || "ru-central1";
  const accessKeyId = trimEnv("POSTBOX_ACCESS_KEY_ID");
  const secretAccessKey = trimEnv("POSTBOX_SECRET_ACCESS_KEY");
  const from = trimEnv("EMAIL_FROM");
  const fromName = trimEnv("EMAIL_FROM_NAME");
  const replyTo = trimEnv("EMAIL_REPLY_TO");
  const admin = trimEnv("EMAIL_ADMIN");

  const missing: string[] = [];
  if (!accessKeyId || !secretAccessKey) missing.push("Postbox credentials");
  if (!from) missing.push("EMAIL_FROM");
  if (!admin) missing.push("EMAIL_ADMIN");

  return {
    enabled: true,
    ready: missing.length === 0,
    error: missing.length > 0 ? `Email is not configured: ${missing.join(", ")}` : undefined,
    provider,
    endpoint,
    region,
    accessKeyId,
    secretAccessKey,
    fromAddress: formatFromAddress(fromName, from),
    replyTo,
    admin,
  };
}
