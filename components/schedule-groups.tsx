import { BookButton } from "@/components/booking";
import {
  formatDayNumber,
  formatTimeRange,
  formatWeekday,
  groupPublicSessionsByMonth,
  polygonDescription,
  venueLabel,
} from "@/lib/content";
import type { PublicSession } from "@/lib/booking/sessions";

export function ScheduleGroups({
  compact = false,
  sessions,
  showVenue = true,
}: {
  compact?: boolean;
  sessions: PublicSession[];
  showVenue?: boolean;
}) {
  const months = groupPublicSessionsByMonth(sessions);

  if (months.length === 0) {
    return <p className="schedule-empty">В этом периоде открытых занятий нет.</p>;
  }

  return (
    <div className={compact ? "schedule-months schedule-months-compact" : "schedule-months"}>
      {months.map((month) => (
        <section className="schedule-month" key={month.key} aria-labelledby={`schedule-month-${month.key}`}>
          <h3 id={`schedule-month-${month.key}`}>{month.heading}</h3>
          <ul className="schedule-list">
            {month.sessions.map((session) => {
              const venue = venueLabel(session.venue);
              const weekday = formatWeekday(session.date);
              const day = formatDayNumber(session.date);
              const time = formatTimeRange(session.startTime, session.endTime);
              const description = polygonDescription(session.venue);
              return (
                <li key={session.id}>
                  <div className="schedule-date">
                    <p className="schedule-weekday">{weekday}</p>
                    <p className="schedule-day">{day}</p>
                  </div>
                  <div className="schedule-meta">
                    {showVenue ? <p className="schedule-venue">{venue}</p> : null}
                    <p className="schedule-time">{time}</p>
                    {description ? <p className="schedule-session">{description}</p> : null}
                  </div>
                  {session.isFull ? (
                    <p className="schedule-full">мест нет</p>
                  ) : (
                    <BookButton
                      className="button button-accent"
                      sessionId={session.id}
                      ariaLabel={`Записаться: ${venue}, ${weekday} ${day}, ${time}`}
                    >
                      Записаться
                    </BookButton>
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
