import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
  approveBooking,
  cancelBooking,
  changeBookingCar,
  createAdminBooking,
  createSiteBooking,
  rejectBooking,
  transferBooking,
  updateBookingDetails,
} from "@/lib/booking/bookings";
import { createFleetCar, deleteFleetCar } from "@/lib/booking/fleet";
import { cancelSession, updateSession } from "@/lib/booking/sessions";
import { ensureDb } from "@/lib/db";
import { SHEET_HEADER, bookingSheetRow, loadSheetSnapshot, type SheetBooking } from "./rows.ts";
import { createSyncQueue, requestSheetsSync, startSheetsSync, stopSheetsSync, syncSheets } from "./sync.ts";

const DATE_PREFIX = "2099-03-";
const PHONE_PREFIX = "sheets-test-";

const booking: SheetBooking = {
  id: 5,
  created_at: "2026-12-30 17:00",
  status: "confirmed",
  source: "site",
  comment: "Привет",
  reject_reason: null,
  cancel_reason: null,
  car_mode: "own",
  own_make: "ВАЗ",
  own_model: "2107",
  own_plate: "А111АА777",
  fleet_car_name: null,
  fleet_car_plate: null,
  full_name: "Иван Иванов",
  phone: "+79990000000",
  email: "ivan@example.com",
  telegram_nick: "ivan",
  venue: "dmitrov",
  date: "2027-01-10",
  start_time: "10:00",
  end_time: "15:00",
  session_status: "open",
};

function field(overrides: Partial<SheetBooking>, name: string) {
  return bookingSheetRow({ ...booking, ...overrides })[SHEET_HEADER.indexOf(name)];
}

test("maps a booking to a sheet row", () => {
  assert.deepEqual(bookingSheetRow(booking), [
    5, "2026-12-30 17:00", "Подтверждена", "2027-01-10", "10:00–15:00", "Полигон",
    "Иван Иванов", "+79990000000", "ivan@example.com", "@ivan",
    "Своя", "ВАЗ 2107", "А111АА777", "Привет", "", "сайт",
  ]);
  assert.equal(field({ status: "pending" }, "Статус"), "На рассмотрении");
  assert.equal(field({ status: "rejected" }, "Статус"), "Отклонена");
  assert.equal(field({ status: "cancelled" }, "Статус"), "Отмена");
  assert.equal(field({ source: "admin" }, "Источник"), "админка");
  assert.equal(field({ venue: "dzerzhinsky" }, "Площадка"), "Дзержинский");
});

test("maps rental cars, empty fields and reasons", () => {
  const rental = { car_mode: "rental" as const, fleet_car_name: "Subaru BRZ", fleet_car_plate: "Н756ЕХ797" };
  assert.equal(field(rental, "Тип машины"), "Аренда");
  assert.equal(field(rental, "Машина"), "Subaru BRZ");
  assert.equal(field(rental, "Госномер"), "Н756ЕХ797");
  assert.equal(field({ car_mode: "rental" }, "Машина"), "");
  assert.equal(field({ telegram_nick: null }, "Telegram"), "");
  assert.equal(field({ comment: null }, "Комментарий"), "");
  assert.equal(String(field({ comment: "я".repeat(60000) }, "Комментарий")).length, 10000);

  const reason = "Причина отказа или отмены";
  assert.equal(field({ status: "rejected", reject_reason: "Нет мест" }, reason), "Нет мест");
  assert.equal(field({ status: "cancelled", cancel_reason: "Болеет", session_status: "cancelled" }, reason), "Болеет");
  assert.equal(field({ status: "cancelled", session_status: "cancelled" }, reason), "Занятие отменено");
  assert.equal(field({ session_status: "cancelled" }, reason), "");
});

test("merges a burst of changes into one sync", async () => {
  let runs = 0;
  const queue = createSyncQueue({ run: async () => void runs++, debounceMs: 5 });
  queue.request();
  queue.request();
  queue.request();
  await sleep(40);
  queue.stop();
  assert.equal(runs, 1);
});

test("runs once more after a change during a sync", async () => {
  let runs = 0;
  let release = () => {};
  const queue = createSyncQueue({
    run: async () => {
      runs++;
      if (runs === 1) await new Promise<void>((resolve) => (release = resolve));
    },
    debounceMs: 5,
  });
  queue.request();
  await sleep(30);
  queue.request();
  queue.request();
  await sleep(20);
  assert.equal(runs, 1);
  release();
  await sleep(40);
  queue.stop();
  assert.equal(runs, 2);
});

test("syncs periodically and survives failures", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  let runs = 0;
  const queue = createSyncQueue({
    run: async () => {
      runs++;
      throw new Error("boom");
    },
    debounceMs: 1,
    intervalMs: 15,
  });
  await sleep(100);
  queue.stop();
  assert.ok(runs >= 2);
  assert.deepEqual(log.mock.calls[0].arguments, ["Google Sheets sync failed:", "boom"]);
});

test("stays off without configuration", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const saved = { url: process.env.GOOGLE_SHEETS_URL, secret: process.env.GOOGLE_SERVICE_ACCOUNT_KEY };
  delete process.env.GOOGLE_SHEETS_URL;
  delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  startSheetsSync();
  assert.equal(warn.mock.callCount(), 0);
  process.env.GOOGLE_SERVICE_ACCOUNT_KEY = "x";
  startSheetsSync();
  assert.equal(warn.mock.callCount(), 1);
  assert.equal((globalThis as { ssSheetsSync?: unknown }).ssSheetsSync, undefined);
  requestSheetsSync();
  delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (saved.url !== undefined) process.env.GOOGLE_SHEETS_URL = saved.url;
  if (saved.secret !== undefined) process.env.GOOGLE_SERVICE_ACCOUNT_KEY = saved.secret;
});

async function cleanup() {
  const db = await ensureDb();
  const sessions = "SELECT id FROM sessions WHERE date::text LIKE $1";
  await db.query(`DELETE FROM booking_events WHERE booking_id IN (SELECT id FROM bookings WHERE session_id IN (${sessions}))`, [`${DATE_PREFIX}%`]);
  await db.query(`DELETE FROM bookings WHERE session_id IN (${sessions})`, [`${DATE_PREFIX}%`]);
  await db.query("DELETE FROM sessions WHERE date::text LIKE $1", [`${DATE_PREFIX}%`]);
  await db.query("DELETE FROM students WHERE phone LIKE $1", [`${PHONE_PREFIX}%`]);
  await db.query("DELETE FROM fleet_cars WHERE slug LIKE 'sheets-test-%'");
}

before(cleanup);
after(async () => {
  stopSheetsSync();
  await cleanup();
});

async function createTestSession(day: string) {
  const db = await ensureDb();
  const result = await db.query<{ id: number }>(
    `INSERT INTO sessions (venue, date, start_time, end_time, capacity) VALUES ('dmitrov', $1, '10:00', '15:00', 5) RETURNING id`,
    [DATE_PREFIX + day],
  );
  return result.rows[0].id;
}

function input(sessionId: number) {
  return {
    sessionId,
    fullName: "Иван Иванов",
    phone: PHONE_PREFIX + randomUUID(),
    email: "ivan@example.com",
    telegramNick: "ivan",
    carMode: "own",
    ownMake: "ВАЗ",
    ownPlate: "А111АА777",
    consent: true,
  };
}

test("every booking change requests a sync", async () => {
  const first = await createTestSession("01");
  const second = await createTestSession("02");
  const third = await createTestSession("03");
  const car = await createFleetCar({ name: "Тест", gearbox: "МКПП", image: "/x.webp", slug: "sheets-test-car", plate: "А1" });
  assert.ok("carId" in car);

  let requests = 0;
  (globalThis as { ssSheetsSync?: unknown }).ssSheetsSync = { request: () => requests++, stop() {} };

  async function expectSync<T extends object>(result: Promise<T>, expected = 1) {
    const before = requests;
    const value = await result;
    assert.equal((value as { error?: string }).error, undefined);
    assert.equal(requests - before, expected);
    return value as { bookingId: number };
  }

  const data = input(first);
  const { bookingId } = await expectSync(createSiteBooking(data));
  await expectSync(approveBooking(bookingId));
  await expectSync(approveBooking(bookingId), 0);
  await expectSync(updateBookingDetails(bookingId, { ...data, fullName: "Пётр Петров" }));
  await expectSync(changeBookingCar(bookingId, { carMode: "rental", fleetCarId: car.carId }));
  await expectSync(transferBooking(bookingId, second));
  await expectSync(cancelBooking(bookingId, "Передумал"));
  await expectSync(deleteFleetCar(car.carId));

  const other = await expectSync(createSiteBooking(input(second)));
  await expectSync(rejectBooking(other.bookingId, "Нет"));
  await expectSync(updateSession({ id: second, venue: "dmitrov", date: `${DATE_PREFIX}02`, startTime: "11:00", endTime: "15:00", capacity: 5 }));

  await expectSync(createAdminBooking(input(third)));
  await expectSync(cancelSession(third));
  stopSheetsSync();
});

test("a failed sync does not break booking", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const session = await createTestSession("04");
  startSheetsSync({
    run: async () => {
      throw new Error("offline");
    },
    debounceMs: 1,
  });
  await sleep(20);
  const result = await createSiteBooking(input(session));
  assert.ok("bookingId" in result);
  await sleep(20);
  stopSheetsSync();
  assert.equal(log.mock.callCount(), 2);
});

test("loads bookings in id order with Moscow time", async () => {
  const db = await ensureDb();
  const late = await createTestSession("20");
  const early = await createTestSession("10");
  const a = await createSiteBooking(input(late));
  const b = await createAdminBooking(input(early));
  assert.ok("bookingId" in a && "bookingId" in b);
  await db.query("UPDATE bookings SET created_at = '2026-12-30T22:30:00Z' WHERE id = $1", [a.bookingId]);
  await cancelSession(early);

  const snapshot = await loadSheetSnapshot();
  const rows = snapshot.rows.filter((row) => row[0] === a.bookingId || row[0] === b.bookingId);
  assert.deepEqual(rows.map((row) => row[0]), [a.bookingId, b.bookingId]);
  assert.equal(rows[0][1], "2026-12-31 01:30");
  assert.equal(rows[0][3], `${DATE_PREFIX}20`);
  assert.equal(rows[1][14], "Занятие отменено");
});

test("syncs from different instances run one at a time", async () => {
  const order: string[] = [];
  const first = syncSheets(async () => {
    order.push("first start");
    await sleep(50);
    order.push("first end");
    throw new Error("offline");
  });
  await assert.rejects(first, /offline/);
  await Promise.all(
    ["a", "b"].map((name) =>
      syncSheets(async () => {
        order.push(`${name} start`);
        await sleep(30);
        order.push(`${name} end`);
      }),
    ),
  );
  assert.deepEqual(order.slice(2).map((step) => step.split(" ")[1]), ["start", "end", "start", "end"]);
});
