"use server";

import { revalidatePath } from "next/cache";
import { createSiteBooking } from "@/lib/booking/bookings";
import { listFreeCarsForSession, type FleetCar } from "@/lib/booking/fleet";
import { holdSeat, releaseSeatHold, type SeatHoldResult } from "@/lib/booking/holds";
import { listOpenPublicSessions, type BookingSessionOption } from "@/lib/booking/sessions";
import { notifyBookingEvent } from "@/lib/notify/dispatch";

function readText(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function readConsent(formData: FormData) {
  const value = formData.get("consent");
  if (value == null) return false;
  const normalized = String(value).trim().toLowerCase();
  return normalized === "on" || normalized === "true" || normalized === "1" || normalized === "yes";
}

function readOptionalId(formData: FormData, key: string) {
  const raw = readText(formData, key);
  if (!raw) return null;
  const id = Number(raw);
  return Number.isInteger(id) ? id : null;
}

export async function submitBookingAction(
  formData: FormData,
): Promise<{ error?: string; bookingId?: number }> {
  if (!readConsent(formData)) {
    return { error: "Нужно согласие на обработку персональных данных" };
  }

  const sessionId = Number(readText(formData, "sessionId") || readText(formData, "session"));
  const fleetCarId = readOptionalId(formData, "fleetCarId");
  const result = await createSiteBooking({
    sessionId,
    fullName: readText(formData, "fullName"),
    phone: readText(formData, "phone"),
    email: readText(formData, "email"),
    telegramNick: readText(formData, "telegramNick") || null,
    carMode: readText(formData, "carMode"),
    ownMake: readText(formData, "ownCar") || readText(formData, "ownMake") || null,
    ownModel: readText(formData, "ownModel") || null,
    ownPlate: readText(formData, "ownPlate") || null,
    fleetCarId,
    comment: readText(formData, "comment") || null,
    consent: true,
    holdToken: readText(formData, "holdToken") || null,
  });

  if ("error" in result) {
    return { error: result.error };
  }

  await notifyBookingEvent(result.bookingId, "received");
  revalidatePath("/");
  revalidatePath("/schedule");
  revalidatePath("/booking");
  return { bookingId: result.bookingId };
}

export async function submitBookingFormAction(
  _prev: { error?: string; bookingId?: number },
  formData: FormData,
): Promise<{ error?: string; bookingId?: number }> {
  return submitBookingAction(formData);
}

export async function listFreeCarsAction(sessionId: number): Promise<FleetCar[]> {
  return listFreeCarsForSession(sessionId);
}

export async function holdSeatAction(sessionId: number, token: string): Promise<SeatHoldResult> {
  const result = await holdSeat(sessionId, token);
  if (!("error" in result)) {
    revalidatePath("/");
    revalidatePath("/schedule");
  }
  return result;
}

export async function releaseSeatHoldAction(holdId: number) {
  await releaseSeatHold(holdId);
  revalidatePath("/");
  revalidatePath("/schedule");
}

export async function listBookingSessionsAction(holdToken?: string | null): Promise<BookingSessionOption[]> {
  const sessions = await listOpenPublicSessions(undefined, holdToken);
  return sessions.map((session) => ({
    id: session.id,
    venue: session.venue,
    date: session.date,
    startTime: session.startTime,
    endTime: session.endTime,
    isFull: session.isFull,
  }));
}
