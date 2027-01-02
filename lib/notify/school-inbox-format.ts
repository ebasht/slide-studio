import { formatRuPhoneInput } from "@/lib/booking/contact-format";

export type SchoolInboxAuthor = {
  firstName?: string | null;
  lastName?: string | null;
  username?: string | null;
  phone?: string | null;
};

function authorName(author: SchoolInboxAuthor) {
  const name = [author.firstName, author.lastName]
    .map((part) => String(part ?? "").trim())
    .filter(Boolean)
    .join(" ");
  return name || "Клиент";
}

function authorUsername(author: SchoolInboxAuthor) {
  const username = String(author.username ?? "")
    .trim()
    .replace(/^@/, "");
  return username ? `@${username}` : "";
}

export function schoolInboxStaffText(author: SchoolInboxAuthor, text?: string | null) {
  const lines = ["Сообщение клиента", `Имя: ${authorName(author)}`];
  const username = authorUsername(author);
  if (username) lines.push(`Ник: ${username}`);
  const phone = formatRuPhoneInput(String(author.phone ?? ""));
  if (phone) lines.push(`Телефон: ${phone}`);
  const body = String(text ?? "").trim();
  if (body) lines.push("", body);
  return lines.join("\n");
}
