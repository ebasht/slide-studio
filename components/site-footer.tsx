import Image from "next/image";
import Link from "next/link";
import { BookButton } from "@/components/booking";
import { Arrow } from "@/components/arrow";
import { EmailIcon, YouTubeIcon } from "@/components/contact-icons";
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
          <div className="footer-contacts">
            <TelegramContactLink variant="footer" />
            <a className="contact-link" href="mailto:slide.studio8@gmail.com">
              <EmailIcon />
              <span className="visually-hidden">E-mail: </span>
              <span>slide.studio8@gmail.com</span>
            </a>
            <a
              className="contact-link"
              href="https://www.youtube.com/channel/UCJasfcmv0skjRqfJN_0OKEA"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Владимир Мельников — канал на YouTube"
            >
              <YouTubeIcon />
              <span>Владимир Мельников</span>
            </a>
          </div>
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
