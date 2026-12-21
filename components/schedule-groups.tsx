import Link from "next/link";
import { BookButton } from "@/components/booking";
import type { WinterDate } from "@/lib/content";

export function ScheduleGroups({
  compact = false,
  dates,
}: {
  compact?: boolean;
  dates: WinterDate[];
}) {
  return (
    <>
      <div className="schedule-grid">
        <article className="schedule-group">
          <header>
            <h3>Дмитровский автополигон</h3>
            <p>Зимняя программа · групповые занятия</p>
          </header>
          <ul className="schedule-list">
            {dates.map((item) => (
              <li key={item.id}>
                <div>
                  <p className="schedule-time">{item.label}</p>
                  <p className="schedule-session">
                    <Link href="/programs/winter">{item.description}</Link>
                  </p>
                </div>
                <BookButton className="button button-accent" date={item.label} ariaLabel={`Записаться на ${item.label}`}>
                  Записаться
                </BookButton>
              </li>
            ))}
          </ul>
          {compact ? null : (
            <a className="text-link schedule-map" href="#dmitrov">
              Площадка на карте ↗
            </a>
          )}
        </article>
        <article className="schedule-group">
          <header>
            <h3>Автодром в Дзержинском</h3>
            <p>Индивидуальные занятия</p>
          </header>
          <ul className="schedule-list">
            <li>
              <div>
                <p className="schedule-time">Вт и чт, с 21:00</p>
                <p className="schedule-session">
                  <Link href="/programs/safety">Контраварийное вождение</Link> · 120 мин
                </p>
              </div>
              <BookButton className="button button-accent" ariaLabel="Записаться на контраварийное вождение">
                Записаться
              </BookButton>
            </li>
          </ul>
          {compact ? null : (
            <a className="text-link schedule-map" href="#dzerzhinsky">
              Площадка на карте ↗
            </a>
          )}
        </article>
      </div>
      <p className="schedule-note">
        Даты и наличие мест уточняйте при записи.{" "}
        <a href="https://slide-studio.ru/schedule">Расписание на сайте школы</a>
      </p>
    </>
  );
}
