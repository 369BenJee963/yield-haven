import test from "node:test";
import assert from "node:assert/strict";
import { migrateData } from "../src/storage.js";

test("v1 assets and historical snapshots migrate to simple positions", () => {
  const migrated = migrateData({
    assets: [{
      id: "flr",
      name: "Flare staking",
      ticker: "FLR",
      snapshots: [
        { timestamp: "2026-01-01T12:00:00.000Z", quantity: 100, price: 0.02 },
        { timestamp: "2026-01-08T12:00:00.000Z", quantity: 110, price: 0.021 },
      ],
      rewards: [],
      flows: [],
    }],
  });
  assert.equal(migrated.schemaVersion, 3);
  assert.equal(migrated.positions[0].name, "Flare staking");
  assert.equal(migrated.positions[0].ticker, "FLR");
  assert.equal(migrated.positions[0].measurementType, "token");
  assert.equal(migrated.snapshots.length, 2);
  assert.equal(migrated.snapshots[1].quantity, 110);
  assert.equal(migrated.snapshots[1].price, 0.021);
});

test("v2 positions migrate with USD valuations and protocol name", () => {
  const migrated = migrateData({
    schemaVersion: 2,
    assets: [{ id: "a1", name: "FLR", ticker: "FLR" }],
    protocols: [{ id: "p1", name: "Sceptre" }],
    positions: [{ id: "pos1", name: "Staked FLR", protocolId: "p1", assetIds: ["a1"], startDate: "2026-01-01T00:00:00.000Z" }],
    positionSnapshots: [{ id: "s1", positionId: "pos1", timestamp: "2026-01-01T00:00:00.000Z", valueUsd: 200, assetQuantities: [] }],
    assetSnapshots: [],
    prices: [],
    transactions: [],
  });
  assert.equal(migrated.positions.length, 1);
  assert.equal(migrated.positions[0].protocol, "Sceptre");
  assert.equal(migrated.positions[0].measurementType, "value");
  assert.equal(migrated.snapshots[0].valueUsd, 200);
});

test("invalid saved data is rejected instead of replaced", () => {
  assert.throws(() => migrateData({ protocols: [] }), /not supported/);
});
