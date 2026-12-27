import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatDayNumber,
  formatMonthHeading,
  formatTimeRange,
  formatWeekday,
  groupPublicSessionsByMonth,
  polygonDescription,
  venueLabel,
} from "./content.ts";
import type { PublicSession } from "./booking/sessions.ts";

function session(partial: Partial<PublicSession> & Pick<PublicSession, "id" | "date">): PublicSession {
  return {
    venue: "dmitrov",
    startTime: "10:00",
    endTime: "15:00",
    capacity: 9,
    status: "open",
    occupyingCount: 0,
    isFull: false,
    ended: false,
    ...partial,
  };
}

test("public schedule labels and month headings match the brief", () => {
  assert.equal(venueLabel("dmitrov"), "Полигон");
  assert.equal(venueLabel("dzerzhinsky"), "Дзержинский");
  assert.equal(formatMonthHeading("2027-01-10"), "Январь 2027");
  assert.equal(formatWeekday("2026-12-27"), "Воскресенье");
  assert.equal(formatDayNumber("2026-12-27"), "27");
  assert.equal(formatTimeRange("10:00", "15:00"), "10:00–15:00");
  assert.equal(polygonDescription("dmitrov"), "Слалом, дуги, горная дорога");
  assert.equal(polygonDescription("dzerzhinsky"), undefined);
});

test("groupPublicSessionsByMonth keeps session order and month headings", () => {
  const groups = groupPublicSessionsByMonth([
    session({ id: 1, date: "2026-12-27" }),
    session({ id: 2, date: "2027-01-10", venue: "dzerzhinsky", startTime: "21:00", endTime: "23:00" }),
    session({ id: 3, date: "2027-01-11" }),
  ]);
  assert.deepEqual(
    groups.map((group) => ({ heading: group.heading, ids: group.sessions.map((item) => item.id) })),
    [
      { heading: "Декабрь 2026", ids: [1] },
      { heading: "Январь 2027", ids: [2, 3] },
    ],
  );
});
