export type SchoolInboxConfig =
  | { enabled: false; error?: string }
  | {
      enabled: true;
      apiId: number;
      apiHash: string;
      session: string;
      chatId: string;
    };

export function schoolInboxEnabled(env: Record<string, string | undefined> = process.env) {
  return env.TELEGRAM_SCHOOL_INBOX?.trim().toLowerCase() === "true";
}

export function readSchoolInboxConfig(
  env: Record<string, string | undefined> = process.env,
): SchoolInboxConfig {
  if (!schoolInboxEnabled(env)) return { enabled: false };

  const apiId = Number(env.TELEGRAM_SCHOOL_API_ID);
  const apiHash = env.TELEGRAM_SCHOOL_API_HASH?.trim() ?? "";
  const session = env.TELEGRAM_SCHOOL_SESSION?.trim() ?? "";
  const token = env.TELEGRAM_STAFF_BOT_TOKEN?.trim() ?? "";
  const chatId = env.TELEGRAM_STAFF_CHAT_ID?.trim() ?? "";
  const secret = env.TELEGRAM_STAFF_WEBHOOK_SECRET?.trim() ?? "";

  if (!Number.isInteger(apiId) || apiId <= 0) {
    return { enabled: false, error: "TELEGRAM_SCHOOL_API_ID is not set" };
  }
  if (!apiHash) return { enabled: false, error: "TELEGRAM_SCHOOL_API_HASH is not set" };
  if (!session) return { enabled: false, error: "TELEGRAM_SCHOOL_SESSION is not set" };
  if (!token) return { enabled: false, error: "TELEGRAM_STAFF_BOT_TOKEN is not set" };
  if (!chatId) return { enabled: false, error: "TELEGRAM_STAFF_CHAT_ID is not set" };
  if (!secret) return { enabled: false, error: "TELEGRAM_STAFF_WEBHOOK_SECRET is not set" };

  return { enabled: true, apiId, apiHash, session, chatId };
}
