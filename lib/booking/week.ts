export function moscowToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function addMonths(isoDate: string, months: number) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0)).getUTCDate();
  shifted.setUTCDate(Math.min(day, lastDay));
  return shifted.toISOString().slice(0, 10);
}

export function resolveScheduleMonthOffset(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  const offset = Number(raw);
  if (!Number.isInteger(offset) || offset < 0) return 0;
  return Math.min(offset, 24);
}

export function resolveScheduleVenue(value: string | string[] | undefined): "dmitrov" | "dzerzhinsky" {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "dzerzhinsky" ? "dzerzhinsky" : "dmitrov";
}

export function schedulePageHref(
  path: "/" | "/schedule" | "/admin/schedule",
  { month = 0, venue }: { month?: number; venue: "dmitrov" | "dzerzhinsky" },
) {
  const params = new URLSearchParams();
  if (month > 0) params.set("month", String(month));
  if (venue !== "dmitrov") params.set("venue", venue);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export function publicScheduleRange(monthOffset = 0, now = new Date()) {
  const today = moscowToday(now);
  const from = monthOffset === 0 ? today : addDays(addMonths(today, monthOffset), 1);
  const to = addMonths(today, monthOffset + 1);
  return { from, to };
}

export function weekStartMonday(isoDate: string) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const day = date.getUTCDay();
  const diff = day === 0 ? 6 : day - 1;
  date.setUTCDate(date.getUTCDate() - diff);
  return date.toISOString().slice(0, 10);
}

export function isIsoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function resolveWeekStart(week: string | undefined, now = new Date()) {
  if (week && isIsoDate(week)) {
    return weekStartMonday(week);
  }
  return weekStartMonday(moscowToday(now));
}
