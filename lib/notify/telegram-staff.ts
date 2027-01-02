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
  const payload = (await response.json()) as {
    ok?: boolean;
    description?: string;
    result?: { message_id?: number; file_path?: string };
  };
  if (!payload.ok) {
    throw new Error(payload.description || `Telegram ${method} failed`);
  }
  return payload.result;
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
      [{ text: "Отменить", callback_data: `cancel:${bookingId}` }],
      [{ text: "Открыть заявку", url: staffBookingUrl(bookingId) }],
    ],
  };
}

function staffResolvedKeyboard(bookingId: number, decision: "approved" | "rejected" | "cancelled") {
  if (decision === "approved") {
    return {
      inline_keyboard: [
        [{ text: "Отменить", callback_data: `cancel:${bookingId}` }],
        [{ text: "Открыть заявку", url: staffBookingUrl(bookingId) }],
      ],
    };
  }
  return {
    inline_keyboard: [[{ text: "Открыть заявку", url: staffBookingUrl(bookingId) }]],
  };
}

export function staffDecisionText(
  bookingId: number,
  decision: "approved" | "rejected" | "cancelled",
  originalText?: string,
) {
  const title =
    decision === "approved"
      ? `Заявка #${bookingId} одобрена`
      : decision === "cancelled"
        ? `Заявка #${bookingId} отменена`
        : `Заявка #${bookingId} отклонена`;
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
  decision: "approved" | "rejected" | "cancelled";
  originalText?: string;
}) {
  await telegramBotRequest("editMessageText", {
    chat_id: input.chatId,
    message_id: input.messageId,
    text: staffDecisionText(input.bookingId, input.decision, input.originalText),
    reply_markup: staffResolvedKeyboard(input.bookingId, input.decision),
  });
}

export async function answerStaffCallback(callbackQueryId: string, text?: string) {
  await telegramBotRequest("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text } : {}),
  });
}

export function staffInboxReplyKeyboard() {
  return {
    inline_keyboard: [[{ text: "Ответить", callback_data: "inbox_reply" }]],
  };
}

export function staffInboxReplyPrompt() {
  return "Напишите ответ клиенту";
}

export async function sendStaffChatMessage(input: {
  chatId: string | number;
  text: string;
  forceReply?: boolean;
  replyButton?: boolean;
  replyToMessageId?: number;
}) {
  return telegramBotRequest("sendMessage", {
    chat_id: input.chatId,
    text: input.text,
    ...(input.forceReply ? { reply_markup: { force_reply: true } } : {}),
    ...(input.replyButton ? { reply_markup: staffInboxReplyKeyboard() } : {}),
    ...(input.replyToMessageId ? { reply_to_message_id: input.replyToMessageId } : {}),
  });
}

const STAFF_ATTACHMENT_METHOD = {
  photo: { method: "sendPhoto", field: "photo" },
  document: { method: "sendDocument", field: "document" },
  voice: { method: "sendVoice", field: "voice" },
  video: { method: "sendVideo", field: "video" },
  video_note: { method: "sendVideoNote", field: "video_note" },
  audio: { method: "sendAudio", field: "audio" },
  sticker: { method: "sendSticker", field: "sticker" },
  animation: { method: "sendAnimation", field: "animation" },
} as const;

export async function sendStaffChatAttachment(input: {
  chatId: string | number;
  kind: keyof typeof STAFF_ATTACHMENT_METHOD;
  bytes: Buffer;
  filename: string;
  mimeType?: string;
  caption?: string;
  replyButton?: boolean;
}) {
  const token = staffBotToken();
  const spec = STAFF_ATTACHMENT_METHOD[input.kind];
  const form = new FormData();
  form.set("chat_id", String(input.chatId));
  if (input.caption && input.kind !== "sticker" && input.kind !== "video_note") {
    form.set("caption", input.caption);
  }
  if (input.replyButton) {
    form.set("reply_markup", JSON.stringify(staffInboxReplyKeyboard()));
  }
  form.set(
    spec.field,
    new Blob([new Uint8Array(input.bytes)], { type: input.mimeType || "application/octet-stream" }),
    input.filename,
  );
  const timeout = Math.max(notifyTimeoutMs(), 30_000);
  const response = await withNotifyTimeout(
    fetch(`https://api.telegram.org/bot${token}/${spec.method}`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(timeout),
    }),
    `Telegram ${spec.method}`,
  );
  const payload = (await response.json()) as {
    ok?: boolean;
    description?: string;
    result?: { message_id?: number };
  };
  if (!payload.ok) {
    throw new Error(payload.description || `Telegram ${spec.method} failed`);
  }
  return payload.result;
}

export async function downloadStaffFile(fileId: string) {
  const token = staffBotToken();
  const timeout = Math.max(notifyTimeoutMs(), 30_000);
  const meta = await telegramBotRequest("getFile", { file_id: fileId });
  const filePath = (meta as { file_path?: string } | undefined)?.file_path;
  if (!filePath) {
    throw new Error("Telegram getFile failed");
  }
  const response = await withNotifyTimeout(
    fetch(`https://api.telegram.org/file/bot${token}/${filePath}`, {
      signal: AbortSignal.timeout(timeout),
    }),
    "Telegram file download",
  );
  if (!response.ok) {
    throw new Error("Telegram file download failed");
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  const filename = filePath.split("/").pop() || "file";
  return { bytes, filename, mimeType: response.headers.get("content-type") ?? undefined };
}

export function staffRejectReasonPrompt(bookingId: number) {
  return `Ответьте на это сообщение и напишите причину отказа заявки #${bookingId}`;
}

export function staffCancelReasonPrompt(bookingId: number) {
  return `Ответьте на это сообщение и напишите причину отмены заявки #${bookingId}`;
}
