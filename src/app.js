import { calculatePositionPeriods, calculateAverageWeeklyYield, calculateAnnualizedYield, getPositionSnapshotSeries } from "./position-calculations.js";
import { escapeHtml, formatMoney, formatNumber, formatPercent } from "./format.js";
import { loadData, newId, saveData } from "./storage.js";

const app = document.querySelector("#app");
const dialog = document.querySelector("#dialog");
let data;
let sortMode = "yield";
let chartMetric = "value";

try {
  data = loadData();
  render();
} catch (error) {
  app.innerHTML = `<main class="error-state"><h1>Yield Haven could not load</h1><p>${escapeHtml(error.message)}</p></main>`;
}

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => console.error("Offline support could not be enabled.", error));
  });
}

window.addEventListener("hashchange", render);

function persist() {
  saveData(data);
}

function currentLocalDate() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function dateToIso(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Choose a valid date.");
  const parsed = new Date(`${date}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error("Choose a valid date.");
  }
  return parsed.toISOString();
}

function displayDate(date) {
  if (!date) return "—";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(date));
}

function getPosition(id) {
  return data.positions.find((position) => position.id === id);
}

function getSnapshots(position) {
  return getPositionSnapshotSeries(position, data.snapshots);
}

function getLatest(position) {
  return getSnapshots(position).at(-1) ?? null;
}

function render() {
  const match = location.hash.match(/^#\/position\/([^/]+)$/);
  if (match) {
    const position = getPosition(decodeURIComponent(match[1]));
    if (position) {
      renderDetail(position);
      return;
    }
  }
  renderDashboard();
}

function renderDashboard() {
  const positions = [...data.positions];
  positions.sort((left, right) => comparePositions(left, right));
  app.innerHTML = `
    <header class="topbar"><a class="brand" href="#"><span class="brand-icon">Y</span>yield<span>haven</span></a><span class="local-badge"><i></i> Saved on this device</span></header>
    <main>
      <section class="hero"><div><p class="eyebrow">YOUR WEEKLY CHECK-IN</p><h1>Yield, at a glance.</h1><p class="hero-copy">A simple weekly snapshot of what your DeFi positions are actually doing.</p></div><button class="button button-primary" data-action="add-position">＋ Add position</button></section>
      <section class="section-heading"><div><p class="eyebrow">POSITIONS</p><h2>My positions <span class="count-pill">${positions.length}</span></h2></div>
        <label class="sort-control">Sort by <select id="sort-mode" aria-label="Sort positions"><option value="yield" ${sortMode === "yield" ? "selected" : ""}>7d yield</option><option value="value" ${sortMode === "value" ? "selected" : ""}>Current value</option><option value="performance" ${sortMode === "performance" ? "selected" : ""}>7d performance</option><option value="name" ${sortMode === "name" ? "selected" : ""}>Name</option></select></label>
      </section>
      <section class="position-table-wrap">
        <table class="position-table">
          <thead><tr><th>Position</th><th>Balance</th><th>Current value</th><th>7d yield / performance</th><th>30d yield</th><th>YTD yield</th><th>Annualized yield*</th></tr></thead>
          <tbody>${positions.map(dashboardRow).join("") || `<tr><td class="empty-cell" colspan="7"><div class="empty-state"><div class="empty-icon">＋</div><h3>No positions yet</h3><p>Create a position, then record your first weekly balance and price.</p><button class="button button-primary" data-action="add-position">Add your first position</button></div></td></tr>`}</tbody>
        </table>
      </section>
      <p class="table-footnote">*Annualized from observed average weekly token yield; estimate, not realized return. USD positions show total performance, not yield.</p>
      ${positions.length ? `<aside class="notice"><span class="notice-icon">i</span><p><strong>One quick update each week.</strong> Open a position to enter this week’s balance, current price, and any deposits or withdrawals.</p></aside>` : ""}
      <footer>Yield Haven <span>·</span> Manual prices <span>·</span> Data stays in this browser</footer>
    </main>`;
}

function dashboardRow(position) {
  const periods = calculatePositionPeriods(position, data.snapshots);
  const latest = getLatest(position);
  const currentValue = position.measurementType === "token"
    ? Number(latest?.quantity) * Number(latest?.price)
    : Number(latest?.valueUsd);
  const yield7 = periods[0].yieldPercent;
  const total7 = periods[0].totalReturnPercent;
  const value = Number.isFinite(currentValue) ? currentValue : null;
  return `<tr class="position-tr">
    <td><a class="position-name" href="#/position/${encodeURIComponent(position.id)}"><span class="coin-mark">${escapeHtml((position.ticker || "?").slice(0, 1))}</span><span><strong>${escapeHtml(position.name)}</strong><small>${escapeHtml(position.protocol || "Independent")} · ${escapeHtml(position.ticker)} · ${position.measurementType === "token" ? "Token balance" : "USD value"}</small></span></a></td>
    <td data-label="Balance">${position.measurementType === "token" ? `${formatNumber(Number(latest?.quantity))} <small>${escapeHtml(position.ticker)}</small>` : "—"}</td>
    <td data-label="Current value" class="money-cell">${formatMoney(value)}</td>
    <td data-label="7d yield / performance"><strong class="${changeClass(yield7)}">${formatPercent(yield7)}</strong><small class="cell-sub ${changeClass(total7)}">${position.measurementType === "value" ? "performance " : "total "}${formatPercent(total7)}</small></td>
    <td data-label="30d yield">${position.measurementType === "token" ? `<strong class="${changeClass(periods[1].yieldPercent)}">${formatPercent(periods[1].yieldPercent)}</strong>` : `<small class="muted">Performance ${formatPercent(periods[1].totalReturnPercent)}</small>`}</td>
    <td data-label="YTD yield">${position.measurementType === "token" ? `<strong class="${changeClass(periods[2].yieldPercent)}">${formatPercent(periods[2].yieldPercent)}</strong>` : `<small class="muted">Performance ${formatPercent(periods[2].totalReturnPercent)}</small>`}</td>
    <td data-label="Annualized yield">${position.measurementType === "token" ? `<strong class="${changeClass(calculateAnnualizedYield(position, data.snapshots))}">${formatPercent(calculateAnnualizedYield(position, data.snapshots))}</strong>` : `<small class="muted">Not yield</small>`}</td>
  </tr>`;
}

function comparePositions(left, right) {
  const leftPeriods = calculatePositionPeriods(left, data.snapshots);
  const rightPeriods = calculatePositionPeriods(right, data.snapshots);
  const leftLatest = getLatest(left);
  const rightLatest = getLatest(right);
  if (sortMode === "name") return left.name.localeCompare(right.name);
  if (sortMode === "value") return positionValue(right, rightLatest) - positionValue(left, leftLatest);
  if (sortMode === "performance") return (rightPeriods[0].totalReturnPercent ?? -Infinity) - (leftPeriods[0].totalReturnPercent ?? -Infinity);
  return (rightPeriods[0].yieldPercent ?? -Infinity) - (leftPeriods[0].yieldPercent ?? -Infinity);
}

function positionValue(position, snapshot) {
  if (!snapshot) return -Infinity;
  const rawValue = position.measurementType === "token" ? snapshot.quantity : snapshot.valueUsd;
  const value = position.measurementType === "token"
    ? snapshot.quantity === null || snapshot.quantity === undefined ||
      snapshot.price === null || snapshot.price === undefined
      ? NaN
      : Number(snapshot.quantity) * Number(snapshot.price)
    : rawValue === null || rawValue === undefined ? NaN : Number(rawValue);
  return Number.isFinite(value) ? value : -Infinity;
}

function renderDetail(position) {
  const snapshots = getSnapshots(position);
  const latest = snapshots.at(-1);
  const periods = calculatePositionPeriods(position, data.snapshots);
  const current = positionValue(position, latest);
  const weekly = calculateAverageWeeklyYield(position, data.snapshots);
  const apy = calculateAnnualizedYield(position, data.snapshots);
  const chartValues = snapshots.map((snapshot, index) => ({
    date: snapshot.date,
    value: chartMetric === "quantity" ? snapshot.quantity === null ? NaN : Number(snapshot.quantity)
      : chartMetric === "price" ? snapshot.price === null ? NaN : Number(snapshot.price)
        : chartMetric === "yield" ? cumulativeYield(snapshots, index)
          : positionValue(position, snapshot),
  })).filter((item) => Number.isFinite(item.value));
  const history = snapshots.map((snapshot) => {
    const result = resultBetween(position, snapshots, snapshot);
    return `<tr><td>${displayDate(snapshot.date)}</td><td>${position.measurementType === "token" ? formatNumber(Number(snapshot.quantity)) : formatMoney(Number(snapshot.valueUsd))}</td><td>${position.measurementType === "token" ? formatMoney(Number(snapshot.price)) : "—"}</td><td>${snapshot.deposit ? `+${formatNumber(Number(snapshot.deposit))} ${position.measurementType === "token" ? escapeHtml(position.ticker) : "USD"}` : "—"}</td><td>${snapshot.withdrawal ? `−${formatNumber(Number(snapshot.withdrawal))} ${position.measurementType === "token" ? escapeHtml(position.ticker) : "USD"}` : "—"}</td><td class="${changeClass(result)}">${formatPercent(result)}</td><td>${escapeHtml(snapshot.notes || "—")}</td><td class="history-actions"><button class="text-button" data-action="edit-snapshot" data-id="${escapeHtml(snapshot.id)}">Edit</button><button class="text-button danger-text" data-action="delete-snapshot" data-id="${escapeHtml(snapshot.id)}">Delete</button></td></tr>`;
  }).join("");

  app.innerHTML = `
    <header class="topbar"><a class="brand" href="#"><span class="brand-icon">Y</span>yield<span>haven</span></a><a class="back-link" href="#">← Dashboard</a></header>
    <main class="detail-main">
      <section class="detail-title"><div><p class="eyebrow">${escapeHtml(position.protocol || "INDEPENDENT")} · ${position.measurementType === "token" ? "TOKEN BALANCE" : "USD POSITION VALUE"}</p><h1>${escapeHtml(position.name)} <span class="ticker-tag">${escapeHtml(position.ticker)}</span></h1><p class="subdued">${position.protocol ? `${escapeHtml(position.protocol)} · ` : ""}${snapshots.length} weekly ${snapshots.length === 1 ? "snapshot" : "snapshots"}</p></div><div class="actions"><button class="button button-secondary" data-action="edit-position" data-id="${escapeHtml(position.id)}">Edit position</button><button class="button button-primary" data-action="add-snapshot" data-id="${escapeHtml(position.id)}">＋ Add weekly snapshot</button></div></section>
      <section class="detail-summary">
        <article class="summary-card"><small>Current balance</small><strong>${position.measurementType === "token" ? `${formatNumber(Number(latest?.quantity))} ${escapeHtml(position.ticker)}` : "USD-valued"}</strong><span>Latest snapshot · ${displayDate(latest?.date)}</span></article>
        <article class="summary-card"><small>Current value</small><strong>${formatMoney(current)}</strong><span>${position.measurementType === "token" ? `Price ${formatMoney(Number(latest?.price))}` : "Entered directly"}</span></article>
        <article class="summary-card"><small>Average weekly yield</small><strong class="${changeClass(weekly)}">${position.measurementType === "token" ? formatPercent(weekly) : "—"}</strong><span>${position.measurementType === "token" ? "Geometric · observed history" : "USD value changes are performance, not yield"}</span></article>
        <article class="summary-card"><small>Annualized yield · estimate</small><strong class="${changeClass(apy)}">${position.measurementType === "token" ? formatPercent(apy) : "—"}</strong><span>${position.measurementType === "token" ? "Geometric APY · not realized return" : "No yield claim for USD positions"}</span></article>
      </section>
      <section class="section-heading"><div><p class="eyebrow">PERFORMANCE</p><h2>${position.measurementType === "token" ? "Yield & return" : "Total position performance"}</h2></div></section>
      <div class="performance-wrap"><table class="performance-table"><thead><tr><th>Period</th><th>${position.measurementType === "token" ? "Yield" : "Total performance"}</th>${position.measurementType === "token" ? "<th>Price change</th><th>Total return</th>" : ""}<th>Actual measurement period</th></tr></thead><tbody>${periods.map((period) => `<tr><th>${period.label}</th><td class="${changeClass(position.measurementType === "token" ? period.yieldPercent : period.totalReturnPercent)}">${formatPercent(position.measurementType === "token" ? period.yieldPercent : period.totalReturnPercent)}${position.measurementType === "value" ? " performance" : ""}</td>${position.measurementType === "token" ? `<td class="${changeClass(period.priceChangePercent)}">${formatPercent(period.priceChangePercent)}</td><td class="${changeClass(period.totalReturnPercent)}">${formatPercent(period.totalReturnPercent)}</td>` : ""}<td>${period.startSnapshot ? `${displayDate(period.startSnapshot.date)} – ${displayDate(period.endSnapshot.date)} (${period.actualDays.toFixed(1)} days)` : "Insufficient history"}</td></tr>`).join("")}</tbody></table></div>
      <p class="formula-note">Each period uses the closest snapshot on or before its target date; the actual dates used are shown. Deposits and withdrawals are excluded from performance. Missing values are not estimated.</p>
      <section class="section-heading chart-heading"><div><p class="eyebrow">HISTORY</p><h2>Position history</h2></div><label class="sort-control">Chart <select id="chart-metric" aria-label="Chart metric"><option value="value" ${chartMetric === "value" ? "selected" : ""}>USD value</option><option value="quantity" ${chartMetric === "quantity" ? "selected" : ""} ${position.measurementType !== "token" ? "disabled" : ""}>Token balance</option><option value="price" ${chartMetric === "price" ? "selected" : ""} ${position.measurementType !== "token" ? "disabled" : ""}>Token price</option><option value="yield" ${chartMetric === "yield" ? "selected" : ""} ${position.measurementType !== "token" ? "disabled" : ""}>Cumulative yield</option></select></label></section>
      <section class="chart-card">${renderChart(chartValues, chartMetric, position)}<div class="chart-dates">${chartValues.length ? `<span>${displayDate(chartValues[0].date)}</span><span>${displayDate(chartValues.at(-1).date)}</span>` : ""}</div></section>
      <section class="section-heading"><div><p class="eyebrow">WEEKLY SNAPSHOTS</p><h2>History <span class="count-pill">${snapshots.length}</span></h2></div></section>
      <div class="performance-wrap"><table class="history-table"><thead><tr><th>Date</th><th>${position.measurementType === "token" ? "Quantity" : "USD value"}</th><th>Token price</th><th>Deposit</th><th>Withdrawal</th><th>Weekly yield</th><th>Notes</th><th></th></tr></thead><tbody>${history || `<tr><td class="no-data" colspan="8">No snapshots yet. Add your first weekly update.</td></tr>`}</tbody></table></div>
      <footer>Snapshots are saved locally and ordered by date. A later update never overwrites your history.</footer>
    </main>`;
}

function renderChart(points, metric, position) {
  if (points.length < 2) return `<div class="chart-empty">Add at least two snapshots to see a chart.</div>`;
  const width = 900;
  const height = 220;
  const padX = 14;
  const padY = 18;
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.max(Math.abs(max) * 0.05, 1);
  const coordinates = points.map((point, index) => ({
    x: padX + index / (points.length - 1) * (width - 2 * padX),
    y: height - padY - (point.value - min) / span * (height - 2 * padY),
  }));
  const path = coordinates.map((point, index) => `${index ? "L" : "M"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(" ");
  const circles = coordinates.map((point, index) => `<circle cx="${point.x}" cy="${point.y}" r="4"><title>${displayDate(points[index].date)}: ${metric === "yield" ? formatPercent(point.value) : metric === "price" || metric === "value" ? formatMoney(point.value) : `${formatNumber(point.value)} ${position.ticker}`}</title></circle>`).join("");
  return `<svg class="history-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(metric)} history for ${escapeHtml(position.name)}"><path class="chart-gridline" d="M ${padX} ${height / 2} H ${width - padX}"/><path class="chart-line" d="${path}"/>${circles}</svg>`;
}

function resultBetween(position, snapshots, snapshot) {
  const index = snapshots.findIndex((item) => item.id === snapshot.id);
  if (index <= 0 || position.measurementType !== "token") return null;
  const [start, end] = [snapshots[index - 1], snapshot];
  const startQuantity = Number(start.quantity);
  if (!Number.isFinite(startQuantity) || startQuantity <= 0) return null;
  const yieldPercent = (Number(end.quantity) - startQuantity - Number(end.deposit ?? 0) + Number(end.withdrawal ?? 0)) / startQuantity * 100;
  const startPrice = Number(start.price);
  const endPrice = Number(end.price);
  if (!Number.isFinite(startPrice) || startPrice <= 0 || !Number.isFinite(endPrice) || endPrice <= 0) return yieldPercent;
  return ((1 + yieldPercent / 100) * (endPrice / startPrice) - 1) * 100;
}

function cumulativeYield(snapshots, index) {
  if (index === 0) return 0;
  let product = 1;
  for (let cursor = 1; cursor <= index; cursor += 1) {
    const start = snapshots[cursor - 1];
    const end = snapshots[cursor];
    const startQuantity = Number(start.quantity);
    const endQuantity = Number(end.quantity);
    if (!Number.isFinite(startQuantity) || startQuantity <= 0 ||
      !Number.isFinite(endQuantity) || endQuantity < 0) return NaN;
    const rate = (endQuantity - startQuantity - Number(end.deposit ?? 0) + Number(end.withdrawal ?? 0)) / startQuantity;
    if (rate <= -1) return NaN;
    product *= 1 + rate;
  }
  return (product - 1) * 100;
}

function showDialog(title, body, onSubmit) {
  dialog.innerHTML = `<form method="dialog" class="modal-form"><div class="modal-heading"><div><p class="eyebrow">YIELD HAVEN</p><h2>${title}</h2></div><button class="icon-button close-button" value="cancel" aria-label="Close">×</button></div>${body}<div class="modal-actions"><button class="button button-secondary" value="cancel">Cancel</button><button class="button button-primary" type="submit">Save</button></div></form>`;
  dialog.showModal();
  const form = dialog.querySelector("form");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    try {
      onSubmit(values);
      dialog.close();
      render();
    } catch (error) {
      let message = form.querySelector(".form-error");
      if (!message) {
        message = document.createElement("p");
        message.className = "form-error";
        form.querySelector(".modal-actions").before(message);
      }
      message.textContent = error.message;
    }
  });
}

function field(label, name, type, value = "", options = {}) {
  return `<label class="field">${label}<input name="${name}" type="${type}" value="${escapeHtml(value)}" ${options.required === false ? "" : "required"} ${options.step ? `step="${options.step}"` : ""} ${options.min !== undefined ? `min="${options.min}"` : ""} placeholder="${options.placeholder ?? ""}"/></label>`;
}

function numericValue(value, label, { required = true, min = 0 } = {}) {
  if (value === "" && !required) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min) throw new Error(`${label} must be ${min === 0 ? "zero or greater" : `at least ${min}`}.`);
  return number;
}

function positionForm(position = null) {
  const hasHistory = position ? getSnapshots(position).length > 0 : false;
  const measurementType = position?.measurementType ?? "token";
  showDialog(position ? "Edit position" : "Add a position", `
    <div class="form-grid">${field("Position name", "name", "text", position?.name ?? "", { placeholder: "e.g. FLR staking" })}${field("Asset ticker", "ticker", "text", position?.ticker ?? "", { placeholder: "e.g. FLR" })}</div>
    <div class="form-grid">${field("Protocol name (optional)", "protocol", "text", position?.protocol ?? "", { required: false, placeholder: "e.g. Sceptre" })}<label class="field">Measure my position by<select name="measurementType" ${hasHistory ? "disabled" : ""}><option value="token" ${measurementType === "token" ? "selected" : ""}>Token balance</option><option value="value" ${measurementType === "value" ? "selected" : ""}>USD position value</option></select></label></div>
    ${hasHistory ? `<input type="hidden" name="measurementType" value="${measurementType}"/>` : ""}
    <p class="field-hint">You can change the name or protocol later. Measurement type is locked after snapshots exist to protect your history.</p>`, (values) => {
    const name = values.name.trim();
    const ticker = values.ticker.trim().toUpperCase();
    if (!name || !ticker) throw new Error("Enter a position name and asset ticker.");
    if (position && getSnapshots(position).length && position.measurementType !== values.measurementType) {
      throw new Error("This position already has history. Create a new position to use a different measurement type.");
    }
    if (position) Object.assign(position, { name, ticker, protocol: values.protocol.trim(), measurementType: values.measurementType });
    else {
      const created = { id: newId(), name, ticker, protocol: values.protocol.trim(), measurementType: values.measurementType, createdAt: new Date().toISOString() };
      data.positions.push(created);
      persist();
      location.hash = `#/position/${encodeURIComponent(created.id)}`;
      return;
    }
    persist();
  });
}

function snapshotForm(position, snapshot = null) {
  const value = snapshot ?? {};
  const hasHistory = getSnapshots(position).length > 0;
  const starting = !snapshot && !hasHistory;
  const tokenMode = position.measurementType === "token";
  showDialog(snapshot ? "Edit weekly snapshot" : "Add weekly snapshot", `
    <p class="field-hint">${starting ? "This is your starting snapshot. Future updates calculate performance from this observed balance." : "Deposits and withdrawals are excluded from performance calculations."}</p>
    ${field("Date", "date", "date", value.date?.slice(0, 10) ?? currentLocalDate())}
    ${tokenMode
      ? `<div class="form-grid">${field(`Current token quantity (${escapeHtml(position.ticker)})`, "quantity", "number", value.quantity ?? "", { min: 0, step: "any" })}${field("Current token price (USD)", "price", "number", value.price ?? "", { min: 0, step: "any", required: false })}</div>`
      : field("Current total position value (USD)", "valueUsd", "number", value.valueUsd ?? "", { min: 0, step: "any" })}
    <div class="form-grid">${field(tokenMode ? "Deposit (tokens, optional)" : "Deposit (USD, optional)", "deposit", "number", value.deposit ?? "", { min: 0, step: "any", required: false })}${field(tokenMode ? "Withdrawal (tokens, optional)" : "Withdrawal (USD, optional)", "withdrawal", "number", value.withdrawal ?? "", { min: 0, step: "any", required: false })}</div>
    ${field("Notes (optional)", "notes", "text", value.notes ?? "", { required: false, placeholder: "Anything to remember?" })}`, (values) => {
    const date = dateToIso(values.date);
    const duplicate = getSnapshots(position).find((item) => item.date.slice(0, 10) === values.date && item.id !== snapshot?.id);
    if (duplicate) throw new Error("There is already a snapshot for this date. Edit that entry instead.");
    const record = {
      id: snapshot?.id ?? newId(),
      positionId: position.id,
      date,
      quantity: tokenMode ? numericValue(values.quantity, "Token quantity") : null,
      price: tokenMode && values.price !== "" ? numericValue(values.price, "Token price") : null,
      valueUsd: tokenMode ? null : numericValue(values.valueUsd, "Position value"),
      deposit: numericValue(values.deposit, "Deposit", { required: false }),
      withdrawal: numericValue(values.withdrawal, "Withdrawal", { required: false }),
      notes: values.notes.trim(),
    };
    if (snapshot) Object.assign(snapshot, record);
    else data.snapshots.push(record);
    persist();
  });
}

function changeClass(value) {
  return Number.isFinite(value) ? (value >= 0 ? "positive" : "negative") : "muted";
}

app.addEventListener("change", (event) => {
  if (event.target.id === "sort-mode") {
    sortMode = event.target.value;
    renderDashboard();
  } else if (event.target.id === "chart-metric") {
    chartMetric = event.target.value;
    const match = location.hash.match(/^#\/position\/([^/]+)$/);
    const position = match && getPosition(decodeURIComponent(match[1]));
    if (position) renderDetail(position);
  }
});

app.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const position = getPosition(button.dataset.id);
  switch (button.dataset.action) {
    case "add-position": positionForm(); break;
    case "edit-position": if (position) positionForm(position); break;
    case "add-snapshot": if (position) snapshotForm(position); break;
    case "edit-snapshot": {
      const snapshot = data.snapshots.find((item) => item.id === button.dataset.id);
      const owner = getPosition(snapshot?.positionId);
      if (snapshot && owner) snapshotForm(owner, snapshot);
      break;
    }
    case "delete-snapshot": {
      const snapshot = data.snapshots.find((item) => item.id === button.dataset.id);
      if (snapshot && window.confirm("Delete this snapshot? This cannot be undone.")) {
        data.snapshots = data.snapshots.filter((item) => item.id !== snapshot.id);
        persist();
        render();
      }
      break;
    }
  }
});

dialog.addEventListener("close", () => {
  if (location.hash.startsWith("#/position/")) render();
});
