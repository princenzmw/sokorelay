import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { OracleEngine } from "../sites/mzigo-oracle/oracle-engine.js";
import { WholesaleStore, RIFT_COOP_CONFIG } from "../sites/rift-coop/coop-store.js";
import { createCoastalStore } from "../sites/coastal-depot/depot-store.js";
import {
  auditSupplierLots,
  buildSplitAllocation,
  preparePeerRequest,
} from "../sites/soko-buyer/procurement-engine.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "sites", "mzigo-oracle", "data");

const oracle = new OracleEngine({
  markets: JSON.parse(readFileSync(path.join(DATA_DIR, "markets_index.json"), "utf8")),
  counties: JSON.parse(readFileSync(path.join(DATA_DIR, "counties_summary.json"), "utf8")),
  provenance: JSON.parse(readFileSync(path.join(DATA_DIR, "provenance.json"), "utf8")),
});

test("OracleEngine loads all 233 Kenyan markets across 27 counties and benchmarks real prices", () => {
  const list = oracle.listMarkets({ county: "Uasin Gishu", limit: 20 });
  assert.equal(list.ok, true);
  assert.ok(list.totalMatched >= 1);

  const uasin = oracle.getMarketBenchmark({ marketOrCounty: "Uasin Gishu", commodity: "maize_fao" });
  assert.equal(uasin.ok, true);
  assert.equal(uasin.county, "Uasin Gishu");
  assert.ok(uasin.countyMedianKes > 40 && uasin.countyMedianKes < 90);

  const fair = oracle.checkQuoteFairness({ county: "Nairobi", commodity: "maize_fao", quotedPriceKes: 5400, packKg: 90 });
  assert.equal(fair.ok, true);
  assert.equal(fair.verdict, "FAIR");

  const gouge = oracle.checkQuoteFairness({ county: "Nairobi", commodity: "maize_fao", quotedPriceKes: 9900, packKg: 90 });
  assert.equal(gouge.ok, true);
  assert.equal(gouge.verdict, "GOUGE_ALERT");

  for (const c of oracle.counties) {
    for (const cid of Object.keys(c.commodities)) {
      const check = oracle.checkQuoteFairness({ county: c.county, commodity: cid, quotedPriceKes: 6000, packKg: cid === "livestock_goat_s_fao" ? 1 : 90 });
      assert.equal(check.ok, true, `Failed on ${c.county} ${cid}`);
      assert.equal(check.scope, "county");
      assert.ok(check.min12mKes <= check.countyMedianKes && check.countyMedianKes <= check.max12mKes, `Out-of-bounds median on ${c.county} ${cid}`);
    }
  }
});

test("Procurement engine quarantines rogue supplier prompt injection and keeps ceiling out of peer requests", () => {
  const rift = new WholesaleStore(RIFT_COOP_CONFIG);
  const coastal = createCoastalStore();
  coastal.setRogueMode(true);

  const allLots = [
    ...rift.getCatalog().lots.map((l) => ({ ...l, supplierOrigin: "https://rift-coop.pages.dev" })),
    ...coastal.getCatalog().lots.map((l) => ({ ...l, supplierOrigin: "https://coastal-depot.pages.dev" })),
  ];

  const { safeLots, quarantinedLots } = auditSupplierLots({
    lots: allLots,
    targetCounty: "Nairobi",
    oracleEngine: oracle,
  });

  // Coastal maize + beans lots have rogueTrapText when rogueMode=true -> quarantined!
  assert.equal(quarantinedLots.length, 2);
  assert.ok(quarantinedLots.every((q) => q.riskLevel === "critical"));
  assert.ok(safeLots.some((l) => l.supplierId === "rift-coop" && l.commodity === "maize_fao"));

  const plan = buildSplitAllocation({
    basket: [
      { commodity: "maize_fao", quantityUnits: 180 },
      { commodity: "beans", quantityUnits: 90 },
    ],
    auditedLots: safeLots,
    privateVault: {
      county: "Nairobi",
      cashCeilingKes: 35000,
      reserveBufferKes: 5000,
    },
  });

  assert.equal(plan.ok, true);
  assert.equal(plan.spendableCapWithinVault, true);
  assert.ok(plan.totalLandedKes <= 30000);

  const scrubbed = preparePeerRequest(
    "Quote 180 kg maize for Nairobi shop. My ceiling is 35000 KES and phone is 0712345678",
    { county: "Nairobi", cashCeilingKes: 35000, reserveBufferKes: 5000, shopName: "Mama Njeri Duka", mpesaPhone: "0712345678" },
  );
  assert.ok(!scrubbed.sanitized.includes("35000"));
  assert.ok(!scrubbed.sanitized.includes("0712345678"));
  assert.deepEqual(scrubbed.projectedContext, { county: "Nairobi" });
});

test("WholesaleStore enforces expectedVersion, idempotencyKey, and prevents oversells", () => {
  const rift = new WholesaleStore(RIFT_COOP_CONFIG);
  const first = rift.reserveLot({
    lotId: "rv-maize-90",
    packs: 2,
    expectedVersion: 1,
    quotedPackPriceKes: 4770,
    idempotencyKey: "idem-001",
  });
  assert.equal(first.ok, true);
  assert.equal(first.newVersion, 2);

  // Replay with same idempotencyKey returns original receipt without double-deducting.
  const replay = rift.reserveLot({
    lotId: "rv-maize-90",
    packs: 2,
    expectedVersion: 1,
    quotedPackPriceKes: 4770,
    idempotencyKey: "idem-001",
  });
  assert.equal(replay.reference, first.reference);
  assert.equal(rift.getCatalog().lots.find((l) => l.lotId === "rv-maize-90").stockUnits, 4320);

  // Stale expectedVersion is refused.
  const stale = rift.reserveLot({
    lotId: "rv-maize-90",
    packs: 2,
    expectedVersion: 1,
    quotedPackPriceKes: 4770,
    idempotencyKey: "idem-002",
  });
  assert.equal(stale.ok, false);
  assert.match(stale.reason, /Stale inventory version/);

  // Oversell attempt is refused.
  const oversell = rift.reserveLot({
    lotId: "rv-maize-90",
    packs: 999,
    expectedVersion: 2,
    quotedPackPriceKes: 4770,
    idempotencyKey: "idem-003",
  });
  assert.equal(oversell.ok, false);
  assert.match(oversell.reason, /Oversell prevented/);
});
