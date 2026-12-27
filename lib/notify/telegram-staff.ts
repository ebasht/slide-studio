import { absoluteUrl } from "@/lib/site-url";
import { notifyTimeoutMs, withNotifyTimeout } from "@/lib/notify/timeout";

export function staffTelegramConfigured() {
  return Boolean(
    process.env.TELEGRAM_STAFF_BOT_TOKEN?.trim() && process.env.TELEGRAM_STAFF_CHAT_ID?.trim(),
  );
}

function staffBotToken() {
  const token = process.env.TELEGRAM_STAFF_BOT_TOKEN?.trim();
  if (!token) {
    throw new Error("Staff Telegram is not configured");
  }
  return token;
}

async function telegramBotRequest(method: string, body: Record<string, unknown>) {
  const token = staffBotToken();
  const timeout = notifyTimeoutMs();
  const response = await withNotifyTimeout(
    fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    }),
    `Telegram ${method}`,
  );
  const payload = (await response.json()) as { ok?: boolean; description?: string };
  if (!payload.ok) {
    throw new Error(payload.description || `Telegram ${method} failed`);
  }
}

function staffBookingUrl(bookingId: number) {
  return absoluteUrl(`/admin/bookings?id=${bookingId}`);
}

function staffPendingKeyboard(bookingId: number) {
  return {
    inline_keyboard: [
      [
        { text: "Одобрить", callback_data: `approve:${bookingId}` },
        { text: "Отклонить", callback_data: `reject:${bookingId}` },
      ],
      [{ text: "Открыть заявку", url: staffBookingUrl(bookingId) }],
    ],
  };
}

function staffResolvedKeyboard(bookingId: number) {
  return {
    inline_keyboard: [[{ text: "Открыть заявку", url: staffBookingUrl(bookingId) }]],
  };
}

export function staffDecisionText(
  bookingId: number,
  decision: "approved" | "rejected",
  originalText?: string,
) {
  const title =
    decision === "approved" ? `Заявка #${bookingId} одобрена` : `Заявка #${bookingId} отклонена`;
  const details = originalText?.split("\n").slice(1).join("\n").trim();
  return details ? `${title}\n${details}` : title;
}

export async function sendStaffTelegram(input: { bookingId: number; text: string }) {
  const chatId = process.env.TELEGRAM_STAFF_CHAT_ID?.trim();
  if (!chatId) {
    throw new Error("Staff Telegram is not configured");
  }

  await telegramBotRequest("sendMessage", {
    chat_id: chatId,
    text: input.text,
    reply_markup: staffPendingKeyboard(input.bookingId),
  });
}

export async function editStaffBookingMessage(input: {
  chatId: string | number;
  messageId: number;
  bookingId: number;
  decision: "approved" | "rejected";
  originalText?: string;
}) {
  await telegramBotRequest("editMessageText", {
    chat_id: input.chatId,
    message_id: input.messageId,
    text: staffDecisionText(input.bookingId, input.decision, input.originalText),
    reply_markup: staffResolvedKeyboard(input.bookingId),
  });
}

export async function answerStaffCallback(callbackQueryId: string, text?: string) {
  await telegramBotRequest("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text } : {}),
  });
}
