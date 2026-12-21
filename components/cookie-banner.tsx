"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import {
  COOKIE_SETTINGS_EVENT,
  readCookieConsent,
  writeCookieConsent,
} from "@/lib/cookie-consent";

export function CookieBanner() {
  const titleId = useId();
  const analyticsId = useId();
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [analytics, setAnalytics] = useState(false);

  useEffect(() => {
    const saved = readCookieConsent();
    setOpen(!saved);
    setAnalytics(saved?.analytics ?? false);
    setReady(true);

    function onOpenSettings() {
      const current = readCookieConsent();
      setAnalytics(current?.analytics ?? false);
      setSettings(true);
      setOpen(true);
    }

    window.addEventListener(COOKIE_SETTINGS_EVENT, onOpenSettings);
    return () => window.removeEventListener(COOKIE_SETTINGS_EVENT, onOpenSettings);
  }, []);

  function save(nextAnalytics: boolean) {
    writeCookieConsent(nextAnalytics);
    setAnalytics(nextAnalytics);
    setSettings(false);
    setOpen(false);
  }

  if (!ready || !open) return null;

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
