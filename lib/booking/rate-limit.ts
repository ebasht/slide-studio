import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import type { PoolClient } from "pg";
import { ensureDb } from "@/lib/db";
import { readPublicBookingTestClient } from "@/lib/booking/test-request";

export const BOOKING_RATE_LIMIT_ERROR = "Слишком много попыток записи. Попробуйте позже.";
export const BOOKING_CLIENT_COOKIE = "ss-booking-client";

const SUBMIT_LIMIT = 20;
const SUBMIT_WINDOW = "10 minutes";

export type BookingClient = {
  ip: string;
  clientId: string;
};

export type BookingRateLimitResult = { error?: string };

export function bookingClientIp(headerStore: { get(name: string): string | null }) {
  const realIp = headerStore.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  return "unknown";
}

function hasKnownIp(client: BookingClient) {
  return client.ip !== "unknown";
}

function lockKeys(client: BookingClient) {
  const keys = [`client:${client.clientId}`];
  if (hasKnownIp(client)) keys.push(`ip:${client.ip}`);
  return keys.sort();
}

async function withClientLock<T>(client: BookingClient, run: (connection: PoolClient) => Promise<T>) {
  const db = await ensureDb();
  const connection = await db.connect();
  try {
    await connection.query("BEGIN");
    await connection.query("DELETE FROM booking_rate_events WHERE created_at < NOW() - INTERVAL '48 hours'");
    for (const key of lockKeys(client)) {
      await connection.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
    }
    const result = await run(connection);
    await connection.query("COMMIT");
    return result;
  } catch (error) {
    await connection.query("ROLLBACK");
    throw error;
  } finally {
    connection.release();
  }
}

async function countEvents(
  connection: PoolClient,
  client: BookingClient,
  kind: string,
  window: string,
) {
  const byClient = await connection.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM booking_rate_events
     WHERE client_id = $1 AND kind = $2 AND created_at > NOW() - $3::interval`,
    [client.clientId, kind, window],
  );
  const clientCount = Number(byClient.rows[0]?.count) || 0;
  if (!hasKnownIp(client)) return clientCount;

  const byIp = await connection.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM booking_rate_events
     WHERE ip = $1 AND kind = $2 AND created_at > NOW() - $3::interval`,
    [client.ip, kind, window],
  );
  return Math.max(Number(byIp.rows[0]?.count) || 0, clientCount);
}

async function insertEvent(connection: PoolClient, client: BookingClient, kind: string) {
  await connection.query(
    "INSERT INTO booking_rate_events (ip, client_id, kind) VALUES ($1, $2, $3)",
    [client.ip, client.clientId, kind],
  );
}

export async function beginPublicBookingSubmit(client: BookingClient): Promise<BookingRateLimitResult> {
  return withClientLock(client, async (connection) => {
    const submitCount = await countEvents(connection, client, "submit", SUBMIT_WINDOW);
    await insertEvent(connection, client, "submit");
    if (submitCount >= SUBMIT_LIMIT) {
      return { error: BOOKING_RATE_LIMIT_ERROR };
    }
    return {};
  });
}

export async function readPublicBookingClient(): Promise<BookingClient> {
  const testClient = readPublicBookingTestClient();
  if (testClient) return testClient;

  try {
    const headerStore = await headers();
    const cookieStore = await cookies();
    const ip = bookingClientIp(headerStore);
    let clientId = cookieStore.get(BOOKING_CLIENT_COOKIE)?.value?.trim() ?? "";
    if (!clientId) {
      clientId = randomUUID();
      cookieStore.set(BOOKING_CLIENT_COOKIE, clientId, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
      });
    }
    return { ip, clientId };
  } catch {
    return { ip: "unknown", clientId: "unknown" };
  }
}
