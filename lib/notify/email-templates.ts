import "server-only";

export type BookingEmailEvent =
  | "received"
  | "approved"
  | "rejected"
  | "transferred"
  | "car_changed"
  | "cancelled"
  | "session_cancelled";

export type BookingEmailData = {
  id: number;
  fullName: string;
  phone: string;
  email: string;
  telegramNick: string | null;
  comment: string | null;
  rejectReason: string | null;
  cancelReason: string | null;
  carLabel: string;
  sessionLabel: string;
  occupyingCount: number;
  capacity: number;
  visitCount: number;
  adminUrl: string;
};

export type EmailContent = {
  subject: string;
  text: string;
  html: string;
};

const EVENT_SUBJECT: Record<BookingEmailEvent, string> = {
  received: "Заявка принята",
  approved: "Заявка одобрена",
  rejected: "Заявка отклонена",
  transferred: "Запись перенесена",
  car_changed: "Машина в заявке изменена",
  cancelled: "Запись отменена",
  session_cancelled: "Занятие отменено",
};

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function htmlFromLines(lines: string[]) {
  return lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
}

export function studentBookingEmail(booking: BookingEmailData, event: BookingEmailEvent): EmailContent {
  const lines = [
    EVENT_SUBJECT[event],
    `Заявка #${booking.id}`,
    `Занятие: ${booking.sessionLabel}`,
    `Машина: ${booking.carLabel}`,
  ];
  if (event === "received") {
    lines.push("Дождитесь подтверждения от школы.");
    lines.push("Ознакомьтесь с программой и ценами во вложении.");
  }
  if (event === "rejected" && booking.rejectReason?.trim()) {
    lines.push(`Причина: ${booking.rejectReason.trim()}`);
  }
  if (event === "session_cancelled") {
    lines.push("Школа отменила это занятие. Ваша запись на него снята.");
  }
  if (event === "cancelled" && booking.cancelReason?.trim()) {
    lines.push(`Причина: ${booking.cancelReason.trim()}`);
  }
  return {
    subject: EVENT_SUBJECT[event],
    text: lines.join("\n"),
    html: htmlFromLines(lines),
  };
}

export function adminReceivedEmail(booking: BookingEmailData): EmailContent {
  const telegram = booking.telegramNick?.trim()
    ? `@${booking.telegramNick.trim().replace(/^@+/, "")}`
    : "не указан";
  const lines = [
    `Новая заявка #${booking.id}`,
    `Занятие: ${booking.sessionLabel}`,
    `ФИО: ${booking.fullName}`,
    `Машина: ${booking.carLabel}`,
    `Телефон: ${booking.phone}`,
    `Почта: ${booking.email}`,
    `TG: ${telegram}`,
    `Мест занято: ${booking.occupyingCount} из ${booking.capacity}`,
  ];
  if (booking.comment?.trim()) {
    lines.push(`Комментарий: ${booking.comment.trim()}`);
  }
  if (booking.visitCount > 0) {
    lines.push(`Посетил занятий: ${booking.visitCount}`);
  }
  lines.push(`Открыть заявку: ${booking.adminUrl}`);
  return {
    subject: `Новая заявка #${booking.id}`,
    text: lines.join("\n"),
    html: htmlFromLines(lines),
  };
}
