import Image from "next/image";
import Link from "next/link";
import { BookButton } from "@/components/booking";
import { Arrow } from "@/components/arrow";
import { CookieSettingsButton } from "@/components/cookie-settings-button";
import { TelegramContactLink } from "@/components/telegram-contact";

export function SiteFooter() {
  return (
    <footer className="footer" id="contacts">
      <div className="shell footer-inner">
        <div>
          <Link className="site-logo" href="/" aria-label="Slide Studio — главная">
            <Image src="/brand.png" width={422} height={112} alt="Slide Studio" />
          </Link>
          <p>Школа контраварийного вождения</p>
          <a className="contact-link" href="mailto:slide.studio8@gmail.com">
            slide.studio8@gmail.com
          </a>
          <TelegramContactLink variant="footer" />
          <CookieSettingsButton />
        </div>
        <div>
          <h2>Площадки</h2>
          <p>
            <a href="#dmitrov">Дмитровский автополигон</a>
          </p>
          <p>
            <a href="#dzerzhinsky">Автодром в Дзержинском</a>
          </p>
        </div>
        <BookButton className="button button-accent">
          Записаться на занятие <Arrow />
        </BookButton>
      </div>
    </footer>
  );
}
