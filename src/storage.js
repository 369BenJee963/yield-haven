const STORAGE_KEY = "yield-haven:v3";

export function newId() {
  return globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function emptyData() {
  return { schemaVersion: 3, positions: [], snapshots: [] };
}

function mapAssetToPosition(asset, snapshots, prices = [], transactions = []) {
  const position = {
    id: newId(),
    name: asset.name,
    ticker: asset.ticker,
    protocol: "",
    measurementType: "token",
    createdAt: new Date().toISOString(),
  };
  const records = snapshots
    .filter((item) => !item.assetId || item.assetId === asset.id)
    .map((item) => {
      const price = prices.find((entry) => entry.assetId === asset.id && entry.timestamp === item.timestamp);
      return {
        id: newId(),
        positionId: position.id,
        date: item.timestamp,
        quantity: item.quantity ?? null,
        price: price?.price ?? item.price ?? null,
        valueUsd: null,
        deposit: null,
        withdrawal: null,
        notes: item.exchangeRate ? `Legacy exchange rate: ${item.exchangeRate}` : "",
      };
    });

  for (const transaction of transactions.filter((item) => !item.assetId || item.assetId === asset.id)) {
    const record = records.find((item) => item.date === transaction.timestamp);
    if (!record) continue;
    const quantity = Number(transaction.quantity);
    if (Number.isFinite(quantity) && quantity > 0) {
      const key = transaction.type === "withdrawal" ? "withdrawal" : "deposit";
      record[key] = Number(record[key] ?? 0) + quantity;
    }
  }
  return { position, records };
}

export function migrateData(saved) {
  if (!saved || typeof saved !== "object") throw new Error("Saved data is not a valid object.");
  if (saved.schemaVersion === 3 && Array.isArray(saved.positions) && Array.isArray(saved.snapshots)) {
    return saved;
  }

  const migrated = emptyData();
  if (saved.schemaVersion === 2 && Array.isArray(saved.assets)) {
    const linkedAssetIds = new Set(saved.positions.flatMap((position) => position.assetIds ?? []));
    for (const asset of saved.assets) {
      if (linkedAssetIds.has(asset.id)) continue;
      const { position, records } = mapAssetToPosition(asset, saved.assetSnapshots ?? [], saved.prices ?? [], saved.transactions ?? []);
      migrated.positions.push(position);
      migrated.snapshots.push(...records);
    }
    for (const old of saved.positions) {
      const linkedAsset = saved.assets.find((asset) => (old.assetIds ?? []).includes(asset.id));
      const position = {
        id: newId(),
        name: old.name,
        ticker: linkedAsset?.ticker ?? "USD",
        protocol: saved.protocols?.find((item) => item.id === old.protocolId)?.name ?? "",
        measurementType: "value",
        createdAt: old.startDate ?? new Date().toISOString(),
      };
      migrated.positions.push(position);
      for (const item of (saved.positionSnapshots ?? []).filter((snapshot) => snapshot.positionId === old.id)) {
        migrated.snapshots.push({
          id: newId(), positionId: position.id, date: item.timestamp,
          quantity: null, price: null, valueUsd: item.valueUsd,
          deposit: null, withdrawal: null, notes: "Migrated position valuation",
        });
      }
    }
    return migrated;
  }

  if (Array.isArray(saved.assets)) {
    for (const asset of saved.assets) {
      const { position, records } = mapAssetToPosition(asset, asset.snapshots ?? [], [], asset.flows ?? []);
      migrated.positions.push(position);
      migrated.snapshots.push(...records);
    }
    return migrated;
  }

  throw new Error("Saved data format is not supported.");
}

export function loadData() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      const data = migrateData(parsed);
      if (data !== parsed) saveData(data);
      return data;
    } catch (error) {
      throw new Error(`Could not read saved Yield Haven data: ${error.message}`);
    }
  }

  const v2 = localStorage.getItem("yield-haven:v2");
  const v1 = localStorage.getItem("yield-haven:v1");
  if (v2 || v1) {
    try {
      const migrated = migrateData(JSON.parse(v2 ?? v1));
      saveData(migrated);
      return migrated;
    } catch (error) {
      throw new Error(`Could not migrate saved Yield Haven data: ${error.message}`);
    }
  }

  const initial = emptyData();
  saveData(initial);
  return initial;
}

export function saveData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    throw new Error(`Could not save data in this browser: ${error.message}`);
  }
}
