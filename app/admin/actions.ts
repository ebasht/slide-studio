"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  ADMIN_COOKIE,
  createSessionValue,
  credentialsMatch,
  requireAdmin,
  sessionCookieOptions,
} from "@/lib/auth";
import { ensureDb } from "@/lib/db";
import {
  approveBooking,
  cancelBooking,
  changeBookingCar,
  createAdminBooking,
  rejectBooking,
  transferBooking,
  updateBookingDetails,
} from "@/lib/booking/bookings";
import {
  createFleetCar,
  deleteFleetCar,
  listFreeCarsForSession,
  setFleetCarRentable,
  type FleetCar,
} from "@/lib/booking/fleet";
import {
  cancelSession,
  createSession,
  updateSession,
  type SessionInput,
} from "@/lib/booking/sessions";
import { createStudent } from "@/lib/booking/students";
import type { BookingStatus, Venue } from "@/lib/booking/types";
import { notifyBookingEvent, retryFailedNotifications } from "@/lib/notify/dispatch";
import { DEFAULT_WINTER_DESCRIPTION } from "@/lib/winter-defaults";

export type ActionState = { error?: string };

function refreshPublic() {
  revalidatePath("/");
  revalidatePath("/schedule");
  revalidatePath("/booking");
  revalidatePath("/admin");
  revalidatePath("/admin/schedule");
  revalidatePath("/admin/bookings");
  revalidatePath("/admin/students");
  revalidatePath("/admin/fleet");
}

function refreshAdminBookings() {
  refreshPublic();
}

function readId(formData: FormData, key = "id") {
  const raw = formData.get(key);
  const id = Number(raw);
  if (raw == null || String(raw).trim() === "" || !Number.isInteger(id) || id <= 0) {
    return null;
  }
  return id;
}

function readOptionalId(formData: FormData, key: string) {
  const raw = readText(formData, key);
  if (!raw) return null;
  const id = Number(raw);
  return Number.isInteger(id) ? id : null;
}

function readText(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function isIsoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function readVenue(formData: FormData): Venue | null {
  const venue = readText(formData, "venue");
  if (venue === "dmitrov" || venue === "dzerzhinsky") return venue;
  return null;
}

async function bookingStatus(id: number): Promise<BookingStatus | null> {
  const db = await ensureDb();
  const result = await db.query<{ status: BookingStatus }>(
    "SELECT status FROM bookings WHERE id = $1",
    [id],
  );
  return result.rows[0]?.status ?? null;
}

async function bookingSessionId(id: number): Promise<number | null> {
  const db = await ensureDb();
  const result = await db.query<{ session_id: number }>(
    "SELECT session_id FROM bookings WHERE id = $1",
    [id],
  );
  return result.rows[0]?.session_id ?? null;
}

function readSessionInput(formData: FormData): SessionInput | { error: string } {
  const venue = readVenue(formData);
  const date = readText(formData, "date");
  const startTime = readText(formData, "startTime");
  const endTime = readText(formData, "endTime");
  const capacity = Number(readText(formData, "capacity"));
  if (!venue) return { error: "Укажите площадку" };
  return { venue, date, startTime, endTime, capacity };
}

export async function loginAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = readText(formData, "user");
  const password = String(formData.get("password") ?? "");
  if (!credentialsMatch(user, password)) {
    return { error: "Неверный логин или пароль" };
  }
  const store = await cookies();
  store.set(ADMIN_COOKIE, createSessionValue(user), sessionCookieOptions());
  redirect("/admin");
}

export async function logoutAction() {
  const store = await cookies();
  store.delete(ADMIN_COOKIE);
  redirect("/admin/login");
}

export async function createSessionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const input = readSessionInput(formData);
  if ("error" in input) return input;
  const result = await createSession(input);
  if (result.error) return result;
  refreshPublic();
  return {};
}

export async function updateSessionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = Number(formData.get("id"));
  const input = readSessionInput(formData);
  if ("error" in input) return input;
  const result = await updateSession({ ...input, id });
  if (result.error) return result;
  refreshPublic();
  return {};
}

export async function cancelSessionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const rawId = formData.get("id");
  const id = Number(rawId);
  if (rawId == null || String(rawId).trim() === "" || !Number.isInteger(id)) {
    return { error: "Занятие не найдено" };
  }
  const result = await cancelSession(id);
  if (result.error) return { error: result.error };
  for (const bookingId of result.cancelledBookingIds) {
    await notifyBookingEvent(bookingId, "cancelled");
  }
  refreshPublic();
  return {};
}

export async function createWinterDateAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const date = readText(formData, "date");
  const description = readText(formData, "description") || DEFAULT_WINTER_DESCRIPTION;
  if (!isIsoDate(date)) {
    return { error: "Укажите дату занятия" };
  }
  const db = await ensureDb();
  try {
    await db.query("INSERT INTO winter_dates (date, description) VALUES ($1, $2)", [
      date,
      description,
    ]);
  } catch {
    return { error: "Такая дата уже есть" };
  }
  refreshPublic();
  return {};
}

export async function updateWinterDateAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = Number(formData.get("id"));
  const date = readText(formData, "date");
  const description = readText(formData, "description") || DEFAULT_WINTER_DESCRIPTION;
  if (!Number.isInteger(id) || !isIsoDate(date)) {
    return { error: "Укажите дату занятия" };
  }
  const db = await ensureDb();
  try {
    await db.query("UPDATE winter_dates SET date = $1, description = $2 WHERE id = $3", [
      date,
      description,
      id,
    ]);
  } catch {
    return { error: "Такая дата уже есть" };
  }
  refreshPublic();
  return {};
}

export async function deleteWinterDateAction(formData: FormData) {
  await requireAdmin();
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) {
    return;
  }
  const db = await ensureDb();
  await db.query("DELETE FROM winter_dates WHERE id = $1", [id]);
  refreshPublic();
}

export async function approveBookingAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = readId(formData);
  if (!id) return { error: "Заявка не найдена" };
  const previous = await bookingStatus(id);
  const result = await approveBooking(id);
  if (result.error) return { error: result.error };
  if (previous !== "confirmed") {
    await notifyBookingEvent(id, "approved");
  }
  refreshAdminBookings();
  return {};
}

export async function rejectBookingAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = readId(formData);
  if (!id) return { error: "Заявка не найдена" };
  const previous = await bookingStatus(id);
  const result = await rejectBooking(id, readText(formData, "rejectReason"));
  if (result.error) return { error: result.error };
  if (previous !== "rejected") {
    await notifyBookingEvent(id, "rejected");
  }
  refreshAdminBookings();
  return {};
}

export async function cancelBookingAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = readId(formData);
  if (!id) return { error: "Заявка не найдена" };
  const previous = await bookingStatus(id);
  const result = await cancelBooking(id, readText(formData, "cancelReason"));
  if (result.error) return { error: result.error };
  if (previous !== "cancelled") {
    await notifyBookingEvent(id, "cancelled");
  }
  refreshAdminBookings();
  return {};
}

export async function transferBookingAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = readId(formData);
  const sessionId = readId(formData, "sessionId");
  if (!id) return { error: "Заявка не найдена" };
  if (!sessionId) return { error: "Укажите занятие" };
  const previousSessionId = await bookingSessionId(id);
  const result = await transferBooking(id, sessionId);
  if (result.error) return { error: result.error };
  if (previousSessionId !== sessionId) {
    await notifyBookingEvent(id, "transferred");
  }
  refreshAdminBookings();
  return {};
}

export async function changeBookingCarAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = readId(formData);
  if (!id) return { error: "Заявка не найдена" };
  const result = await changeBookingCar(id, {
    carMode: readText(formData, "carMode"),
    ownMake: readText(formData, "ownMake") || null,
    ownModel: readText(formData, "ownModel") || null,
    ownPlate: readText(formData, "ownPlate") || null,
    fleetCarId: readOptionalId(formData, "fleetCarId"),
  });
  if (result.error) return { error: result.error };
  await notifyBookingEvent(id, "car_changed");
  refreshAdminBookings();
  return {};
}

export async function updateBookingDetailsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = readId(formData);
  if (!id) return { error: "Заявка не найдена" };
  const result = await updateBookingDetails(id, {
    fullName: readText(formData, "fullName"),
    phone: readText(formData, "phone"),
    email: readText(formData, "email"),
    telegramNick: readText(formData, "telegramNick") || null,
    comment: readText(formData, "comment") || null,
  });
  if (result.error) return { error: result.error };
  refreshAdminBookings();
  return {};
}

export async function createAdminBookingAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const sessionId = readId(formData, "sessionId");
  if (!sessionId) return { error: "Укажите занятие" };
  const result = await createAdminBooking({
    sessionId,
    fullName: readText(formData, "fullName"),
    phone: readText(formData, "phone"),
    email: readText(formData, "email"),
    telegramNick: readText(formData, "telegramNick") || null,
    carMode: readText(formData, "carMode"),
    ownMake: readText(formData, "ownMake") || null,
    ownModel: readText(formData, "ownModel") || null,
    ownPlate: readText(formData, "ownPlate") || null,
    fleetCarId: readOptionalId(formData, "fleetCarId"),
    comment: readText(formData, "comment") || null,
    holdToken: readText(formData, "holdToken") || null,
  });
  if ("error" in result) return { error: result.error };
  await notifyBookingEvent(result.bookingId, "approved");
  refreshAdminBookings();
  return {};
}

export async function retryFailedNotificationsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = readId(formData);
  if (!id) return { error: "Заявка не найдена" };
  await retryFailedNotifications(id);
  refreshAdminBookings();
  return {};
}

export async function createStudentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const result = await createStudent({
    fullName: readText(formData, "fullName"),
    phone: readText(formData, "phone"),
    email: readText(formData, "email"),
    telegramNick: readText(formData, "telegramNick") || null,
  });
  if ("error" in result) return { error: result.error };
  refreshAdminBookings();
  return {};
}

export async function listAdminFreeCarsAction(
  sessionId: number,
  excludeBookingId?: number,
): Promise<FleetCar[]> {
  await requireAdmin();
  return listFreeCarsForSession(sessionId, excludeBookingId);
}

export async function createFleetCarAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const result = await createFleetCar({
    name: readText(formData, "name"),
    gearbox: readText(formData, "gearbox"),
    image: readText(formData, "image"),
    slug: readText(formData, "slug"),
    plate: readText(formData, "plate"),
  });
  if ("error" in result) return { error: result.error };
  refreshPublic();
  return {};
}

export async function setFleetCarRentableAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = readId(formData);
  if (!id) return { error: "Машина не найдена" };
  const rentable = readText(formData, "rentable") === "true";
  const result = await setFleetCarRentable(id, rentable);
  if (result.error) return { error: result.error };
  refreshPublic();
  return {};
}

export async function deleteFleetCarAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = readId(formData);
  if (!id) return { error: "Машина не найдена" };
  const result = await deleteFleetCar(id);
  if (result.error) return { error: result.error };
  refreshPublic();
  return {};
}
