import { TelegramClient, sessions } from "telegram";
import { notifyTimeoutMs, withNotifyTimeout } from "@/lib/notify/timeout";

const { StringSession } = sessions;

export function schoolTelegramConfigured() {
  return Boolean(
    process.env.TELEGRAM_SCHOOL_API_ID?.trim() &&
      process.env.TELEGRAM_SCHOOL_API_HASH?.trim() &&
      process.env.TELEGRAM_SCHOOL_SESSION?.trim(),
  );
}

export async function sendSchoolTelegram(input: { nick: string; message: string }) {
  const apiId = Number(process.env.TELEGRAM_SCHOOL_API_ID);
  const apiHash = process.env.TELEGRAM_SCHOOL_API_HASH?.trim();
  const session = process.env.TELEGRAM_SCHOOL_SESSION?.trim();
  if (!Number.isInteger(apiId) || apiId <= 0 || !apiHash || !session) {
    throw new Error("School Telegram is not configured");
  }

  const nick = input.nick.trim().replace(/^@/, "");
  if (!nick) {
    throw new Error("Telegram nick is empty");
  }

  const timeoutMs = notifyTimeoutMs();
  const client = new TelegramClient(new StringSession(session), apiId, apiHash, {
    connectionRetries: 1,
    timeout: Math.max(1, Math.ceil(timeoutMs / 1000)),
  });
  try {
    await withNotifyTimeout(client.connect(), "School Telegram connect");
    await withNotifyTimeout(
      client.sendMessage(nick, { message: input.message }),
      "School Telegram send",
    );
  } finally {
    try {
      await withNotifyTimeout(client.destroy(), "School Telegram disconnect");
    } catch {
      // Disconnect must not hide the original send error or hang the caller.
    }
  }
}
