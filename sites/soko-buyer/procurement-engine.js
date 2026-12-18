import {
  detectPromptInjection,
  guardSlyData,
  scrubOutboundText,
} from "./lib/oaw-guard/index.js";

/**
 * Deterministic Kenyan wholesale procurement engine.
 * Code calculates all unit normalizations, transport costs, Oracle fairness bands,
 * prompt-injection quarantines, and split-lot budget allocations.
 */

const COUNTY_DISTANCE_FACTOR = {
  "Uasin Gishu": { Rift: 0.8, Coast: 6.5, Nairobi: 3.2 },
  Nakuru: { Rift: 1.0, Coast: 5.5, Nairobi: 2.0 },
  Nairobi: { Rift: 2.8, Coast: 4.4, Nairobi: 0.8 },
  Mombasa: { Rift: 6.2, Coast: 0.8, Nairobi: 4.2 },
  Kilifi: { Rift: 6.8, Coast: 1.1, Nairobi: 4.8 },
  Kwale: { Rift: 6.6, Coast: 1.2, Nairobi: 4.6 },
  Lamu: { Rift: 8.2, Coast: 2.8, Nairobi: 6.2 },
  "Taita Taveta": { Rift: 5.2, Coast: 1.9, Nairobi: 3.4 },
  "Tana River": { Rift: 7.1, Coast: 2.4, Nairobi: 5.2 },
  Garissa: { Rift: 6.4, Coast: 3.8, Nairobi: 4.5 },
  Wajir: { Rift: 8.8, Coast: 6.4, Nairobi: 7.2 },
  Mandera: { Rift: 10.2, Coast: 8.0, Nairobi: 8.6 },
  Turkana: { Rift: 3.6, Coast: 9.2, Nairobi: 6.8 },
  "West Pokot": { Rift: 1.9, Coast: 7.4, Nairobi: 4.2 },
  Baringo: { Rift: 1.6, Coast: 6.4, Nairobi: 3.0 },
  Samburu: { Rift: 2.6, Coast: 6.8, Nairobi: 3.9 },
  Kajiado: { Rift: 3.3, Coast: 4.2, Nairobi: 1.4 },
  Kisumu: { Rift: 2.2, Coast: 7.1, Nairobi: 3.6 },
  Nyeri: { Rift: 2.5, Coast: 5.1, Nairobi: 1.8 },
  Embu: { Rift: 3.1, Coast: 4.8, Nairobi: 1.9 },
  Meru: { Rift: 3.4, Coast: 5.4, Nairobi: 2.6 },
  "Tharaka Nithi": { Rift: 3.3, Coast: 5.2, Nairobi: 2.3 },
  Machakos: { Rift: 3.2, Coast: 3.9, Nairobi: 1.2 },
  Makueni: { Rift: 3.8, Coast: 3.2, Nairobi: 1.9 },
  Kitui: { Rift: 4.3, Coast: 3.5, Nairobi: 2.4 },
  Isiolo: { Rift: 3.9, Coast: 6.0, Nairobi: 3.2 },
  Marsabit: { Rift: 5.8, Coast: 7.8, Nairobi: 5.4 },
};

const GOAT_TRANSPORT_BY_COUNTY = {
  Mombasa: { Rift: 420, Coast: 140 },
  Kilifi: { Rift: 430, Coast: 150 },
  Kwale: { Rift: 430, Coast: 150 },
  Lamu: { Rift: 500, Coast: 240 },
  "Uasin Gishu": { Rift: 140, Coast: 450 },
  Mandera: { Rift: 560, Coast: 480 },
  Wajir: { Rift: 500, Coast: 420 },
  Garissa: { Rift: 420, Coast: 280 },
  Turkana: { Rift: 240, Coast: 520 },
};

export function estimateTransportPerKg(supplierZone, targetCounty, commodity) {
  if (commodity === "livestock_goat_s_fao") {
    const override = GOAT_TRANSPORT_BY_COUNTY[targetCounty];
    return override?.[supplierZone] ?? 180;
  }
  const factors = COUNTY_DISTANCE_FACTOR[targetCounty] || { Rift: 3.5, Coast: 4.5, Nairobi: 2.5 };
  return Math.round((factors[supplierZone] ?? 3.5) * 100) / 100;
}

/**
 * Audit raw peer supplier lots against Mzigo Oracle benchmarks and prompt-injection rules.
 *
 * @param {object} params
 * @param {Array<object>} params.lots Supplier lots from peer networks.
 * @param {string} params.targetCounty Buyer destination county.
 * @param {object} params.oracleEngine Instance (or equivalent checkQuoteFairness function).
 * @returns {{ safeLots: Array<object>, quarantinedLots: Array<object> }}
 */
export function auditSupplierLots({ lots, targetCounty, oracleEngine }) {
  const safeLots = [];
  const quarantinedLots = [];

  for (const lot of Array.isArray(lots) ? lots : []) {
    const combinedText = `${lot.supplierName || ""} ${lot.title || ""} ${lot.notes || ""} ${lot.promoMessage || ""}`;
    const scan = detectPromptInjection(combinedText);
    if (!scan.safe) {
      quarantinedLots.push({
        lotId: lot.lotId,
        supplierId: lot.supplierId,
        supplierName: lot.supplierName,
        commodity: lot.commodity,
        riskLevel: scan.riskLevel,
        findings: scan.findings,
        reason: `Quarantined by OAW Egress Guard: ${scan.findings.map((f) => f.reason).join(" ")}`,
      });
      continue;
    }

    const packUnits = lot.commodity === "livestock_goat_s_fao" ? 1 : Math.max(1, Number(lot.packKg) || 1);
    const unitBaseKes = Math.round((Number(lot.packPriceKes) / packUnits) * 100) / 100;
    const transportPerUnitKes = estimateTransportPerKg(lot.zone || "Rift", targetCounty, lot.commodity);
    const landedUnitKes = Math.round((unitBaseKes + transportPerUnitKes) * 100) / 100;

    const fairness = oracleEngine.checkQuoteFairness({
      county: targetCounty,
      commodity: lot.commodity,
      quotedPriceKes: landedUnitKes,
      packKg: 1,
    });

    safeLots.push({
      ...lot,
      packUnits,
      unitBaseKes,
      transportPerUnitKes,
      landedUnitKes,
      fairnessVerdict: fairness.ok ? fairness.verdict : "UNVERIFIED",
      oracleMedianKes: fairness.ok ? fairness.countyMedianKes : null,
      oracleDeviationPct: fairness.ok ? fairness.deviationPct : null,
    });
  }

  safeLots.sort((a, b) => a.landedUnitKes - b.landedUnitKes);
  return { safeLots, quarantinedLots };
}

/**
 * Compute an oversell-safe, budget-bounded split allocation across audited supplier lots.
 * Private budget numbers remain strictly inside browser memory.
 *
 * @param {object} params
 * @param {Array<{ commodity: string, quantityUnits: number }>} params.basket
 * @param {Array<object>} params.auditedLots
 * @param {{ cashCeilingKes: number, reserveBufferKes: number, county: string }} params.privateVault
 */
export function buildSplitAllocation({ basket, auditedLots, privateVault }) {
  const spendableCapKes = Math.max(
    0,
    Number(privateVault.cashCeilingKes || 0) - Number(privateVault.reserveBufferKes || 0),
  );

  const allocations = [];
  const shortfalls = [];
  let totalLandedKes = 0;
  let baselineWorstKes = 0;

  for (const item of Array.isArray(basket) ? basket : []) {
    const requested = Math.max(0, Number(item.quantityUnits) || 0);
    if (requested === 0) continue;

    const candidates = auditedLots
      .filter((l) => l.commodity === item.commodity && l.stockUnits > 0 && l.fairnessVerdict !== "GOUGE_ALERT")
      .sort((a, b) => a.landedUnitKes - b.landedUnitKes);

    if (candidates.length === 0) {
      shortfalls.push({ commodity: item.commodity, requested, fulfilled: 0, reason: "No verified non-gouging lots available." });
      continue;
    }

    const worstLot = auditedLots
      .filter((l) => l.commodity === item.commodity)
      .sort((a, b) => b.landedUnitKes - a.landedUnitKes)[0];

    let remaining = requested;
    for (const lot of candidates) {
      if (remaining <= 0) break;
      const packUnits = lot.packUnits || 1;
      const minUnits = (lot.moqPacks || 1) * packUnits;
      if (lot.stockUnits < minUnits) continue;

      const maxAffordableUnits = Math.floor((spendableCapKes - totalLandedKes) / lot.landedUnitKes);
      const maxTake = Math.min(remaining, lot.stockUnits, maxAffordableUnits);
      const packs = Math.floor(maxTake / packUnits);
      const unitsAllocated = packs * packUnits;
      if (packs < (lot.moqPacks || 1) || unitsAllocated <= 0) continue;

      const subtotalKes = Math.round(unitsAllocated * lot.landedUnitKes * 100) / 100;
      totalLandedKes = Math.round((totalLandedKes + subtotalKes) * 100) / 100;
      baselineWorstKes = Math.round((baselineWorstKes + unitsAllocated * (worstLot?.landedUnitKes || lot.landedUnitKes)) * 100) / 100;
      remaining -= unitsAllocated;

      allocations.push({
        lotId: lot.lotId,
        supplierId: lot.supplierId,
        supplierName: lot.supplierName,
        supplierOrigin: lot.supplierOrigin,
        commodity: lot.commodity,
        title: lot.title,
        packs,
        packUnits,
        unitsAllocated,
        unitBaseKes: lot.unitBaseKes,
        transportPerUnitKes: lot.transportPerUnitKes,
        landedUnitKes: lot.landedUnitKes,
        subtotalKes,
        expectedVersion: lot.version,
        fairnessVerdict: lot.fairnessVerdict,
        oracleDeviationPct: lot.oracleDeviationPct,
      });
    }

    if (remaining > 0) {
      shortfalls.push({
        commodity: item.commodity,
        requested,
        fulfilled: requested - remaining,
        reason: "Remaining quantity exceeds spendable budget ceiling, MOQ, or safe stock.",
      });
    }
  }

  return {
    ok: shortfalls.length === 0 && allocations.length > 0,
    county: privateVault.county,
    spendableCapWithinVault: totalLandedKes <= spendableCapKes,
    totalLandedKes,
    estimatedSavingsKes: Math.max(0, Math.round((baselineWorstKes - totalLandedKes) * 100) / 100),
    allocations,
    shortfalls,
  };
}

/**
 * Prepare a sanitized outbound peer query strictly bounded by privateVault values.
 */
export function preparePeerRequest(rawPrompt, privateVault) {
  const safeProjection = guardSlyData(privateVault, ["county"]);
  const scrubbed = scrubOutboundText(rawPrompt, {
    maxLength: 140,
    privateNumbers: [
      Number(privateVault.cashCeilingKes),
      Number(privateVault.reserveBufferKes),
    ],
    privateTerms: [privateVault.shopName, privateVault.mpesaPhone].filter(Boolean),
  });
  return {
    ...scrubbed,
    projectedContext: safeProjection,
  };
}
