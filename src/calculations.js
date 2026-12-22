export const DAY_MS = 24 * 60 * 60 * 1000;
const START_SNAPSHOT_TOLERANCE_MS = 60 * 1000;

export function getPeriodBounds(now = new Date()) {
  const end = now.getTime();
  const yearStart = Date.UTC(now.getUTCFullYear(), 0, 1);
  return [
    { key: "7d", label: "7 days", start: end - 7 * DAY_MS, end },
    { key: "30d", label: "30 days", start: end - 30 * DAY_MS, end },
    { key: "ytd", label: "YTD", start: yearStart, end },
  ];
}

function latestAtOrBefore(snapshots, timestamp) {
  return snapshots
    .filter((snapshot) => Date.parse(snapshot.timestamp) <= timestamp)
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0] ?? null;
}

function validPositive(value) {
  return Number.isFinite(value) && value > 0;
}

function apyFor(yieldRate, elapsedDays) {
  if (!Number.isFinite(yieldRate) || yieldRate <= -1 || elapsedDays <= 0) return null;
  return (Math.pow(1 + yieldRate, 365 / elapsedDays) - 1) * 100;
}

export function calculatePeriod(asset, period, now = new Date()) {
  const start = latestAtOrBefore(asset.snapshots ?? [], period.start);
  const end = latestAtOrBefore(asset.snapshots ?? [], Math.min(period.end, now.getTime()));
  const unavailable = {
    yieldPercent: null,
    yieldAmount: null,
    priceChangePercent: null,
    totalReturnPercent: null,
    apyPercent: null,
    startSnapshot: start,
    endSnapshot: end,
  };
  if (!start || !end || start === end ||
    period.start - Date.parse(start.timestamp) > START_SNAPSHOT_TOLERANCE_MS) return unavailable;

  const startPrice = Number(start.price);
  const endPrice = Number(end.price);
  const priceChangePercent = validPositive(startPrice) && validPositive(endPrice)
    ? (endPrice / startPrice - 1) * 100
    : null;
  let yieldPercent = null;
  let yieldAmount = null;
  const endTime = Date.parse(end.timestamp);
  const periodDuration = endTime - period.start;
  const flows = (asset.flows ?? []).filter((flow) => {
    const time = Date.parse(flow.timestamp);
    return time > Date.parse(start.timestamp) && time <= endTime;
  });
  const weightedFlowQuantity = flows.reduce((total, flow) => {
    const time = Date.parse(flow.timestamp);
    const remainingWeight = time <= period.start ? 1 : periodDuration > 0
      ? (endTime - time) / periodDuration
      : 0;
    return total + (flow.type === "deposit" ? 1 : -1) * Number(flow.quantity) * remainingWeight;
  }, 0);

  if (asset.mechanism === "accumulating") {
    const startRate = Number(start.exchangeRate);
    const endRate = Number(end.exchangeRate);
    if (validPositive(startRate) && validPositive(endRate)) {
      yieldPercent = (endRate / startRate - 1) * 100;
    }
  } else if (asset.mechanism === "rebasing") {
    const startQuantity = Number(start.quantity);
    const endQuantity = Number(end.quantity);
    if (Number.isFinite(startQuantity) && startQuantity > 0 && Number.isFinite(endQuantity)) {
      const netExternalQuantity = flows.reduce((total, flow) => {
        const quantity = Number(flow.quantity);
        return total + (flow.type === "deposit" ? quantity : -quantity);
      }, 0);
      yieldAmount = endQuantity - startQuantity - netExternalQuantity;
      const weightedCapital = startQuantity + weightedFlowQuantity;
      if (validPositive(weightedCapital)) yieldPercent = (yieldAmount / weightedCapital) * 100;
    }
  } else if (asset.mechanism === "distributing" || asset.mechanism === "manual") {
    const initialValue = Number(start.quantity) * startPrice;
    const events = (asset.rewards ?? []).filter((reward) => {
      const time = Date.parse(reward.timestamp);
      return time > period.start && time <= endTime;
    });
    const weightedCashFlows = flows.reduce((total, flow) => {
      const quantity = Number(flow.quantity);
      const price = Number(flow.price);
      const time = Date.parse(flow.timestamp);
      const remainingWeight = time <= period.start ? 1 : periodDuration > 0
        ? (endTime - time) / periodDuration
        : 0;
      const sign = flow.type === "deposit" ? 1 : -1;
      return total + sign * quantity * price * remainingWeight;
    }, 0);
    const weightedCapital = initialValue + weightedCashFlows;
    if (validPositive(initialValue) && events.length > 0 &&
      validPositive(weightedCapital) &&
      flows.every((flow) => Number.isFinite(Number(flow.quantity)) && validPositive(Number(flow.price))) &&
      events.every((event) => Number.isFinite(Number(event.quantity)) && validPositive(Number(event.price)))) {
      yieldAmount = events.reduce((total, event) => total + Number(event.quantity), 0);
      const rewardValue = events.reduce((total, event) => total + Number(event.quantity) * Number(event.price), 0);
      yieldPercent = (rewardValue / weightedCapital) * 100;
    }
  }

  const totalReturnPercent = yieldPercent !== null && priceChangePercent !== null
    ? ((1 + yieldPercent / 100) * (1 + priceChangePercent / 100) - 1) * 100
    : null;
  const elapsedDays = (endTime - period.start) / DAY_MS;
  return {
    yieldPercent,
    yieldAmount,
    priceChangePercent,
    totalReturnPercent,
    apyPercent: apyFor(yieldPercent / 100, elapsedDays),
    startSnapshot: start,
    endSnapshot: end,
  };
}

export function calculateAllPeriods(asset, now = new Date()) {
  return getPeriodBounds(now).map((period) => ({
    ...period,
    ...calculatePeriod(asset, period, now),
  }));
}

export function calculateDailyPriceChange(asset, now = new Date()) {
  const boundary = now.getTime() - DAY_MS;
  const end = latestAtOrBefore(asset.snapshots ?? [], now.getTime());
  const start = latestAtOrBefore(asset.snapshots ?? [], boundary);
  if (!start || !end || start === end || !validPositive(Number(start.price)) || !validPositive(Number(end.price))) {
    return null;
  }
  if (boundary - Date.parse(start.timestamp) > START_SNAPSHOT_TOLERANCE_MS ||
    now.getTime() - Date.parse(end.timestamp) > DAY_MS) return null;
  return (Number(end.price) / Number(start.price) - 1) * 100;
}
