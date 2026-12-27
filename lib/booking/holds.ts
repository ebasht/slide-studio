import type { PoolClient } from "pg";
import { ensureDb } from "@/lib/db";
import { sessionHasEnded } from "@/lib/booking/time";
import type { SessionStatus, Venue } from "@/lib/booking/types";

export const SEAT_HOLD_MINUTES = 5;

const SESSION_FULL_ERROR = "На это занятие мест нет";
const SESSION_MISSING_ERROR = "Занятие не найдено";
const SESSION_CANCELLED_ERROR = "Занятие отменено";
const SESSION_ENDED_ERROR = "Занятие уже прошло";
const TOKEN_ERROR = "Не удалось закрепить место";

export type SeatHoldResult =
  | { holdId: number; expiresAt: string }
  | { error: string };

function normalizeToken(token: string) {
  const value = token.trim();
  if (value.length < 8 || value.length > 80) return null;
  return value;
}

export async function countActiveHolds(
  client: PoolClient,
  sessionId: number,
  exceptToken?: string | null,
) {
  const result = await client.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM seat_holds
     WHERE session_id = $1
       AND expires_at > NOW()
       AND ($2::text IS NULL OR token <> $2)`,
    [sessionId, exceptToken ?? null],
  );
  return Number(result.rows[0]?.count) || 0;
}

export async function holdSeat(sessionId: number, token: string): Promise<SeatHoldResult> {
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return { error: SESSION_MISSING_ERROR };
  }
  const holdToken = normalizeToken(token);
  if (!holdToken) return { error: TOKEN_ERROR };

  const db = await ensureDb();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query<{
      id: number;
      venue: Venue;
      date: string;
      start_time: string;
      end_time: string;
      capacity: number;
      status: SessionStatus;
    }>(
      `SELECT id, venue, date::text AS date,
              to_char(start_time, 'HH24:MI') AS start_time,
              to_char(end_time, 'HH24:MI') AS end_time,
              capacity, status
       FROM sessions WHERE id = $1 FOR UPDATE`,
      [sessionId],
    );
    const session = current.rows[0];
    if (!session) {
      await client.query("ROLLBACK");
      return { error: SESSION_MISSING_ERROR };
    }
    if (session.status !== "open") {
      await client.query("ROLLBACK");
      return { error: SESSION_CANCELLED_ERROR };
    }
    if (sessionHasEnded({ date: session.date, endTime: session.end_time })) {
      await client.query("ROLLBACK");
      return { error: SESSION_ENDED_ERROR };
    }

    await client.query("DELETE FROM seat_holds WHERE expires_at <= NOW()");

    const existing = await client.query<{
      id: number;
      session_id: number;
      expires_at: Date;
    }>("SELECT id, session_id, expires_at FROM seat_holds WHERE token = $1 FOR UPDATE", [holdToken]);
    const currentHold = existing.rows[0];
    if (
      currentHold &&
      currentHold.session_id === sessionId &&
      currentHold.expires_at.getTime() > Date.now()
    ) {
      await client.query("COMMIT");
      return { holdId: currentHold.id, expiresAt: currentHold.expires_at.toISOString() };
    }
    if (currentHold) {
      await client.query("DELETE FROM seat_holds WHERE id = $1", [currentHold.id]);
    }

    const occupying = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM bookings
       WHERE session_id = $1 AND status IN ('pending', 'confirmed')`,
      [sessionId],
    );
    const holds = await countActiveHolds(client, sessionId);
    if (Number(occupying.rows[0]?.count) + holds >= session.capacity) {
      await client.query("ROLLBACK");
      return { error: SESSION_FULL_ERROR };
    }

    const inserted = await client.query<{ id: number; expires_at: Date }>(
      `INSERT INTO seat_holds (session_id, token, expires_at)
       VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 minute'))
       RETURNING id, expires_at`,
      [sessionId, holdToken, SEAT_HOLD_MINUTES],
    );
    await client.query("COMMIT");
    return {
      holdId: inserted.rows[0].id,
      expiresAt: inserted.rows[0].expires_at.toISOString(),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function releaseSeatHold(holdId: number) {
  if (!Number.isInteger(holdId) || holdId <= 0) return;
  const db = await ensureDb();
  await db.query("DELETE FROM seat_holds WHERE id = $1", [holdId]);
}

export async function consumeSeatHold(client: PoolClient, token: string | null | undefined) {
  const holdToken = token ? normalizeToken(token) : null;
  if (!holdToken) return;
  await client.query("DELETE FROM seat_holds WHERE token = $1", [holdToken]);
}
