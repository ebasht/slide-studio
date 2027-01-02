import { revalidatePath } from "next/cache";
import { approveBooking, cancelBooking, rejectBooking } from "@/lib/booking/bookings";
import { ensureDb } from "@/lib/db";
import { notifyBookingEvent } from "@/lib/notify/dispatch";
import {
  clearStaffRejectPrompt,
  loadStaffRejectPrompt,
  saveStaffRejectPrompt,
  type StaffPromptAction,
} from "@/lib/notify/staff-reject-prompt";
import {
  answerStaffCallback,
  editStaffBookingMessage,
  sendStaffChatMessage,
  staffCancelReasonPrompt,
  staffInboxReplyPrompt,
  staffRejectReasonPrompt,
} from "@/lib/notify/telegram-staff";
import { readSchoolInboxConfig } from "@/lib/notify/school-inbox-config";
import { loadSchoolInboxLink, saveSchoolInboxLink } from "@/lib/notify/school-inbox-store";
import {
  deliverStaffInboxReply,
  staffInboxDelivery,
  type SchoolInboxAttachmentKind,
  type StaffInboxReply,
} from "@/lib/notify/school-inbox";
import { createDefaultStaffInboxDelivery } from "@/lib/notify/school-client";

type CallbackQuery = {
  id?: string;
  data?: string;
  from?: { id?: string | number };
  message?: {
    message_id?: number;
    text?: string;
    chat?: { id?: string | number };
  };
};

type StaffMedia = { file_id?: string; file_name?: string; mime_type?: string };

type StaffMessage = {
  message_id?: number;
  text?: string;
  caption?: string;
  chat?: { id?: string | number };
  from?: { id?: string | number };
  reply_to_message?: { message_id?: number };
  photo?: StaffMedia[];
  document?: StaffMedia;
  voice?: StaffMedia;
  video?: StaffMedia;
  video_note?: StaffMedia;
  audio?: StaffMedia;
  sticker?: StaffMedia;
  animation?: StaffMedia;
};

type StaffDecision = "approved" | "rejected" | "cancelled";

async function bookingStatus(bookingId: number) {
  const db = await ensureDb();
  const result = await db.query<{ status: string }>("SELECT status FROM bookings WHERE id = $1", [
    bookingId,
  ]);
  return result.rows[0]?.status ?? null;
}

function refreshBookingPaths() {
  revalidatePath("/");
  revalidatePath("/schedule");
  revalidatePath("/booking");
  revalidatePath("/admin/bookings");
}

async function answerQuietly(callbackQueryId: string | undefined, text: string) {
  if (!callbackQueryId) return;
  try {
    await answerStaffCallback(callbackQueryId, text);
  } catch {
    // Telegram callback answers must not fail the webhook after the booking mutation.
  }
}

async function editDecisionQuietly(
  input: {
    chatId: string | number;
    messageId: number;
    originalText?: string | null;
  },
  bookingId: number,
  decision: StaffDecision,
) {
  try {
    await editStaffBookingMessage({
      chatId: input.chatId,
      messageId: input.messageId,
      bookingId,
      decision,
      originalText: input.originalText ?? undefined,
    });
  } catch {
    // Message edits must not fail the webhook after the booking mutation.
  }
}

async function sendQuietly(chatId: string | number, text: string, forceReply = false) {
  try {
    await sendStaffChatMessage({ chatId, text, forceReply });
  } catch {
    // Staff chat replies must not fail the webhook after the booking mutation.
  }
}

function chatMatches(chatId: string | number | undefined, expectedChatId: string) {
  return chatId != null && String(chatId) === expectedChatId;
}

function isActive(status: string | null) {
  return status === "pending" || status === "confirmed";
}

async function askStaffReason(input: {
  chatId: string | number;
  userId: string | number;
  bookingId: number;
  staffMessageId: number;
  staffMessageText: string | null;
  action: StaffPromptAction;
}) {
  await saveStaffRejectPrompt({
    chatId: String(input.chatId),
    userId: String(input.userId),
    bookingId: input.bookingId,
    staffMessageId: input.staffMessageId,
    staffMessageText: input.staffMessageText,
    action: input.action,
  });
  await sendStaffChatMessage({
    chatId: input.chatId,
    text:
      input.action === "cancel"
        ? staffCancelReasonPrompt(input.bookingId)
        : staffRejectReasonPrompt(input.bookingId),
    forceReply: true,
  });
}

function staffInboxAttachment(message: StaffMessage): StaffInboxReply["attachment"] {
  const photo = message.photo?.at(-1);
  const candidates: [SchoolInboxAttachmentKind, StaffMedia | undefined][] = [
    ["photo", photo],
    ["document", message.document],
    ["voice", message.voice],
    ["video", message.video],
    ["video_note", message.video_note],
    ["audio", message.audio],
    ["sticker", message.sticker],
    ["animation", message.animation],
  ];
  for (const [kind, media] of candidates) {
    if (media?.file_id) {
      return {
        kind,
        fileId: media.file_id,
        filename: media.file_name,
        mimeType: media.mime_type,
      };
    }
  }
  return null;
}

async function openStaffInboxReply(callback: CallbackQuery, expectedChatId: string) {
  const config = readSchoolInboxConfig();
  if (!config.enabled) return "Переписка сейчас выключена";
  const chatId = callback.message?.chat?.id;
  const staffMessageId = callback.message?.message_id;
  if (!chatMatches(chatId, expectedChatId) || chatId == null || staffMessageId == null) {
    return "На это сообщение уже нельзя ответить";
  }

  const link = await loadSchoolInboxLink(staffMessageId);
  if (!link) return "На это сообщение уже нельзя ответить";

  try {
    const posted = await sendStaffChatMessage({
      chatId,
      text: staffInboxReplyPrompt(),
      forceReply: true,
      replyToMessageId: staffMessageId,
    });
    if (posted?.message_id) {
      await saveSchoolInboxLink({
        staffMessageId: posted.message_id,
        clientId: link.clientId,
        clientAccessHash: link.clientAccessHash,
        schoolMessageId: null,
      });
    }
  } catch {
    return "Не удалось открыть ответ клиенту";
  }
  return "Напишите ответ";
}

async function handleStaffInboxReply(message: StaffMessage, expectedChatId: string) {
  if (message.chat?.id == null || message.message_id == null) return false;
  if (!chatMatches(message.chat.id, expectedChatId)) return false;
  const delivery = staffInboxDelivery() ?? createDefaultStaffInboxDelivery();
  return deliverStaffInboxReply(
    {
      chatId: String(message.chat.id),
      messageId: message.message_id,
      replyToMessageId: message.reply_to_message?.message_id ?? null,
      text: message.text,
      caption: message.caption,
      attachment: staffInboxAttachment(message),
    },
    delivery,
  );
}

async function handleStaffReasonMessage(message: StaffMessage, expectedChatId: string) {
  const chatId = message.chat?.id;
  if (!chatMatches(chatId, expectedChatId)) {
    return new Response("Forbidden", { status: 403 });
  }

  const userId = message.from?.id ?? chatId;
  if (chatId == null || userId == null) {
    return Response.json({ ok: true });
  }

  const prompt = await loadStaffRejectPrompt(String(chatId), String(userId));
  if (!prompt) {
    return Response.json({ ok: true });
  }

  const reason = String(message.text ?? "").trim();
  const emptyError = prompt.action === "cancel" ? "Укажите причину отмены" : "Укажите причину отказа";
  if (!reason) {
    await sendQuietly(chatId, emptyError, true);
    return Response.json({ ok: true });
  }

  const previous = await bookingStatus(prompt.bookingId);
  const result =
    prompt.action === "cancel"
      ? await cancelBooking(prompt.bookingId, reason)
      : await rejectBooking(prompt.bookingId, reason);
  if (result.error) {
    await sendQuietly(chatId, result.error);
    if (result.error !== emptyError) {
      await clearStaffRejectPrompt(String(chatId), String(userId));
    }
    return Response.json({ ok: true });
  }

  const decision: StaffDecision = prompt.action === "cancel" ? "cancelled" : "rejected";
  await clearStaffRejectPrompt(String(chatId), String(userId));
  await editDecisionQuietly(
    {
      chatId,
      messageId: prompt.staffMessageId,
      originalText: prompt.staffMessageText,
    },
    prompt.bookingId,
    decision,
  );
  if (previous !== decision) {
    await notifyBookingEvent(prompt.bookingId, decision);
  }
  refreshBookingPaths();
  return Response.json({ ok: true });
}

export async function POST(request: Request) {
  const expectedSecret = process.env.TELEGRAM_STAFF_WEBHOOK_SECRET?.trim();
  const providedSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
  if (!expectedSecret || providedSecret !== expectedSecret) {
    return new Response("Unauthorized", { status: 401 });
  }

  let update: { callback_query?: CallbackQuery; message?: StaffMessage } = {};
  try {
    update = (await request.json()) as { callback_query?: CallbackQuery; message?: StaffMessage };
  } catch {
    return Response.json({ ok: true });
  }

  const expectedChatId = process.env.TELEGRAM_STAFF_CHAT_ID?.trim();
  if (!expectedChatId) {
    return new Response("Forbidden", { status: 403 });
  }

  if (update.message && !update.callback_query) {
    if (!chatMatches(update.message.chat?.id, expectedChatId)) {
      return new Response("Forbidden", { status: 403 });
    }
    if (await handleStaffInboxReply(update.message, expectedChatId)) {
      return Response.json({ ok: true });
    }
    return handleStaffReasonMessage(update.message, expectedChatId);
  }

  const callback = update.callback_query;
  if (!callback) {
    return Response.json({ ok: true });
  }

  const chatId = callback.message?.chat?.id;
  if (!chatMatches(chatId, expectedChatId)) {
    return new Response("Forbidden", { status: 403 });
  }

  const data = String(callback.data ?? "");
  if (data === "inbox_reply") {
    const answer = await openStaffInboxReply(callback, expectedChatId);
    await answerQuietly(callback.id, answer);
    return Response.json({ ok: true });
  }

  const match = /^(approve|reject|cancel):(\d+)$/.exec(data);
  let answer = "Неизвестная команда";

  if (match) {
    const action = match[1];
    const bookingId = Number(match[2]);
    const previous = await bookingStatus(bookingId);

    if (action === "approve") {
      const result = await approveBooking(bookingId);
      if (result.error) {
        answer = result.error;
      } else {
        answer = "Заявка одобрена";
        if (chatId != null && callback.message?.message_id != null) {
          await editDecisionQuietly(
            {
              chatId,
              messageId: callback.message.message_id,
              originalText: callback.message.text,
            },
            bookingId,
            "approved",
          );
        }
        if (previous !== "confirmed") {
          await notifyBookingEvent(bookingId, "approved");
        }
        refreshBookingPaths();
      }
    } else if (action === "reject") {
      if (previous === "rejected") {
        answer = "Заявка уже отклонена";
      } else if (previous !== "pending") {
        answer = "Эту заявку нельзя отклонить";
      } else if (chatId == null || callback.message?.message_id == null) {
        answer = "Нельзя отклонить заявку";
      } else {
        await askStaffReason({
          chatId,
          userId: callback.from?.id ?? chatId,
          bookingId,
          staffMessageId: callback.message.message_id,
          staffMessageText: callback.message.text ?? null,
          action: "reject",
        });
        answer = "Напишите причину отказа";
      }
    } else if (previous === "cancelled") {
      answer = "Заявка уже отменена";
    } else if (!isActive(previous)) {
      answer = "Эту заявку нельзя отменить";
    } else if (chatId == null || callback.message?.message_id == null) {
      answer = "Нельзя отменить заявку";
    } else {
      await askStaffReason({
        chatId,
        userId: callback.from?.id ?? chatId,
        bookingId,
        staffMessageId: callback.message.message_id,
        staffMessageText: callback.message.text ?? null,
        action: "cancel",
      });
      answer = "Напишите причину отмены";
    }
  }

  await answerQuietly(callback.id, answer);
  return Response.json({ ok: true });
}
