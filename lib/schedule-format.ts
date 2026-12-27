import type { Venue } from "@/lib/booking/types";
import { DEFAULT_WINTER_DESCRIPTION } from "@/lib/winter-defaults";

export type PublicSessionMonth<T extends { date: string }> = {
  key: string;
  heading: string;
  sessions: T[];
};

export const VENUE_LABEL: Record<Venue, string> = {
  dmitrov: "Полигон",
  dzerzhinsky: "Дзержинский",
};

const dayMonth = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

const weekdayLong = new Intl.DateTimeFormat("ru-RU", {
  weekday: "long",
  timeZone: "UTC",
});

const monthLong = new Intl.DateTimeFormat("ru-RU", {
  month: "long",
  timeZone: "UTC",
});

function utcDate(date: string) {
  return new Date(`${date}T00:00:00Z`);
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function formatDayMonth(date: string) {
  return dayMonth.format(utcDate(date));
}

export function formatWeekday(date: string) {
  return capitalize(weekdayLong.format(utcDate(date)));
}

export function formatDayNumber(date: string) {
  return String(Number(date.slice(8, 10)));
}

export function formatMonthHeading(date: string) {
  return `${capitalize(monthLong.format(utcDate(date)))} ${date.slice(0, 4)}`;
}

export function formatTimeRange(startTime: string, endTime: string) {
  return `${startTime}–${endTime}`;
}

export function venueLabel(venue: Venue) {
  return VENUE_LABEL[venue];
}

export function polygonDescription(venue: Venue) {
  return venue === "dmitrov" ? DEFAULT_WINTER_DESCRIPTION : undefined;
}

export function groupPublicSessionsByMonth<T extends { date: string }>(
  sessions: T[],
): PublicSessionMonth<T>[] {
  const groups: PublicSessionMonth<T>[] = [];
  for (const session of sessions) {
    const key = session.date.slice(0, 7);
    const last = groups[groups.length - 1];
    if (!last || last.key !== key) {
      groups.push({
        key,
        heading: formatMonthHeading(session.date),
        sessions: [session],
      });
    } else {
      last.sessions.push(session);
    }
  }
  return groups;
}
