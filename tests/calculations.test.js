import test from "node:test";
import assert from "node:assert/strict";
import { getPeriodBounds } from "../src/calculations.js";

test("performance periods use 7 days, 30 days, and UTC January 1", () => {
  const now = new Date("2026-06-15T12:00:00.000Z");
  const periods = getPeriodBounds(now);
  assert.equal(periods[0].start, now.getTime() - 7 * 86_400_000);
  assert.equal(periods[1].start, now.getTime() - 30 * 86_400_000);
  assert.equal(new Date(periods[2].start).toISOString(), "2026-01-01T00:00:00.000Z");
});

test("YTD boundary remains UTC across local timezones", () => {
  const now = new Date("2026-01-01T00:15:00.000Z");
  assert.equal(new Date(getPeriodBounds(now)[2].start).toISOString(), "2026-01-01T00:00:00.000Z");
});
