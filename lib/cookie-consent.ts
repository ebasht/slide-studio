export const COOKIE_CONSENT_KEY = "ss_cookie_consent";
export const COOKIE_SETTINGS_EVENT = "ss-open-cookie-settings";

export type CookieConsent = {
  necessary: true;
  analytics: boolean;
};

export function readCookieConsent(): CookieConsent | null {
  try {
    const raw = window.localStorage.getItem(COOKIE_CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsent>;
    if (typeof parsed.analytics !== "boolean") return null;
    return { necessary: true, analytics: parsed.analytics };
  } catch {
    return null;
  }
}

export function writeCookieConsent(analytics: boolean) {
  const value: CookieConsent = { necessary: true, analytics };
  window.localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(value));
  window.dispatchEvent(new Event("ss-cookie-consent-changed"));
}

export function openCookieSettings() {
  window.dispatchEvent(new Event(COOKIE_SETTINGS_EVENT));
}
