"use client";

import Link from "next/link";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import {
  COOKIE_SETTINGS_EVENT,
  readCookieConsent,
  writeCookieConsent,
} from "@/lib/cookie-consent";

function subscribeCookieConsent(onStoreChange: () => void) {
  window.addEventListener("ss-cookie-consent-changed", onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener("ss-cookie-consent-changed", onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function getCookieConsentSnapshot() {
  const saved = readCookieConsent();
  return saved ? JSON.stringify(saved) : "";
}

function getCookieConsentServerSnapshot() {
  return null;
}

export function CookieBanner() {
  const titleId = useId();
  const analyticsId = useId();
  const consentJson = useSyncExternalStore(
    subscribeCookieConsent,
    getCookieConsentSnapshot,
    getCookieConsentServerSnapshot,
  );
  const ready = consentJson !== null;
  const saved = consentJson ? (JSON.parse(consentJson) as { analytics: boolean }) : null;
  const [settings, setSettings] = useState(false);
  const [settingsForced, setSettingsForced] = useState(false);
  const [analytics, setAnalytics] = useState(false);

  useEffect(() => {
    function onOpenSettings() {
      const current = readCookieConsent();
      setAnalytics(current?.analytics ?? false);
      setSettings(true);
      setSettingsForced(true);
    }

    window.addEventListener(COOKIE_SETTINGS_EVENT, onOpenSettings);
    return () => window.removeEventListener(COOKIE_SETTINGS_EVENT, onOpenSettings);
  }, []);

  function save(nextAnalytics: boolean) {
    writeCookieConsent(nextAnalytics);
    setAnalytics(nextAnalytics);
    setSettings(false);
    setSettingsForced(false);
  }

  if (!ready || (saved && !settingsForced)) return null;

  return (
    <div className="cookie-banner" role="dialog" aria-modal="false" aria-labelledby={titleId}>
      <div className="shell cookie-banner-inner">
        <div className="cookie-banner-copy">
          <h2 id={titleId}>Использование cookie</h2>
          <p>
            Используем cookie для работы сайта и анализа посещаемости. Вы можете изменить настройки в
            любое время.{" "}
            <Link href="/cookies">Подробнее.</Link>
          </p>
        </div>

        {settings ? (
          <div className="cookie-settings">
            <label className="cookie-option">
              <input type="checkbox" checked disabled />
              <span>
                <strong>Необходимые</strong>
                Нужны для работы сайта и сохранения вашего выбора.
              </span>
            </label>
            <label className="cookie-option" htmlFor={analyticsId}>
              <input
                id={analyticsId}
                type="checkbox"
                checked={analytics}
                onChange={(event) => setAnalytics(event.target.checked)}
              />
              <span>
                <strong>Аналитика</strong>
                Помогают понять, как посетители пользуются сайтом.
              </span>
            </label>
            <div className="cookie-banner-actions">
              <button className="cookie-accept" type="button" onClick={() => save(true)}>
                Принять все
              </button>
              <button className="cookie-necessary" type="button" onClick={() => save(analytics)}>
                Сохранить настройки
              </button>
            </div>
          </div>
        ) : (
          <div className="cookie-banner-actions">
            <button className="cookie-accept" type="button" onClick={() => save(true)}>
              Принять все
            </button>
            <button className="cookie-necessary" type="button" onClick={() => save(false)}>
              Только необходимые
            </button>
            <button className="cookie-settings-link" type="button" onClick={() => setSettings(true)}>
              Настроить cookie
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
