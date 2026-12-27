import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { ensureDb } from "@/lib/db";
import { defaultCapacity, defaultTimes } from "@/lib/booking/time";
import { DEFAULT_WINTER_DESCRIPTION } from "@/lib/winter-defaults";

const TEST_WINTER_DATE_PREFIX = "2099-12-";
const SEED_SLUG = "vaz-2105";

function loadEnvFile() {
  if (process.env.DATABASE_URL) return;
  let text = "";
  try {
    text = readFileSync(".env", "utf8");
  } catch {
    return;
  }
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

async function reinitDb() {
  const globalForDb = globalThis as typeof globalThis & { ssDbReady?: Promise<void> };
  globalForDb.ssDbReady = undefined;
  return ensureDb();
}

async function cleanupWinterFixtures() {
  const db = await ensureDb();
  await db.query(
    `DELETE FROM booking_events
     WHERE booking_id IN (
       SELECT b.id FROM bookings b
       JOIN sessions s ON s.id = b.session_id
       WHERE s.date::text LIKE $1
     )`,
    [`${TEST_WINTER_DATE_PREFIX}%`],
  );
  await db.query(
    `DELETE FROM notification_log
     WHERE booking_id IN (
       SELECT b.id FROM bookings b
       JOIN sessions s ON s.id = b.session_id
       WHERE s.date::text LIKE $1
     )`,
    [`${TEST_WINTER_DATE_PREFIX}%`],
  );
  await db.query(
    `DELETE FROM bookings
     WHERE session_id IN (SELECT id FROM sessions WHERE date::text LIKE $1)`,
    [`${TEST_WINTER_DATE_PREFIX}%`],
  );
  await db.query("DELETE FROM sessions WHERE date::text LIKE $1", [`${TEST_WINTER_DATE_PREFIX}%`]);
  await db.query("DELETE FROM winter_dates WHERE date::text LIKE $1", [`${TEST_WINTER_DATE_PREFIX}%`]);
}

async function polygonSessions(date: string) {
  const db = await ensureDb();
  const result = await db.query<{
    id: number;
    start_time: string;
    end_time: string;
    status: string;
  }>(
    `SELECT id,
            to_char(start_time, 'HH24:MI') AS start_time,
            to_char(end_time, 'HH24:MI') AS end_time,
            status
     FROM sessions
     WHERE venue = 'dmitrov' AND date = $1
     ORDER BY id ASC`,
    [date],
  );
  return result.rows;
}

before(async () => {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set");
  }
  await cleanupWinterFixtures();
});

after(async () => {
  await cleanupWinterFixtures();
});

test("winter-date migration does not recreate a polygon slot after the session time is edited", async () => {
  const date = `${TEST_WINTER_DATE_PREFIX}15`;
  const db = await ensureDb();
  await db.query("INSERT INTO winter_dates (date, description) VALUES ($1, $2)", [
    date,
    DEFAULT_WINTER_DESCRIPTION,
  ]);
  await reinitDb();

  const times = defaultTimes("dmitrov");
  const migrated = await polygonSessions(date);
  assert.equal(migrated.length, 1);
  assert.equal(migrated[0]?.start_time, times.startTime);
  assert.equal(migrated[0]?.end_time, times.endTime);

  await db.query(
    `UPDATE sessions SET start_time = '11:00', end_time = '16:00' WHERE id = $1`,
    [migrated[0].id],
  );

  await reinitDb();
  const afterRestart = await polygonSessions(date);
  assert.equal(afterRestart.length, 1);
  assert.equal(afterRestart[0]?.start_time, "11:00");
  assert.equal(afterRestart[0]?.end_time, "16:00");
  assert.equal(
    afterRestart.some((row) => row.start_time === times.startTime && row.end_time === times.endTime),
    false,
  );
});

test("winter-date migration skips a date that already has cancelled polygon history", async () => {
  const date = `${TEST_WINTER_DATE_PREFIX}16`;
  const db = await ensureDb();
  await db.query("INSERT INTO winter_dates (date, description) VALUES ($1, $2)", [
    date,
    DEFAULT_WINTER_DESCRIPTION,
  ]);
  await reinitDb();

  const migrated = await polygonSessions(date);
  assert.equal(migrated.length, 1);
  await db.query("UPDATE sessions SET status = 'cancelled' WHERE id = $1", [migrated[0].id]);

  await reinitDb();
  const afterRestart = await polygonSessions(date);
  assert.equal(afterRestart.length, 1);
  assert.equal(afterRestart[0]?.status, "cancelled");
});

test("winter-date migration does not create overlapping open polygon sessions", async () => {
  const date = `${TEST_WINTER_DATE_PREFIX}17`;
  const db = await ensureDb();
  await db.query("INSERT INTO winter_dates (date, description) VALUES ($1, $2)", [
    date,
    DEFAULT_WINTER_DESCRIPTION,
  ]);
  const times = defaultTimes("dmitrov");
  await db.query(
    `INSERT INTO sessions (venue, date, start_time, end_time, capacity, status)
     VALUES ('dmitrov', $1, '12:00', '17:00', $2, 'open')`,
    [date, defaultCapacity("dmitrov")],
  );

  await reinitDb();
  const sessions = await polygonSessions(date);
  const open = sessions.filter((row) => row.status === "open");
  assert.equal(open.length, 1);
  assert.equal(open[0]?.start_time, "12:00");
  assert.equal(
    open.some((row) => row.start_time === times.startTime && row.end_time === times.endTime),
    false,
  );
});

test("seed fleet cars keep their plates", async () => {
  const db = await ensureDb();
  const result = await db.query<{ slug: string; plate: string }>(
    "SELECT slug, plate FROM fleet_cars WHERE slug = ANY($1::text[]) ORDER BY slug",
    [["mitsubishi-evolution-x", "porsche-cayman", "subaru-brz", "toyota-gt86", "vaz-2105"]],
  );
  assert.deepEqual(
    Object.fromEntries(result.rows.map((row) => [row.slug, row.plate])),
    {
      "mitsubishi-evolution-x": "Т935ЕТ977",
      "porsche-cayman": "У065ММ550",
      "subaru-brz": "Н756ЕХ797",
      "toyota-gt86": "Е867ВМ777",
      "vaz-2105": "К205ХВ797",
    },
  );
});

test("fleet seed does not restore a deleted seed car after restart", async () => {
  const db = await ensureDb();
  const existing = await db.query<{
    id: number;
    slug: string;
    name: string;
    gearbox: string;
    image: string;
    rentable: boolean;
    plate: string;
  }>("SELECT id, slug, name, gearbox, image, rentable, plate FROM fleet_cars WHERE slug = $1", [SEED_SLUG]);
  const seed = existing.rows[0];
  assert.ok(seed, `expected seed car ${SEED_SLUG}`);

  try {
    await db.query("UPDATE bookings SET fleet_car_id = NULL WHERE fleet_car_id = $1", [seed.id]);
    await db.query("DELETE FROM fleet_cars WHERE id = $1", [seed.id]);

    await reinitDb();
    const restored = await db.query<{ id: number }>("SELECT id FROM fleet_cars WHERE slug = $1", [
      SEED_SLUG,
    ]);
    assert.equal(restored.rowCount, 0);
  } finally {
    await db.query(
      `INSERT INTO fleet_cars (slug, name, gearbox, image, rentable, plate)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (slug) DO NOTHING`,
      [seed.slug, seed.name, seed.gearbox, seed.image, seed.rentable, seed.plate],
    );
  }
});
