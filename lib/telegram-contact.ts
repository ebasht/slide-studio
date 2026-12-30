export type TelegramContact = {
  href: string;
  label: string;
  nick: string | null;
};

const LINK_PREFIX = /^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\//i;
const NICK = /^[a-z][a-z0-9_]{3,31}$/i;
const PRIVATE_LINK = /^\+[a-z0-9_-]+$/i;

// Public Telegram contact for the site header and footer.
export function parseTelegramContact(value: string | null | undefined): TelegramContact | null {
  const raw = String(value ?? "").trim();
  const isLink = LINK_PREFIX.test(raw);
  const target = isLink ? raw.replace(LINK_PREFIX, "").replace(/\/+$/, "") : raw.replace(/^@/, "");

  if (NICK.test(target)) {
    return { href: `https://t.me/${target}`, label: `Telegram: @${target}`, nick: target };
  }
  if (isLink && PRIVATE_LINK.test(target)) {
    return { href: `https://t.me/${target}`, label: "Telegram", nick: null };
  }
  return null;
}

export function getTelegramContact() {
  return parseTelegramContact(process.env.TELEGRAM_CONTACT);
}
