import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultCapacity, defaultTimes, sessionHasEnded, sessionsOverlap } from "./time.ts";

test("same-day sessions overlap when ranges intersect", () => {
  assert.equal(
    sessionsOverlap(
      { date: "2027-01-17", startTime: "10:00", endTime: "15:00" },
      { date: "2027-01-17", startTime: "14:00", endTime: "16:00" },
    ),
    true,
  );
});

test("same-day sessions do not overlap when one ends as the other starts", () => {
  assert.equal(
    sessionsOverlap(
      { date: "2027-01-17", startTime: "10:00", endTime: "15:00" },
      { date: "2027-01-17", startTime: "15:00", endTime: "17:00" },
    ),
    false,
  );
});

test("sessions on different dates do not overlap", () => {
  assert.equal(
    sessionsOverlap(
      { date: "2027-01-17", startTime: "10:00", endTime: "15:00" },
      { date: "2027-01-18", startTime: "10:00", endTime: "15:00" },
    ),
    false,
  );
});

test("polygon defaults", () => {
  assert.deepEqual(defaultTimes("dmitrov"), { startTime: "10:00", endTime: "15:00" });
  assert.equal(defaultCapacity("dmitrov"), 9);
});

test("dzerzhinsky defaults", () => {
  assert.deepEqual(defaultTimes("dzerzhinsky"), { startTime: "21:00", endTime: "23:00" });
  assert.equal(defaultCapacity("dzerzhinsky"), 3);
});

test("sessionHasEnded uses Europe/Moscow", () => {
  const session = { date: "2027-01-17", endTime: "15:00" };
  assert.equal(sessionHasEnded(session, new Date("2027-01-17T11:59:00.000Z")), false);
  assert.equal(sessionHasEnded(session, new Date("2027-01-17T12:00:00.000Z")), true);
});
