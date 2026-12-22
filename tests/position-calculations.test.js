import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateAnnualizedYield,
  calculateAverageWeeklyYield,
  calculatePositionPeriods,
} from "../src/position-calculations.js";

const now = new Date("2026-06-15T12:00:00.000Z");
const position = { id: "p1", measurementType: "token" };

function snapshot(id, date, quantity, price, extra = {}) {
  return { id, positionId: "p1", date, quantity, price, valueUsd: null, deposit: 0, withdrawal: 0, ...extra };
}

test("token yield excludes deposits and withdrawals; total return compounds price change", () => {
  const snapshots = [
    snapshot("start", "2026-06-08T12:00:00.000Z", 100, 2),
    snapshot("end", now.toISOString(), 125, 2.2, { deposit: 20, withdrawal: 5 }),
  ];
  const result = calculatePositionPeriods(position, snapshots, now)[0];
  assert.ok(Math.abs(result.yieldPercent - 10) < 1e-10);
  assert.ok(Math.abs(result.priceChangePercent - 10) < 1e-10);
  assert.ok(Math.abs(result.totalReturnPercent - 21) < 1e-10);
  assert.equal(result.actualDays, 7);
});

test("negative yield and falling price produce a negative compounded return", () => {
  const snapshots = [
    snapshot("start", "2026-06-08T12:00:00.000Z", 100, 2),
    snapshot("end", now.toISOString(), 90, 1.8),
  ];
  const result = calculatePositionPeriods(position, snapshots, now)[0];
  assert.ok(Math.abs(result.yieldPercent + 10) < 1e-10);
  assert.ok(Math.abs(result.priceChangePercent + 10) < 1e-10);
  assert.ok(Math.abs(result.totalReturnPercent - -19) < 1e-10);
});

test("USD position changes are flow-adjusted performance, not yield", () => {
  const usdPosition = { id: "usd", measurementType: "value" };
  const snapshots = [
    { id: "s", positionId: "usd", date: "2026-06-08T12:00:00.000Z", valueUsd: 1000 },
    { id: "e", positionId: "usd", date: now.toISOString(), valueUsd: 1300, deposit: 200, withdrawal: 0 },
  ];
  const result = calculatePositionPeriods(usdPosition, snapshots, now)[0];
  assert.equal(result.yieldPercent, null);
  assert.ok(Math.abs(result.totalReturnPercent - 10) < 1e-10);
});

test("USD withdrawal is excluded from return as an external capital movement", () => {
  const usdPosition = { id: "usd", measurementType: "value" };
  const snapshots = [
    { id: "s", positionId: "usd", date: "2026-06-08T12:00:00.000Z", valueUsd: 1000 },
    { id: "e", positionId: "usd", date: now.toISOString(), valueUsd: 800, deposit: 0, withdrawal: 100 },
  ];
  const result = calculatePositionPeriods(usdPosition, snapshots, now)[0];
  assert.ok(Math.abs(result.totalReturnPercent + 10) < 1e-10);
});

test("uses closest earlier snapshot and reports its actual measurement period", () => {
  const snapshots = [
    snapshot("baseline", "2026-06-07T12:00:00.000Z", 100, 2),
    snapshot("end", now.toISOString(), 110, 2),
  ];
  const period = calculatePositionPeriods(position, snapshots, now)[0];
  assert.equal(period.startSnapshot.id, "baseline");
  assert.equal(period.actualDays, 8);
});

test("missing baseline, quantity, or price does not produce invented returns", () => {
  const missingBaseline = [snapshot("today", now.toISOString(), 100, 2)];
  assert.equal(calculatePositionPeriods(position, missingBaseline, now)[0].yieldPercent, null);

  const missingQuantity = [
    snapshot("s", "2026-06-08T12:00:00.000Z", null, 2),
    snapshot("e", now.toISOString(), 100, 2),
  ];
  assert.equal(calculatePositionPeriods(position, missingQuantity, now)[0].yieldPercent, null);

  const missingPrice = [
    snapshot("s", "2026-06-08T12:00:00.000Z", 100, null),
    snapshot("e", now.toISOString(), 105, 2),
  ];
  assert.equal(calculatePositionPeriods(position, missingPrice, now)[0].totalReturnPercent, null);
});

test("average weekly yield compounds observed interval yields; APY is geometric", () => {
  const snapshots = [
    snapshot("a", "2026-06-01T12:00:00.000Z", 100, 1),
    snapshot("b", "2026-06-08T12:00:00.000Z", 110, 1),
    snapshot("c", "2026-06-15T12:00:00.000Z", 121, 1),
  ];
  assert.ok(Math.abs(calculateAverageWeeklyYield(position, snapshots, now) - 10) < 1e-10);
  assert.ok(Math.abs(calculateAnnualizedYield(position, snapshots, now) - ((1.1 ** (365 / 7) - 1) * 100)) < 1e-8);
});

test("USD positions do not receive yield or annualized-yield claims", () => {
  const usdPosition = { id: "usd", measurementType: "value" };
  const snapshots = [
    { id: "a", positionId: "usd", date: "2026-06-01T12:00:00.000Z", valueUsd: 100 },
    { id: "b", positionId: "usd", date: now.toISOString(), valueUsd: 110 },
  ];
  assert.equal(calculateAverageWeeklyYield(usdPosition, snapshots, now), null);
  assert.equal(calculateAnnualizedYield(usdPosition, snapshots, now), null);
});
