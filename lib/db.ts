import { Pool } from "pg";
import { photoArchive } from "@/content/photo-archive";
import { DEFAULT_WINTER_DESCRIPTION } from "@/lib/winter-defaults";

const globalForDb = globalThis as typeof globalThis & {
  ssPool?: Pool;
  ssDbReady?: Promise<void>;
};

function getPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  if (!globalForDb.ssPool) {
    globalForDb.ssPool = new Pool({ connectionString });
  }
  return globalForDb.ssPool;
}

async function initDb() {
  const db = getPool();
  await db.query(`
    CREATE TABLE IF NOT EXISTS photo_albums (
      id SERIAL PRIMARY KEY,
      date DATE NOT NULL,
      album TEXT NOT NULL,
      group_name TEXT
    )
  `);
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

  const albums = await db.query("SELECT 1 FROM photo_albums LIMIT 1");
  if (albums.rowCount === 0) {
    for (const item of photoArchive) {
      await db.query(
        "INSERT INTO photo_albums (date, album, group_name) VALUES ($1, $2, $3)",
        [item.date, item.album, item.group ?? null],
      );
    }
  }

  const dates = await db.query("SELECT 1 FROM winter_dates LIMIT 1");
  if (dates.rowCount === 0) {
    await db.query(
      "INSERT INTO winter_dates (date, description) VALUES ($1, $2), ($3, $4)",
      ["2026-12-20", DEFAULT_WINTER_DESCRIPTION, "2026-12-27", DEFAULT_WINTER_DESCRIPTION],
    );
  }
}

export async function ensureDb() {
  if (!globalForDb.ssDbReady) {
    globalForDb.ssDbReady = initDb().catch((error) => {
      globalForDb.ssDbReady = undefined;
      throw error;
    });
  }
  await globalForDb.ssDbReady;
  const db = getPool();
  await db.query(
    `ALTER TABLE winter_dates ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '${DEFAULT_WINTER_DESCRIPTION}'`,
  );
  return db;
}
