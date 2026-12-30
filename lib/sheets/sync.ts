import { ensureDb } from "@/lib/db";
import { createSheetsClient } from "@/lib/sheets/client";
import { readSheetsConfig } from "@/lib/sheets/config";
import { loadSheetSnapshot, type SheetSnapshot } from "@/lib/sheets/rows";

const DEBOUNCE_MS = 1_000;
const INTERVAL_MS = 5 * 60 * 1000;
const SYNC_LOCK = 87236403;

type SyncOptions = {
  run: () => Promise<void>;
  debounceMs?: number;
  intervalMs?: number;
};

type SyncQueue = { request: () => void; stop: () => void };

// instrumentation.ts and route handlers may load separate copies of this module.
const globalForSheets = globalThis as typeof globalThis & { ssSheetsSync?: SyncQueue };

export function createSyncQueue({
  run,
  debounceMs = DEBOUNCE_MS,
  intervalMs = INTERVAL_MS,
}: SyncOptions): SyncQueue {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let pending = false;
  let stopped = false;

  function request() {
    if (stopped || timer) return;
    if (running) {
      pending = true;
      return;
    }
    timer = setTimeout(flush, debounceMs);
    timer.unref?.();
  }

  async function flush() {
    timer = undefined;
    running = true;
    try {
      await run();
    } catch (error) {
      console.error("Google Sheets sync failed:", error instanceof Error ? error.message : "unknown error");
    } finally {
      running = false;
    }
    if (pending) {
      pending = false;
      request();
    }
  }

  const interval = setInterval(request, intervalMs);
  interval.unref?.();

  return {
    request,
    stop() {
      stopped = true;
      clearTimeout(timer);
      clearInterval(interval);
    },
  };
}

// The lock keeps two server instances, as during a deploy, from writing out of order.
export async function syncSheets(send: (snapshot: SheetSnapshot) => Promise<void>) {
  const db = await ensureDb();
  const client = await db.connect();
  let broken = false;
  try {
    await client.query("SELECT pg_advisory_lock($1)", [SYNC_LOCK]);
    try {
      await send(await loadSheetSnapshot(client));
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [SYNC_LOCK]).catch(() => {
        broken = true;
      });
    }
  } finally {
    client.release(broken);
  }
}

export function startSheetsSync(options?: SyncOptions) {
  if (globalForSheets.ssSheetsSync) return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  let queueOptions = options;
  if (!queueOptions) {
    const config = readSheetsConfig();
    if (!config.enabled) {
      if (config.error) console.warn(`Google Sheets sync is off: ${config.error}`);
      return;
    }
    const send = createSheetsClient(config);
    queueOptions = { run: () => syncSheets(send) };
  }

  globalForSheets.ssSheetsSync = createSyncQueue(queueOptions);
  globalForSheets.ssSheetsSync.request();
}

export function stopSheetsSync() {
  globalForSheets.ssSheetsSync?.stop();
  globalForSheets.ssSheetsSync = undefined;
}

// Does nothing until the server starts the sync, so tests and scripts that
// load .env never write to the real spreadsheet.
export function requestSheetsSync() {
  globalForSheets.ssSheetsSync?.request();
}
