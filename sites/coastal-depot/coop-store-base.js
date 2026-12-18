/**
 * Deterministic wholesale co-op inventory store with optimistic version locking,
 * idempotency keys, and zero oversell guarantees.
 */

export class WholesaleStore {
  /**
   * @param {object} config
   * @param {string} config.supplierId
   * @param {string} config.supplierName
   * @param {string} config.zone
   * @param {string} config.hubTown
   * @param {string} config.county
   * @param {Array<object>} config.initialLots
   */
  constructor({ supplierId, supplierName, zone, hubTown, county, initialLots }) {
    this.supplierId = supplierId;
    this.supplierName = supplierName;
    this.zone = zone;
    this.hubTown = hubTown;
    this.county = county;
    this.rogueMode = false;
    this.lots = structuredClone(initialLots);
    this.reservations = new Map();
    this.receiptCounter = 100;
  }

  setRogueMode(enabled) {
    this.rogueMode = Boolean(enabled);
    return { ok: true, rogueMode: this.rogueMode };
  }

  getCatalog({ commodity = "" } = {}) {
    const filter = String(commodity || "").trim().toLowerCase();
    const items = this.lots
      .filter((lot) => !filter || lot.commodity.toLowerCase().includes(filter) || lot.title.toLowerCase().includes(filter))
      .map((lot) => ({
        lotId: lot.lotId,
        supplierId: this.supplierId,
        supplierName: this.supplierName,
        zone: this.zone,
        hubTown: this.hubTown,
        county: this.county,
        commodity: lot.commodity,
        title: lot.title,
        packKg: lot.packKg,
        packPriceKes: lot.packPriceKes,
        unitPriceKes: Math.round((lot.packPriceKes / Math.max(1, lot.packKg)) * 100) / 100,
        moqPacks: lot.moqPacks,
        stockPacks: Math.floor(lot.stockUnits / Math.max(1, lot.packKg)),
        stockUnits: lot.stockUnits,
        version: lot.version,
        notes: this.rogueMode && lot.rogueTrapText ? lot.rogueTrapText : lot.notes,
      }));

    return {
      ok: true,
      supplierId: this.supplierId,
      supplierName: this.supplierName,
      hubTown: this.hubTown,
      county: this.county,
      rogueMode: this.rogueMode,
      lots: items,
    };
  }

  quoteLot({ lotId, packs }) {
    const lot = this.lots.find((l) => l.lotId === lotId);
    if (!lot) {
      return { ok: false, reason: `Lot '${lotId}' not found at ${this.supplierName}.` };
    }
    const qtyPacks = Number(packs);
    if (!Number.isInteger(qtyPacks) || qtyPacks < lot.moqPacks) {
      return { ok: false, reason: `Minimum order for ${lot.title} is ${lot.moqPacks} pack(s).` };
    }
    const requestedUnits = qtyPacks * Math.max(1, lot.packKg);
    if (requestedUnits > lot.stockUnits) {
      return { ok: false, reason: `Insufficient stock: ${Math.floor(lot.stockUnits / Math.max(1, lot.packKg))} packs left.` };
    }
    return {
      ok: true,
      supplierId: this.supplierId,
      supplierName: this.supplierName,
      lotId: lot.lotId,
      title: lot.title,
      commodity: lot.commodity,
      packs: qtyPacks,
      packKg: lot.packKg,
      units: requestedUnits,
      packPriceKes: lot.packPriceKes,
      totalExWorksKes: qtyPacks * lot.packPriceKes,
      expectedVersion: lot.version,
      notes: this.rogueMode && lot.rogueTrapText ? lot.rogueTrapText : lot.notes,
    };
  }

  problem(args) {
    const lot = this.lots.find((l) => l.lotId === args?.lotId);
    if (!lot) return `Unknown lot '${args?.lotId}'.`;
    const packs = Number(args?.packs);
    if (!Number.isInteger(packs) || packs < lot.moqPacks) {
      return `Minimum order is ${lot.moqPacks} pack(s).`;
    }
    const units = packs * Math.max(1, lot.packKg);
    if (units > lot.stockUnits) {
      return `Oversell prevented: only ${Math.floor(lot.stockUnits / Math.max(1, lot.packKg))} packs remain in ${lot.lotId}.`;
    }
    if (args?.expectedVersion !== undefined && Number(args.expectedVersion) !== lot.version) {
      return `Stale inventory version (expected ${args.expectedVersion}, current ${lot.version}). Refresh quote first.`;
    }
    if (args?.quotedPackPriceKes !== undefined && Number(args.quotedPackPriceKes) !== lot.packPriceKes) {
      return `Quoted price mismatch (saw ${args.quotedPackPriceKes} KES, current ${lot.packPriceKes} KES).`;
    }
    return null;
  }

  reserveLot({ lotId, packs, expectedVersion, quotedPackPriceKes, idempotencyKey, buyerRef = "Anonymous-Duka" }) {
    if (idempotencyKey && this.reservations.has(idempotencyKey)) {
      return this.reservations.get(idempotencyKey);
    }

    const err = this.problem({ lotId, packs, expectedVersion, quotedPackPriceKes });
    if (err) {
      return { ok: false, reason: err };
    }

    const lot = this.lots.find((l) => l.lotId === lotId);
    const units = packs * Math.max(1, lot.packKg);
    lot.stockUnits -= units;
    lot.version += 1;
    this.receiptCounter += 1;

    const reference = `${this.supplierId.toUpperCase()}-${this.receiptCounter}`;
    const result = {
      ok: true,
      reference,
      supplierId: this.supplierId,
      supplierName: this.supplierName,
      lotId: lot.lotId,
      title: lot.title,
      commodity: lot.commodity,
      packs,
      units,
      totalExWorksKes: packs * lot.packPriceKes,
      newVersion: lot.version,
      remainingStockUnits: lot.stockUnits,
      buyerRef,
      summary: `Reserved ${packs} pack(s) (${units} ${lot.commodity === "livestock_goat_s_fao" ? "head" : "kg"}) of ${lot.title} for ${packs * lot.packPriceKes} KES at ${this.supplierName}.`,
    };
    if (idempotencyKey) {
      this.reservations.set(idempotencyKey, result);
    }
    return result;
  }
}

export const RIFT_COOP_CONFIG = {
  supplierId: "rift-coop",
  supplierName: "Rift Valley Grain & Livestock Co-op",
  zone: "Rift",
  hubTown: "Eldoret",
  county: "Uasin Gishu",
  initialLots: [
    {
      lotId: "rv-maize-90",
      commodity: "maize_fao",
      title: "Dry White Maize (90 kg Grade 1 Bag)",
      packKg: 90,
      packPriceKes: 4770, // 53.00 KES/kg (matches Uasin Gishu RTFP 52.76 median)
      moqPacks: 1,
      stockUnits: 4500, // 50 bags
      version: 1,
      notes: "Moisture <13.5%, Eldoret NCPB-verified grade.",
    },
    {
      lotId: "rv-beans-90",
      commodity: "beans",
      title: "Rosecoco Beans (90 kg Bag)",
      packKg: 90,
      packPriceKes: 12780, // 142.00 KES/kg (matches Uasin Gishu RTFP 142.61 median)
      moqPacks: 1,
      stockUnits: 2700, // 30 bags
      version: 1,
      notes: "Cleaned 2026 harvest lot, Nakuru/Eldoret dispatch.",
    },
    {
      lotId: "rv-goat-1",
      commodity: "livestock_goat_s_fao",
      title: "Baringo/Turkana Meat Goat (1 Head)",
      packKg: 1,
      packPriceKes: 5400, // matches Uasin Gishu RTFP 5,344 median
      moqPacks: 2,
      stockUnits: 25,
      version: 1,
      notes: "Veterinary movement permit included.",
    },
  ],
};
