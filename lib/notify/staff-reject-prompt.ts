import { ensureDb } from "@/lib/db";

export type StaffPromptAction = "reject" | "cancel";

export type StaffRejectPrompt = {
  chatId: string;
  userId: string;
  bookingId: number;
  staffMessageId: number;
  staffMessageText: string | null;
  action: StaffPromptAction;
};

function promptAction(value: string | null | undefined): StaffPromptAction {
  return value === "cancel" ? "cancel" : "reject";
}

export async function saveStaffRejectPrompt(prompt: StaffRejectPrompt) {
  const db = await ensureDb();
  await db.query(
    `INSERT INTO staff_reject_prompts (
       chat_id, user_id, booking_id, staff_message_id, staff_message_text, action
     ) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (chat_id, user_id) DO UPDATE SET
       booking_id = EXCLUDED.booking_id,
       staff_message_id = EXCLUDED.staff_message_id,
       staff_message_text = EXCLUDED.staff_message_text,
       action = EXCLUDED.action,
       created_at = NOW()`,
    [
      prompt.chatId,
      prompt.userId,
      prompt.bookingId,
      prompt.staffMessageId,
      prompt.staffMessageText,
      prompt.action,
    ],
  );
}

export async function loadStaffRejectPrompt(chatId: string, userId: string) {
  const db = await ensureDb();
  const result = await db.query<{
    chat_id: string;
    user_id: string;
    booking_id: number;
    staff_message_id: number;
    staff_message_text: string | null;
    action: string | null;
  }>(
    `SELECT chat_id, user_id, booking_id, staff_message_id, staff_message_text, action
     FROM staff_reject_prompts
     WHERE chat_id = $1 AND user_id = $2`,
    [chatId, userId],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    chatId: row.chat_id,
    userId: row.user_id,
    bookingId: row.booking_id,
    staffMessageId: row.staff_message_id,
    staffMessageText: row.staff_message_text,
    action: promptAction(row.action),
  };
}

export async function clearStaffRejectPrompt(chatId: string, userId: string) {
  const db = await ensureDb();
  await db.query("DELETE FROM staff_reject_prompts WHERE chat_id = $1 AND user_id = $2", [
    chatId,
    userId,
  ]);
}
