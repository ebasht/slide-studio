import assert from "node:assert/strict";
import test from "node:test";
import {
  addMonths,
  publicScheduleRange,
  resolveScheduleMonthOffset,
  resolveScheduleVenue,
  schedulePageHref,
} from "./week.ts";

test("addMonths keeps the day and clamps to the last day of the target month", () => {
  assert.equal(addMonths("2026-12-27", 1), "2027-01-27");
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonths("2024-01-31", 1), "2024-02-29");
});

test("publicScheduleRange starts today and covers one month ahead", () => {
  const now = new Date("2026-12-27T12:00:00Z");
  assert.deepEqual(publicScheduleRange(0, now), { from: "2026-12-27", to: "2027-01-27" });
  assert.deepEqual(publicScheduleRange(1, now), { from: "2027-01-28", to: "2027-02-27" });
});

test("resolveScheduleMonthOffset accepts only non-negative integers", () => {
  assert.equal(resolveScheduleMonthOffset(undefined), 0);
  assert.equal(resolveScheduleMonthOffset("2"), 2);
  assert.equal(resolveScheduleMonthOffset("-1"), 0);
  assert.equal(resolveScheduleMonthOffset("nope"), 0);
});

test("schedule venue tabs default to Dmitrov and keep month in the link", () => {
  assert.equal(resolveScheduleVenue(undefined), "dmitrov");
  assert.equal(resolveScheduleVenue("dzerzhinsky"), "dzerzhinsky");
  assert.equal(resolveScheduleVenue("other"), "dmitrov");
  assert.equal(schedulePageHref("/schedule", { venue: "dmitrov" }), "/schedule");
  assert.equal(
    schedulePageHref("/schedule", { month: 1, venue: "dzerzhinsky" }),
    "/schedule?month=1&venue=dzerzhinsky",
  );
  assert.equal(schedulePageHref("/admin/schedule", { venue: "dzerzhinsky" }), "/admin/schedule?venue=dzerzhinsky");
});
