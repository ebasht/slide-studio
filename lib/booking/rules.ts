import { sessionsOverlap } from "./time";
import type { BookingStatus, SessionSlot } from "./types";

const OCCUPYING: BookingStatus[] = ["pending", "confirmed"];

export function occupyingStatuses() {
  return OCCUPYING;
}

export function occupiedSeatCount(bookings: { status: BookingStatus }[]) {
  return bookings.filter((booking) => OCCUPYING.includes(booking.status)).length;
}

export function remainingSeats(capacity: number, bookings: { status: BookingStatus }[]) {
  return Math.max(0, capacity - occupiedSeatCount(bookings));
}

export function sessionIsFull(capacity: number, bookings: { status: BookingStatus }[]) {
  return remainingSeats(capacity, bookings) === 0;
}

export function canEditSession(bookings: { status: BookingStatus }[]) {
  return occupiedSeatCount(bookings) === 0;
}

export function carIsTaken({
  carId,
  target,
  sessions,
  bookings,
}: {
  carId: number;
  target: SessionSlot;
  sessions: SessionSlot[];
  bookings: { sessionId: number; fleetCarId: number | null; status: BookingStatus }[];
}) {
  const sessionById = new Map(sessions.map((session) => [session.id, session]));
  return bookings.some((booking) => {
    if (booking.fleetCarId !== carId || !OCCUPYING.includes(booking.status)) return false;
    const session = sessionById.get(booking.sessionId);
    if (!session || session.status !== "open") return false;
    return session.id === target.id || sessionsOverlap(session, target);
  });
}
