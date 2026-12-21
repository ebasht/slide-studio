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
import { DEFAULT_WINTER_DESCRIPTION } from "@/lib/winter-defaults";

export type ActionState = { error?: string };

function refreshPublic() {
  revalidatePath("/");
  revalidatePath("/schedule");
  revalidatePath("/archive");
  revalidatePath("/admin");
}

function readText(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function isIsoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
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

export async function createAlbumAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const date = readText(formData, "date");
  const album = readText(formData, "album");
  const group = readText(formData, "group");
  if (!isIsoDate(date) || !isHttpUrl(album)) {
    return { error: "Укажите дату и ссылку на альбом" };
  }
  const db = await ensureDb();
  await db.query(
    "INSERT INTO photo_albums (date, album, group_name) VALUES ($1, $2, $3)",
    [date, album, group || null],
  );
  refreshPublic();
  return {};
}

export async function updateAlbumAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = Number(formData.get("id"));
  const date = readText(formData, "date");
  const album = readText(formData, "album");
  const group = readText(formData, "group");
  if (!Number.isInteger(id) || !isIsoDate(date) || !isHttpUrl(album)) {
    return { error: "Укажите дату и ссылку на альбом" };
  }
  const db = await ensureDb();
  await db.query(
    "UPDATE photo_albums SET date = $1, album = $2, group_name = $3 WHERE id = $4",
    [date, album, group || null, id],
  );
  refreshPublic();
  return {};
}

export async function deleteAlbumAction(formData: FormData) {
  await requireAdmin();
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) {
    return;
  }
  const db = await ensureDb();
  await db.query("DELETE FROM photo_albums WHERE id = $1", [id]);
  refreshPublic();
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
