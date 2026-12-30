import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canEditSession,
  carIsTaken,
  isPublicBookingVenue,
  occupiedSeatCount,
  remainingSeats,
  sessionIsFull,
} from "./rules.ts";
import type { SessionSlot } from "./types.ts";

test("only confirmed bookings occupy seats", () => {
  assert.equal(
    occupiedSeatCount([
      { status: "pending" },
      { status: "confirmed" },
      { status: "rejected" },
      { status: "cancelled" },
    ]),
    1,
  );
});

test("full session has zero remaining seats", () => {
  const bookings = Array.from({ length: 3 }, () => ({ status: "confirmed" as const }));
  assert.equal(remainingSeats(3, bookings), 0);
  assert.equal(sessionIsFull(3, bookings), true);
});

test("pending bookings leave every seat free", () => {
  const bookings = Array.from({ length: 3 }, () => ({ status: "pending" as const }));
  assert.equal(remainingSeats(3, bookings), 3);
  assert.equal(sessionIsFull(3, bookings), false);
});

test("session with pending or confirmed bookings cannot be edited", () => {
  assert.equal(canEditSession([{ status: "cancelled" }]), true);
  assert.equal(canEditSession([{ status: "pending" }]), false);
  assert.equal(canEditSession([{ status: "confirmed" }]), false);
});

test("rental car is taken on an overlapping session", () => {
  const sessions: SessionSlot[] = [
    { id: 1, venue: "dmitrov", date: "2027-01-17", startTime: "10:00", endTime: "15:00", capacity: 9, status: "open" },
    { id: 2, venue: "dzerzhinsky", date: "2027-01-17", startTime: "14:00", endTime: "16:00", capacity: 3, status: "open" },
    { id: 3, venue: "dzerzhinsky", date: "2027-01-17", startTime: "21:00", endTime: "23:00", capacity: 3, status: "open" },
  ];
  const bookings = [{ sessionId: 1, fleetCarId: 7, status: "confirmed" as const }];
  assert.equal(carIsTaken({ carId: 7, target: sessions[1], sessions, bookings }), true);
  assert.equal(carIsTaken({ carId: 7, target: sessions[2], sessions, bookings }), false);

  const pending = [{ sessionId: 1, fleetCarId: 7, status: "pending" as const }];
  assert.equal(carIsTaken({ carId: 7, target: sessions[1], sessions, bookings: pending }), false);
});

test("site booking is open only for dmitrov", () => {
  assert.equal(isPublicBookingVenue("dmitrov"), true);
  assert.equal(isPublicBookingVenue("dzerzhinsky"), false);
});
