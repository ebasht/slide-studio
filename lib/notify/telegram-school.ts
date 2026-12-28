import { Api, TelegramClient, sessions } from "telegram";
import { notifyTimeoutMs, withNotifyTimeout } from "@/lib/notify/timeout";

const { StringSession } = sessions;

export const STUDENT_TELEGRAM_NOT_FOUND = "Student Telegram not found";

export type SchoolTelegramClient = {
  getEntity(nick: string): Promise<unknown>;
  invoke(request: unknown): Promise<unknown>;
  sendMessage(peer: unknown, input: { message: string }): Promise<unknown>;
};

export function schoolTelegramConfigured() {
  return Boolean(
    process.env.TELEGRAM_SCHOOL_API_ID?.trim() &&
      process.env.TELEGRAM_SCHOOL_API_HASH?.trim() &&
      process.env.TELEGRAM_SCHOOL_SESSION?.trim(),
  );
}

function telegramErrorCode(error: unknown) {
  if (!error || typeof error !== "object") return "";
  const code = "errorMessage" in error ? String(error.errorMessage ?? "") : "";
  const message = error instanceof Error ? error.message : String(error);
  return `${code} ${message}`;
}

function isTelegramNotFound(error: unknown) {
  return /USERNAME_NOT_OCCUPIED|USERNAME_INVALID|PHONE_NOT_OCCUPIED|Could not find the input entity/i.test(
    telegramErrorCode(error),
  );
}

function telegramPhone(phone: string | null | undefined) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length === 11 && (digits.startsWith("7") || digits.startsWith("8"))) {
    return `7${digits.slice(1)}`;
  }
  if (digits.length === 10) {
    return `7${digits}`;
  }
  return digits;
}

function resolvedPhoneUser(result: unknown) {
  if (!result || typeof result !== "object" || !("users" in result)) return null;
  const users = (result as { users?: unknown[] }).users;
  return users?.[0] ?? null;
}

async function resolveSchoolTelegramPeer(
  client: SchoolTelegramClient,
  input: { nick?: string | null; phone?: string | null },
) {
  const nick = String(input.nick ?? "")
    .trim()
    .replace(/^@/, "");
  if (nick) {
    try {
      return await client.getEntity(nick);
    } catch (error) {
      if (!isTelegramNotFound(error)) throw error;
    }
  }

  const phone = telegramPhone(input.phone);
  if (phone) {
    try {
      const resolved = await client.invoke(new Api.contacts.ResolvePhone({ phone }));
      const user = resolvedPhoneUser(resolved);
      if (user) return user;
    } catch (error) {
      if (!isTelegramNotFound(error)) throw error;
    }
  }

  throw new Error(STUDENT_TELEGRAM_NOT_FOUND);
}

export async function deliverSchoolTelegram(
  client: SchoolTelegramClient,
  input: { nick?: string | null; phone?: string | null; message: string },
) {
  const peer = await resolveSchoolTelegramPeer(client, input);
  await client.sendMessage(peer, { message: input.message });
}

export async function sendSchoolTelegram(input: {
  nick?: string | null;
  phone?: string | null;
  message: string;
}) {
  const apiId = Number(process.env.TELEGRAM_SCHOOL_API_ID);
  const apiHash = process.env.TELEGRAM_SCHOOL_API_HASH?.trim();
  const session = process.env.TELEGRAM_SCHOOL_SESSION?.trim();
  if (!Number.isInteger(apiId) || apiId <= 0 || !apiHash || !session) {
    throw new Error("School Telegram is not configured");
  }

  const timeoutMs = notifyTimeoutMs();
  const client = new TelegramClient(new StringSession(session), apiId, apiHash, {
    connectionRetries: 1,
    timeout: Math.max(1, Math.ceil(timeoutMs / 1000)),
  });
  try {
    await withNotifyTimeout(client.connect(), "School Telegram connect");
    await withNotifyTimeout(deliverSchoolTelegram(client, input), "School Telegram send");
  } finally {
    try {
      await withNotifyTimeout(client.destroy(), "School Telegram disconnect");
    } catch {
      // Disconnect must not hide the original send error or hang the caller.
    }
  }
}
