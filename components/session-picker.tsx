"use client";

import {
  formatDayNumber,
  formatTimeRange,
  formatWeekday,
  groupPublicSessionsByMonth,
  polygonDescription,
  venueLabel,
} from "@/lib/schedule-format";
import type { BookingSessionOption } from "@/lib/booking/sessions";

export function SessionPicker({
  sessions,
  selectedId,
  onSelect,
  onClose,
}: {
  sessions: BookingSessionOption[];
  selectedId: number | null;
  onSelect: (sessionId: number) => void;
  onClose?: () => void;
}) {
  const months = groupPublicSessionsByMonth(sessions);

  if (months.length === 0) {
    return <p className="schedule-empty">Пока нет открытых занятий.</p>;
  }

  return (
    <div className="schedule-months booking-picker">
      {onClose ? (
        <div className="booking-picker-toolbar">
          <button type="button" className="button button-quiet booking-change" onClick={onClose}>
            Оставить текущее занятие
          </button>
        </div>
      ) : null}
      {months.map((month) => (
        <section className="schedule-month" key={month.key} aria-labelledby={`booking-month-${month.key}`}>
          <h3 id={`booking-month-${month.key}`}>{month.heading}</h3>
          <ul className="schedule-list">
            {month.sessions.map((session) => {
              const venue = venueLabel(session.venue);
              const weekday = formatWeekday(session.date);
              const day = formatDayNumber(session.date);
              const time = formatTimeRange(session.startTime, session.endTime);
              const description = polygonDescription(session.venue);
              const selected = session.id === selectedId;
              return (
                <li key={session.id}>
                  <div className="schedule-date">
                    <p className="schedule-weekday">{weekday}</p>
                    <p className="schedule-day">{day}</p>
                  </div>
                  <div className="schedule-meta">
                    <p className="schedule-venue">{venue}</p>
                    <p className="schedule-time">{time}</p>
                    {description ? <p className="schedule-session">{description}</p> : null}
                  </div>
                  {session.isFull ? (
                    <p className="schedule-full">мест нет</p>
                  ) : (
                    <button
                      type="button"
                      className={selected ? "button button-accent" : "button button-quiet booking-pick"}
                      aria-pressed={selected}
                      aria-label={`Выбрать занятие: ${venue}, ${weekday} ${day}, ${time}`}
                      onClick={() => onSelect(session.id)}
                    >
                      {selected ? "Выбрано" : "Выбрать"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
