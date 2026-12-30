import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { BookButton } from "@/components/booking";
import { SiteNav } from "@/components/site-nav";
import { TelegramContactLink } from "@/components/telegram-contact";
import { Arrow } from "@/components/arrow";
import { EmailIcon } from "@/components/contact-icons";

export function SiteHeader() {
  return (
    <header className="header">
      <div className="header-top">
        <div className="shell header-contacts">
          <TelegramContactLink variant="header" />
          <a className="header-contact" href="mailto:slide.studio8@gmail.com">
            <EmailIcon />
            <span className="visually-hidden">E-mail: </span>
            <span>slide.studio8@gmail.com</span>
          </a>
        </div>
      </div>
      <div className="shell header-inner">
        <Link className="site-logo" href="/" aria-label="Slide Studio — главная">
          <Image src="/brand.png" width={422} height={112} alt="Slide Studio" />
        </Link>
        <Suspense fallback={<nav aria-label="Главная навигация" />}>
          <SiteNav />
        </Suspense>
        <BookButton className="button button-accent">
          Записаться <Arrow />
        </BookButton>
      </div>
    </header>
  );
}
