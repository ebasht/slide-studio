import { io } from "next/cache";
import type { Pool, PoolClient } from "pg";
import { ensureDb } from "@/lib/db";
import { canEditSession, occupyingStatuses, remainingSeats } from "@/lib/booking/rules";
import { sessionHasEnded, sessionsOverlap } from "@/lib/booking/time";
import type { BookingStatus, SessionSlot, SessionStatus, Venue } from "@/lib/booking/types";

export type PublicSession = SessionSlot & {
  occupyingCount: number;
  isFull: boolean;
  ended: boolean;
};

export type BookingSessionOption = {
  id: number;
  venue: Venue;
  date: string;
  startTime: string;
  endTime: string;
  isFull: boolean;
};

export type AdminSession = SessionSlot & {
  occupyingCount: number;
  pendingCount: number;
  remainingSeats: number;
  canEdit: boolean;
  ended: boolean;
};

export type SessionInput = {
  venue: Venue;
  date: string;
  startTime: string;
  endTime: string;
  capacity: number;
};

export type UpdateSessionInput = SessionInput & { id: number };

export type CancelSessionResult = {
  error?: string;
  cancelledBookingIds: number[];
};

type SessionRow = {
  id: number;
  venue: Venue;
  date: string;
  start_time: string;
  end_time: string;
  capacity: number;
  status: SessionStatus;
  occupying_count: string | number;
  pending_count: string | number;
  hold_count: string | number;
};

function sessionSelect(tokenParam: number) {
  return `
  s.id,
  s.venue,
  s.date::text AS date,
  to_char(s.start_time, 'HH24:MI') AS start_time,
  to_char(s.end_time, 'HH24:MI') AS end_time,
  s.capacity,
  s.status,
  (SELECT COUNT(*) FROM bookings b
    WHERE b.session_id = s.id AND b.status IN ('pending', 'confirmed')) AS occupying_count,
  (SELECT COUNT(*) FROM bookings b
    WHERE b.session_id = s.id AND b.status = 'pending') AS pending_count,
  (SELECT COUNT(*) FROM seat_holds h
    WHERE h.session_id = s.id
      AND h.expires_at > NOW()
      AND ($${tokenParam}::text IS NULL OR h.token <> $${tokenParam})) AS hold_count
`;
}

const OVERLAP_ERROR = "На этой площадке уже есть занятие, которое пересекается по времени";
const EDIT_BLOCKED_ERROR = "Занятие с заявками нельзя изменить";
const CAPACITY_BELOW_OCCUPIED_ERROR = "Лимит мест не может быть меньше числа занятых мест";

function isVenue(value: string): value is Venue {
  return value === "dmitrov" || value === "dzerzhinsky";
}

function isIsoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function normalizeTime(value: string) {
  const match = value.trim().match(/^(\d{2}):(\d{2})(?::\d{2})?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${match[1]}:${match[2]}`;
}

function timeMinutes(time: string) {
  const [hours, mins] = time.split(":").map(Number);
  return hours * 60 + mins;
}

function parseSessionInput(input: SessionInput): SessionInput | { error: string } {
  if (!isVenue(input.venue)) {
    return { error: "Укажите площадку" };
  }
  if (!isIsoDate(input.date)) {
    return { error: "Укажите дату занятия" };
  }
  const startTime = normalizeTime(input.startTime);
  const endTime = normalizeTime(input.endTime);
  if (!startTime || !endTime) {
    return { error: "Укажите время начала и окончания" };
  }
  if (timeMinutes(endTime) <= timeMinutes(startTime)) {
    return { error: "Время окончания должно быть позже начала" };
  }
  if (!Number.isInteger(input.capacity) || input.capacity <= 0) {
    return { error: "Укажите лимит мест" };
  }
  return {
    venue: input.venue,
    date: input.date,
    startTime,
    endTime,
    capacity: input.capacity,
  };
}

function mapSlot(row: SessionRow): SessionSlot {
  return {
    id: row.id,
    venue: row.venue,
    date: row.date,
    startTime: row.start_time,
    endTime: row.end_time,
    capacity: row.capacity,
    status: row.status,
  };
}

function occupyingCount(row: SessionRow) {
  return (Number(row.occupying_count) || 0) + (Number(row.hold_count) || 0);
}

function pendingCount(row: SessionRow) {
  return Number(row.pending_count) || 0;
}

async function loadSessionRows(
  db: Pool | PoolClient,
  whereSql: string,
  params: unknown[],
  excludeHoldToken?: string | null,
) {
  const result = await db.query<SessionRow>(
    `SELECT ${sessionSelect(params.length + 1)}
     FROM sessions s
     ${whereSql}
     ORDER BY s.date ASC, s.start_time ASC, s.id ASC`,
    [...params, excludeHoldToken ?? null],
  );
  return result.rows;
}

async function lockVenueDate(client: PoolClient, venue: Venue, date: string) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`${venue}:${date}`]);
}

async function findOverlap(
  client: PoolClient,
  input: SessionInput,
  excludeId?: number,
) {
  const result = await client.query<{
    id: number;
    date: string;
    start_time: string;
    end_time: string;
  }>(
    `SELECT id, date::text AS date,
            to_char(start_time, 'HH24:MI') AS start_time,
            to_char(end_time, 'HH24:MI') AS end_time
     FROM sessions
     WHERE venue = $1 AND date = $2 AND status = 'open'
       AND ($3::int IS NULL OR id <> $3)`,
    [input.venue, input.date, excludeId ?? null],
  );
  return result.rows.find((row) =>
    sessionsOverlap(input, {
      date: row.date,
      startTime: row.start_time,
      endTime: row.end_time,
    }),
  );
}

export async function listOpenPublicSessions(
  range?: {
    from: string;
    to: string;
  },
  excludeHoldToken?: string | null,
): Promise<PublicSession[]> {
  await io();
  const db = await ensureDb();
  const rows = range
    ? await loadSessionRows(
        db,
        "WHERE s.status = 'open' AND s.date >= $1 AND s.date <= $2",
        [range.from, range.to],
        excludeHoldToken,
      )
    : await loadSessionRows(db, "WHERE s.status = 'open'", [], excludeHoldToken);
  return rows
    .map((row) => {
      const slot = mapSlot(row);
      const count = occupyingCount(row);
      return {
        ...slot,
        occupyingCount: count,
        isFull: count >= slot.capacity,
        ended: sessionHasEnded(slot),
      };
    })
    .filter((session) => !session.ended);
}

export async function listAdminSessions(range: { from: string; to: string }): Promise<AdminSession[]> {
  await io();
  if (!isIsoDate(range.from) || !isIsoDate(range.to)) {
    return [];
  }
  const db = await ensureDb();
  const rows = await loadSessionRows(
    db,
    "WHERE s.date >= $1 AND s.date <= $2",
    [range.from, range.to],
  );
  return rows.map((row) => {
    const slot = mapSlot(row);
    const count = occupyingCount(row);
    const occupying = Array.from({ length: count }, () => ({ status: "confirmed" as BookingStatus }));
    return {
      ...slot,
      occupyingCount: count,
      pendingCount: pendingCount(row),
      remainingSeats: remainingSeats(slot.capacity, occupying),
      canEdit: slot.status === "open" && canEditSession(occupying),
      ended: sessionHasEnded(slot),
    };
  });
}

export async function createSession(input: SessionInput): Promise<{ error?: string }> {
  const parsed = parseSessionInput(input);
  if ("error" in parsed) return parsed;

  const db = await ensureDb();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await lockVenueDate(client, parsed.venue, parsed.date);
    const overlap = await findOverlap(client, parsed);
    if (overlap) {
      await client.query("ROLLBACK");
      return { error: OVERLAP_ERROR };
    }
    await client.query(
      `INSERT INTO sessions (venue, date, start_time, end_time, capacity, status)
       VALUES ($1, $2, $3, $4, $5, 'open')`,
      [parsed.venue, parsed.date, parsed.startTime, parsed.endTime, parsed.capacity],
    );
    await client.query("COMMIT");
    return {};
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function updateSession(input: UpdateSessionInput): Promise<{ error?: string }> {
  if (!Number.isInteger(input.id)) {
    return { error: "Занятие не найдено" };
  }
  const parsed = parseSessionInput(input);
  if ("error" in parsed) return parsed;

  const db = await ensureDb();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    // Serialize edits with booking writes. Booking inserts (Task 6) must lock
    // this same session row with `SELECT ... FROM sessions WHERE id = $1 FOR UPDATE`
    // before inserting, so a booking cannot commit between the occupancy check
    // and the session update.
    const current = await client.query<{
      id: number;
      venue: Venue;
      date: string;
      start_time: string;
      end_time: string;
      status: SessionStatus;
    }>(
      `SELECT id, venue, date::text AS date,
              to_char(start_time, 'HH24:MI') AS start_time,
              to_char(end_time, 'HH24:MI') AS end_time,
              status
       FROM sessions WHERE id = $1 FOR UPDATE`,
      [input.id],
    );
    const session = current.rows[0];
    if (!session) {
      await client.query("ROLLBACK");
      return { error: "Занятие не найдено" };
    }
    if (session.status !== "open") {
      await client.query("ROLLBACK");
      return { error: "Отменённое занятие нельзя изменить" };
    }

    await lockVenueDate(client, session.venue, session.date);
    if (parsed.venue !== session.venue || parsed.date !== session.date) {
      await lockVenueDate(client, parsed.venue, parsed.date);
    }

    const occupying = occupyingStatuses();
    const bookings = await client.query<{ status: BookingStatus }>(
      `SELECT status FROM bookings
       WHERE session_id = $1 AND status = ANY($2::text[])
       FOR UPDATE`,
      [input.id, occupying],
    );
    if (!canEditSession(bookings.rows)) {
      const scheduleChanged =
        parsed.venue !== session.venue ||
        parsed.date !== session.date ||
        parsed.startTime !== session.start_time ||
        parsed.endTime !== session.end_time;
      if (scheduleChanged) {
        await client.query("ROLLBACK");
        return { error: EDIT_BLOCKED_ERROR };
      }
      const holds = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM seat_holds
         WHERE session_id = $1 AND expires_at > NOW()`,
        [input.id],
      );
      if (parsed.capacity < bookings.rows.length + (Number(holds.rows[0]?.count) || 0)) {
        await client.query("ROLLBACK");
        return { error: CAPACITY_BELOW_OCCUPIED_ERROR };
      }
      await client.query("UPDATE sessions SET capacity = $1 WHERE id = $2", [parsed.capacity, input.id]);
      await client.query("COMMIT");
      return {};
    }

    const holds = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM seat_holds
       WHERE session_id = $1 AND expires_at > NOW()`,
      [input.id],
    );
    if (parsed.capacity < (Number(holds.rows[0]?.count) || 0)) {
      await client.query("ROLLBACK");
      return { error: CAPACITY_BELOW_OCCUPIED_ERROR };
    }

    const overlap = await findOverlap(client, parsed, input.id);
    if (overlap) {
      await client.query("ROLLBACK");
      return { error: OVERLAP_ERROR };
    }

    await client.query(
      `UPDATE sessions
       SET venue = $1, date = $2, start_time = $3, end_time = $4, capacity = $5
       WHERE id = $6`,
      [parsed.venue, parsed.date, parsed.startTime, parsed.endTime, parsed.capacity, input.id],
    );
    await client.query("COMMIT");
    return {};
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function cancelSession(id: number): Promise<CancelSessionResult> {
  if (!Number.isInteger(id)) {
    return { error: "Занятие не найдено", cancelledBookingIds: [] };
  }

  const db = await ensureDb();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query<{ id: number; status: SessionStatus }>(
      "SELECT id, status FROM sessions WHERE id = $1 FOR UPDATE",
      [id],
    );
    const session = current.rows[0];
    if (!session) {
      await client.query("ROLLBACK");
      return { error: "Занятие не найдено", cancelledBookingIds: [] };
    }
    if (session.status === "cancelled") {
      await client.query("COMMIT");
      return { cancelledBookingIds: [] };
    }

    const occupying = occupyingStatuses();
    const bookings = await client.query<{ id: number }>(
      `SELECT id FROM bookings
       WHERE session_id = $1 AND status = ANY($2::text[])
       FOR UPDATE`,
      [id, occupying],
    );
    const cancelledBookingIds = bookings.rows.map((row) => row.id);

    await client.query("UPDATE sessions SET status = 'cancelled' WHERE id = $1", [id]);
    if (cancelledBookingIds.length > 0) {
      await client.query(
        `UPDATE bookings SET status = 'cancelled'
         WHERE id = ANY($1::int[])`,
        [cancelledBookingIds],
      );
      await client.query(
        `INSERT INTO booking_events (booking_id, kind)
         SELECT id, 'cancelled' FROM unnest($1::int[]) AS id`,
        [cancelledBookingIds],
      );
    }
    await client.query("COMMIT");
    return { cancelledBookingIds };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
