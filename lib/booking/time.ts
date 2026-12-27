import type { Venue } from "./types";

function minutes(time: string) {
  const [hours, mins] = time.split(":").map(Number);
  return hours * 60 + mins;
}

export function sessionsOverlap(
  a: { date: string; startTime: string; endTime: string },
  b: { date: string; startTime: string; endTime: string },
) {
  if (a.date !== b.date) return false;
  return minutes(a.startTime) < minutes(b.endTime) && minutes(b.startTime) < minutes(a.endTime);
}

export function sessionHasEnded(
  session: { date: string; endTime: string },
  now = new Date(),
) {
  const end = new Date(`${session.date}T${session.endTime}:00+03:00`);
  return now.getTime() >= end.getTime();
}

export function defaultTimes(venue: Venue) {
  return venue === "dmitrov"
    ? { startTime: "10:00", endTime: "15:00" }
    : { startTime: "21:00", endTime: "23:00" };
}

export function defaultCapacity(venue: Venue) {
  return venue === "dmitrov" ? 9 : 3;
}
