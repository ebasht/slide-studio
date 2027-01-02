import { formatRuPhoneInput } from "@/lib/booking/contact-format";

export type SchoolInboxAuthor = {
  firstName?: string | null;
  lastName?: string | null;
  username?: string | null;
  phone?: string | null;
};

export function schoolInboxAuthorLine(author: SchoolInboxAuthor) {
  const name = [author.firstName, author.lastName]
    .map((part) => String(part ?? "").trim())
    .filter(Boolean)
    .join(" ");
  const parts = [name || "Клиент"];
  const username = String(author.username ?? "")
    .trim()
    .replace(/^@/, "");
  if (username) parts.push(`@${username}`);
  const phone = formatRuPhoneInput(String(author.phone ?? ""));
  if (phone) parts.push(phone);
  return parts.join(" · ");
}

export function schoolInboxStaffText(authorLine: string, text?: string | null) {
  const body = String(text ?? "").trim();
  return body ? `${authorLine}\n${body}` : authorLine;
}
