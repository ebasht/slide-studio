import { revalidatePath } from "next/cache";
import { approveBooking, rejectBooking } from "@/lib/booking/bookings";
import { ensureDb } from "@/lib/db";
import { notifyBookingEvent } from "@/lib/notify/dispatch";
import { answerStaffCallback, editStaffBookingMessage } from "@/lib/notify/telegram-staff";

type CallbackQuery = {
  id?: string;
  data?: string;
  message?: {
    message_id?: number;
    text?: string;
    chat?: { id?: string | number };
  };
};

async function bookingStatus(bookingId: number) {
  const db = await ensureDb();
  const result = await db.query<{ status: string }>("SELECT status FROM bookings WHERE id = $1", [
    bookingId,
  ]);
  return result.rows[0]?.status ?? null;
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
  callback: CallbackQuery,
  bookingId: number,
  decision: "approved" | "rejected",
) {
  const chatId = callback.message?.chat?.id;
  const messageId = callback.message?.message_id;
  if (chatId == null || messageId == null) return;
  try {
    await editStaffBookingMessage({
      chatId,
      messageId,
      bookingId,
      decision,
      originalText: callback.message?.text,
    });
  } catch {
    // Message edits must not fail the webhook after the booking mutation.
  }
}

export async function POST(request: Request) {
  const expectedSecret = process.env.TELEGRAM_STAFF_WEBHOOK_SECRET?.trim();
  const providedSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
  if (!expectedSecret || providedSecret !== expectedSecret) {
    return new Response("Unauthorized", { status: 401 });
  }

  let update: { callback_query?: CallbackQuery } = {};
  try {
    update = (await request.json()) as { callback_query?: CallbackQuery };
  } catch {
    return Response.json({ ok: true });
  }

  const callback = update.callback_query;
  if (!callback) {
    return Response.json({ ok: true });
  }

  const expectedChatId = process.env.TELEGRAM_STAFF_CHAT_ID?.trim();
  const chatId = callback.message?.chat?.id;
  if (!expectedChatId || chatId == null || String(chatId) !== expectedChatId) {
    return new Response("Forbidden", { status: 403 });
  }

  const data = String(callback.data ?? "");
  const match = /^(approve|reject):(\d+)$/.exec(data);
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
        await editDecisionQuietly(callback, bookingId, "approved");
        if (previous !== "confirmed") {
          await notifyBookingEvent(bookingId, "approved");
        }
        revalidatePath("/");
        revalidatePath("/schedule");
        revalidatePath("/booking");
        revalidatePath("/admin/bookings");
      }
    } else {
      const result = await rejectBooking(bookingId);
      if (result.error) {
        answer = result.error;
      } else {
        answer = "Заявка отклонена";
        await editDecisionQuietly(callback, bookingId, "rejected");
        if (previous !== "rejected") {
          await notifyBookingEvent(bookingId, "rejected");
        }
        revalidatePath("/");
        revalidatePath("/schedule");
        revalidatePath("/booking");
        revalidatePath("/admin/bookings");
      }
    }
  }

  await answerQuietly(callback.id, answer);
  return Response.json({ ok: true });
}
