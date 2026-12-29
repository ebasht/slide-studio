import { Pool } from "pg";
import { BOOKING_SCHEMA_SQL } from "@/lib/booking/schema";
import { defaultCapacity, defaultTimes } from "@/lib/booking/time";
import { DEFAULT_WINTER_DESCRIPTION } from "@/lib/winter-defaults";

const globalForDb = globalThis as typeof globalThis & {
  ssPool?: Pool;
  ssDbReady?: Promise<void>;
};

const FLEET_SEED = [
  ["vaz-2105", "ВАЗ-2105", "МКПП", "/cars/vaz-2105.webp", "К205ХВ797"],
  ["mitsubishi-evolution-x", "Mitsubishi Lancer Evolution X", "МКПП", "/cars/mitsubishi-evolution-x.webp", "Т935ЕТ977"],
  ["porsche-cayman", "Porsche Cayman", "АКПП", "/cars/porsche-cayman.webp", "У065ММ550"],
  ["subaru-brz", "Subaru BRZ", "МКПП", "/cars/subaru-brz.webp", "Н756ЕХ797"],
  ["toyota-gt86", "Toyota GT86", "АКПП", "/cars/toyota-gt86.webp", "Е867ВМ777"],
] as const;

const FLEET_SEEDED_KEY = "fleet_seeded";
const WINTER_DATES_SEEDED_KEY = "winter_dates_seeded";

function getPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  if (!globalForDb.ssPool || globalForDb.ssPool.ended) {
    // The database is on another host, so reconnecting costs several round trips.
    // Keep connections open between visits.
    globalForDb.ssPool = new Pool({
      connectionString,
      idleTimeoutMillis: 5 * 60 * 1000,
      keepAlive: true,
      allowExitOnIdle: true,
    });
    // Without a listener, a dropped idle connection would crash the process.
    // The pool replaces it on the next query.
    globalForDb.ssPool.on("error", (error) => {
      console.error("Idle database connection failed:", error.message);
    });
    globalForDb.ssDbReady = undefined;
  }
  return globalForDb.ssPool;
}

async function seedFleetOnce(db: Pool) {
  const seeded = await db.query("SELECT 1 FROM app_meta WHERE key = $1", [FLEET_SEEDED_KEY]);
  if ((seeded.rowCount ?? 0) === 0) {
    const existing = await db.query("SELECT 1 FROM fleet_cars LIMIT 1");
    if ((existing.rowCount ?? 0) === 0) {
      for (const [slug, name, gearbox, image, plate] of FLEET_SEED) {
        await db.query(
          `INSERT INTO fleet_cars (slug, name, gearbox, image, plate)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (slug) DO NOTHING`,
          [slug, name, gearbox, image, plate],
        );
      }
    }

    await db.query("INSERT INTO app_meta (key) VALUES ($1) ON CONFLICT (key) DO NOTHING", [
      FLEET_SEEDED_KEY,
    ]);
  }

  for (const [slug, , , , plate] of FLEET_SEED) {
    await db.query(`UPDATE fleet_cars SET plate = $2 WHERE slug = $1 AND plate = ''`, [slug, plate]);
  }
}

const NOTIFICATION_CHANNEL_LOCK = 87236401;
const BOOKING_SCHEMA_LOCK = 87236402;

async function migrateBookingSchema(db: Pool) {
  const client = await db.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [BOOKING_SCHEMA_LOCK]);
    await client.query(BOOKING_SCHEMA_SQL);
    await client.query(`ALTER TABLE fleet_cars ADD COLUMN IF NOT EXISTS plate TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS reject_reason TEXT`);
    await client.query(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancel_reason TEXT`);
    await client.query(
      `ALTER TABLE staff_reject_prompts ADD COLUMN IF NOT EXISTS action TEXT NOT NULL DEFAULT 'reject'`,
    );
    await client.query(`ALTER TABLE sessions DROP CONSTRAINT IF EXISTS sessions_capacity_check`);
    await client.query(`ALTER TABLE sessions ADD CONSTRAINT sessions_capacity_check CHECK (capacity >= 0)`);
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [BOOKING_SCHEMA_LOCK]);
    } finally {
      client.release();
    }
  }
}

async function migrateNotificationLogChannels(db: Pool) {
  const client = await db.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [NOTIFICATION_CHANNEL_LOCK]);
    const current = await client.query<{ definition: string }>(
      `SELECT pg_get_constraintdef(oid) AS definition
       FROM pg_constraint
       WHERE conrelid = 'notification_log'::regclass
         AND conname = 'notification_log_channel_check'`,
    );
    if (current.rows[0]?.definition.includes("email_admin")) {
      return;
    }

    await client.query(`
      DO $$
      DECLARE constraint_name text;
      BEGIN
        FOR constraint_name IN
          SELECT conname
          FROM pg_constraint
          WHERE conrelid = 'notification_log'::regclass
            AND contype = 'c'
            AND pg_get_constraintdef(oid) LIKE '%channel%'
        LOOP
          EXECUTE format('ALTER TABLE notification_log DROP CONSTRAINT %I', constraint_name);
        END LOOP;
      END $$;
    `);
    await client.query(`
      ALTER TABLE notification_log
      ADD CONSTRAINT notification_log_channel_check
      CHECK (channel IN ('email', 'email_admin', 'telegram_student', 'telegram_staff'))
    `);
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [NOTIFICATION_CHANNEL_LOCK]);
    } finally {
      client.release();
    }
  }
}

async function initDb() {
  const db = getPool();
  await db.query(`
    CREATE TABLE IF NOT EXISTS winter_dates (
      id SERIAL PRIMARY KEY,
      date DATE NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '${DEFAULT_WINTER_DESCRIPTION}'
    )
  `);
  await db.query(
    `ALTER TABLE winter_dates ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '${DEFAULT_WINTER_DESCRIPTION}'`,
  );

  await migrateBookingSchema(db);
  await migrateNotificationLogChannels(db);

  const winterSeeded = await db.query("SELECT 1 FROM app_meta WHERE key = $1", [WINTER_DATES_SEEDED_KEY]);
  if ((winterSeeded.rowCount ?? 0) === 0) {
    const dates = await db.query("SELECT 1 FROM winter_dates LIMIT 1");
    if (dates.rowCount === 0) {
      await db.query(
        "INSERT INTO winter_dates (date, description) VALUES ($1, $2), ($3, $4)",
        ["2026-12-20", DEFAULT_WINTER_DESCRIPTION, "2026-12-27", DEFAULT_WINTER_DESCRIPTION],
      );
    }
    await db.query("INSERT INTO app_meta (key) VALUES ($1) ON CONFLICT (key) DO NOTHING", [
      WINTER_DATES_SEEDED_KEY,
    ]);
  }

  await seedFleetOnce(db);

  const dmitrovTimes = defaultTimes("dmitrov");
  await db.query(
    `INSERT INTO sessions (venue, date, start_time, end_time, capacity, status)
     SELECT 'dmitrov', date, $1, $2, $3, 'open'
     FROM winter_dates
     WHERE NOT EXISTS (
       SELECT 1 FROM sessions s
       WHERE s.venue = 'dmitrov' AND s.date = winter_dates.date
     )
     AND NOT EXISTS (
       SELECT 1 FROM sessions s
       WHERE s.venue = 'dmitrov' AND s.date = winter_dates.date
         AND s.status = 'open'
         AND s.start_time < $2::time
         AND s.end_time > $1::time
     )`,
    [dmitrovTimes.startTime, dmitrovTimes.endTime, defaultCapacity("dmitrov")],
  );
}

export async function ensureDb() {
  if (!globalForDb.ssDbReady) {
    globalForDb.ssDbReady = initDb().catch((error) => {
      globalForDb.ssDbReady = undefined;
      throw error;
    });
  }
  await globalForDb.ssDbReady;
  return getPool();
}
