import { DAY_MS, getPeriodBounds } from "./calculations.js";

function validNumber(value) {
  return Number.isFinite(Number(value));
}

function sortedSnapshots(snapshots) {
  return [...snapshots].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

function snapshotAtOrBefore(snapshots, timestamp) {
  return [...snapshots]
    .filter((snapshot) => Date.parse(snapshot.date) <= timestamp)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0] ?? null;
}

function rangeSnapshots(position, allSnapshots, target, now) {
  const snapshots = sortedSnapshots(allSnapshots.filter((item) => item.positionId === position.id));
  const start = snapshotAtOrBefore(snapshots, target);
  const end = snapshotAtOrBefore(snapshots, now.getTime());
  if (!start || !end || start.id === end.id || Date.parse(end.date) <= Date.parse(start.date)) return null;
  return { start, end, snapshots };
}

function periodFlows(snapshots, start, end, measurementType, duration) {
  const transactions = snapshots.filter((snapshot) =>
    Date.parse(snapshot.date) > Date.parse(start.date) &&
    Date.parse(snapshot.date) <= Date.parse(end.date));
  let net = 0;
  let weighted = 0;
  for (const snapshot of transactions) {
    const deposit = Number(snapshot.deposit ?? 0);
    const withdrawal = Number(snapshot.withdrawal ?? 0);
    if (!Number.isFinite(deposit) || deposit < 0 || !Number.isFinite(withdrawal) || withdrawal < 0) return null;
    const amount = measurementType === "token"
      ? deposit - withdrawal
      : Number(snapshot.depositUsd ?? deposit) - Number(snapshot.withdrawalUsd ?? withdrawal);
    const weight = duration > 0
      ? (Date.parse(end.date) - Date.parse(snapshot.date)) / duration
      : 0;
    net += amount;
    weighted += amount * weight;
  }
  return { net, weighted };
}

export function calculatePositionPeriod(position, allSnapshots, period, now = new Date()) {
  const range = rangeSnapshots(position, allSnapshots, period.start, now);
  const unavailable = {
    measurementType: position.measurementType,
    yieldPercent: null,
    priceChangePercent: null,
    totalReturnPercent: null,
    yieldAmount: null,
    startSnapshot: range?.start ?? null,
    endSnapshot: range?.end ?? null,
    actualDays: null,
  };
  if (!range) return unavailable;
  const { start, end, snapshots } = range;
  const rawStart = position.measurementType === "token" ? start.quantity : start.valueUsd;
  const rawEnd = position.measurementType === "token" ? end.quantity : end.valueUsd;
  const startValue = Number(rawStart);
  const endValue = Number(rawEnd);
  if (rawStart === null || rawStart === undefined || rawEnd === null || rawEnd === undefined) return unavailable;
  if (!Number.isFinite(startValue) || startValue <= 0 ||
    !Number.isFinite(endValue) || endValue < 0) return unavailable;

  const duration = Date.parse(end.date) - Date.parse(start.date);
  const actualDays = duration / DAY_MS;
  const flows = periodFlows(snapshots, start, end, position.measurementType, duration);
  if (!flows) return unavailable;

  if (position.measurementType === "value") {
    const weightedCapital = startValue + flows.weighted;
    if (weightedCapital <= 0) return { ...unavailable, startSnapshot: start, endSnapshot: end, actualDays };
    const netGain = endValue - startValue - flows.net;
    return {
      ...unavailable,
      yieldPercent: null,
      totalReturnPercent: (netGain / weightedCapital) * 100,
      startSnapshot: start,
      endSnapshot: end,
      actualDays,
      netChangeUsd: netGain,
    };
  }

  const yieldAmount = endValue - startValue - flows.net;
  const yieldPercent = (yieldAmount / startValue) * 100;
  const startPrice = Number(start.price);
  const endPrice = Number(end.price);
  const priceChangePercent = Number.isFinite(startPrice) && startPrice > 0 &&
    Number.isFinite(endPrice) && endPrice > 0
    ? (endPrice / startPrice - 1) * 100
    : null;
  return {
    ...unavailable,
    yieldPercent,
    priceChangePercent,
    totalReturnPercent: priceChangePercent === null
      ? null
      : ((1 + yieldPercent / 100) * (1 + priceChangePercent / 100) - 1) * 100,
    yieldAmount,
    startSnapshot: start,
    endSnapshot: end,
    actualDays,
  };
}

export function calculatePositionPeriods(position, snapshots, now = new Date()) {
  return getPeriodBounds(now).map((period) => ({
    ...period,
    ...calculatePositionPeriod(position, snapshots, period, now),
  }));
}

export function calculateAverageWeeklyYield(position, snapshots, now = new Date()) {
  if (position.measurementType !== "token") return null;
  const history = sortedSnapshots(snapshots.filter((item) => item.positionId === position.id))
    .filter((item) => Date.parse(item.date) <= now.getTime());
  if (history.length < 2) return null;
  let product = 1;
  let totalDays = 0;
  let intervals = 0;
  for (let index = 1; index < history.length; index += 1) {
    const start = history[index - 1];
    const end = history[index];
    const startQuantity = Number(start.quantity);
    const endQuantity = Number(end.quantity);
    const duration = Date.parse(end.date) - Date.parse(start.date);
    if (!Number.isFinite(startQuantity) || startQuantity <= 0 ||
      !Number.isFinite(endQuantity) || duration <= 0) continue;
    const deposit = Number(end.deposit ?? 0);
    const withdrawal = Number(end.withdrawal ?? 0);
    if (!Number.isFinite(deposit) || deposit < 0 || !Number.isFinite(withdrawal) || withdrawal < 0) continue;
    const rate = (endQuantity - startQuantity - deposit + withdrawal) / startQuantity;
    if (rate <= -1) return null;
    product *= 1 + rate;
    totalDays += duration / DAY_MS;
    intervals += 1;
  }
  if (!intervals || !totalDays) return null;
  return (Math.pow(product, 7 / totalDays) - 1) * 100;
}

export function calculateAnnualizedYield(position, snapshots, now = new Date()) {
  const weekly = calculateAverageWeeklyYield(position, snapshots, now);
  if (weekly === null || weekly <= -100) return null;
  return (Math.pow(1 + weekly / 100, 365 / 7) - 1) * 100;
}

export function getPositionSnapshotSeries(position, snapshots) {
  return sortedSnapshots(snapshots.filter((item) => item.positionId === position.id));
}
