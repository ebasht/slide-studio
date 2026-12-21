"use client";

import { openCookieSettings } from "@/lib/cookie-consent";

export function CookieSettingsButton() {
  return (
    <button className="footer-cookie" type="button" onClick={openCookieSettings}>
      Настройки cookie
    </button>
  );
}
