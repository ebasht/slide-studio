import { Suspense } from "react";
import { io } from "next/cache";
import { TelegramIcon } from "@/components/contact-icons";
import { getTelegramContact } from "@/lib/telegram-contact";

type Variant = "header" | "footer";

export function TelegramContactLink({ variant }: { variant: Variant }) {
  return (
    <Suspense fallback={null}>
      <TelegramContactFromEnv variant={variant} />
    </Suspense>
  );
}

async function TelegramContactFromEnv({ variant }: { variant: Variant }) {
  // The Docker image is built without .env, so read the value per request.
  await io();
  const contact = getTelegramContact();
  if (!contact) return null;

  const isHeader = variant === "header";

  return (
    <a
      className={isHeader ? "header-contact" : "contact-link"}
      href={contact.href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={contact.nick ? `Telegram @${contact.nick}` : "Telegram Slide Studio"}
      title={isHeader && contact.nick ? `@${contact.nick}` : undefined}
    >
      <TelegramIcon />
      <span>{contact.nick ? `@${contact.nick}` : "Telegram"}</span>
    </a>
  );
}
