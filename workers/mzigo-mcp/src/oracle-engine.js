/**
 * Deterministic Kenyan food-price benchmark & fairness oracle engine
 * backed by the World Bank RTFP dataset (233 markets, 27 counties, 2007-2026).
 */

export const COMMODITY_META = {
  maize_fao: { id: "maize_fao", label: "Maize (1 kg)", unit: "KG", aliases: ["maize", "mahindi", "corn", "maize_fao"] },
  beans: { id: "beans", label: "Beans (1 kg)", unit: "KG", aliases: ["beans", "maharagwe", "dry beans"] },
  livestock_goat_s_fao: { id: "livestock_goat_s_fao", label: "Goat (1 head)", unit: "Head", aliases: ["goat", "mbuzi", "livestock", "livestock_goat_s_fao"] },
};

export function normalizeCommodityId(input) {
  const q = String(input ?? "").trim().toLowerCase();
  for (const [id, meta] of Object.entries(COMMODITY_META)) {
    if (id === q || meta.aliases.some((a) => q.includes(a))) {
      return id;
    }
  }
  return null;
}

export class OracleEngine {
  /**
   * @param {{ markets: Array<object>, counties: Array<object>, provenance: object }} dataset
   */
  constructor({ markets, counties, provenance }) {
    this.markets = Array.isArray(markets) ? markets : [];
    this.counties = Array.isArray(counties) ? counties : [];
    this.provenance = provenance || {};
  }

  listMarkets({ county = "", countyGroup = "", query = "", limit = 15 } = {}) {
    const cFilter = county.trim().toLowerCase();
    const gFilter = countyGroup.trim().toLowerCase();
    const qFilter = query.trim().toLowerCase();
    const max = Math.min(50, Math.max(1, Number(limit) || 15));

    const matched = this.markets.filter((m) => {
      if (cFilter && !String(m.county).toLowerCase().includes(cFilter)) return false;
      if (gFilter && !String(m.countyGroup).toLowerCase().includes(gFilter)) return false;
      if (
        qFilter &&
        !String(m.mktName).toLowerCase().includes(qFilter) &&
        !String(m.county).toLowerCase().includes(qFilter) &&
        !String(m.region).toLowerCase().includes(qFilter)
      ) {
        return false;
      }
      return true;
    });

    return {
      ok: true,
      totalMatched: matched.length,
      markets: matched.slice(0, max).map((m) => ({
        mktId: m.mktId,
        mktName: m.mktName,
        county: m.county,
        region: m.region,
        countyGroup: m.countyGroup,
        latestDate: m.latestDate,
        maizeKesPerKg: m.commodities?.maize_fao?.closeKes ?? null,
        beansKesPerKg: m.commodities?.beans?.closeKes ?? null,
        goatKesPerHead: m.commodities?.livestock_goat_s_fao?.closeKes ?? null,
        fpiYoyPct: m.fpiYoyPct ?? null,
      })),
      provenanceSha256: this.provenance.sourceSha256 || null,
    };
  }

  getMarketBenchmark({ marketOrCounty, commodity = "maize_fao", preferCounty = false }) {
    const cid = normalizeCommodityId(commodity);
    if (!cid) {
      return { ok: false, reason: `Unknown commodity '${commodity}'. Supported: maize_fao, beans, livestock_goat_s_fao.` };
    }
    const q = String(marketOrCounty ?? "").trim().toLowerCase();
    if (!q) {
      return { ok: false, reason: "Provide a Kenyan market name or county name." };
    }

    const exactCounty = this.counties.find((c) => String(c.county).toLowerCase() === q)
      || (preferCounty ? this.counties.find((c) => String(c.county).toLowerCase().includes(q)) : null);
    const exactMarket = preferCounty && exactCounty
      ? null
      : this.markets.find((m) => String(m.mktName).toLowerCase() === q)
        || this.markets.find((m) => String(m.mktName).toLowerCase().includes(q));
    const countyObj = exactCounty
      || this.counties.find((c) => String(c.county).toLowerCase().includes(q))
      || (exactMarket ? this.counties.find((c) => c.county === exactMarket.county) : null);

    if (!exactMarket && !countyObj) {
      return { ok: false, reason: `No Kenyan market or county matched '${marketOrCounty}'.` };
    }

    const mStat = exactMarket?.commodities?.[cid] || null;
    const cStat = countyObj?.commodities?.[cid] || null;
    if (!mStat && !cStat) {
      return { ok: false, reason: `No price history available for ${cid} in '${marketOrCounty}'.` };
    }

    const useCountyScope = Boolean(preferCounty && countyObj && cStat) || !exactMarket;
    const countyMin12m = cStat?.min12mKes ?? cStat?.minCloseKes;
    const countyMax12m = cStat?.max12mKes ?? cStat?.maxCloseKes;

    return {
      ok: true,
      commodity: cid,
      commodityLabel: COMMODITY_META[cid].label,
      unit: COMMODITY_META[cid].unit,
      currency: "KES",
      scope: useCountyScope ? "county" : "market",
      marketName: useCountyScope ? null : exactMarket.mktName,
      marketCount: countyObj?.marketCount ?? (exactMarket ? 1 : 0),
      county: countyObj ? countyObj.county : exactMarket?.county,
      region: countyObj ? countyObj.region : exactMarket?.region,
      countyGroup: countyObj ? countyObj.countyGroup : exactMarket?.countyGroup,
      latestDate: useCountyScope ? (countyObj?.latestDate || mStat?.latestDate) : (mStat?.latestDate || countyObj?.latestDate),
      latestCloseKes: useCountyScope ? cStat?.medianCloseKes : (mStat?.closeKes ?? cStat?.medianCloseKes),
      countyMedianKes: cStat?.medianCloseKes ?? mStat?.median12mKes,
      min12mKes: useCountyScope ? countyMin12m : (mStat?.min12mKes ?? countyMin12m),
      max12mKes: useCountyScope ? countyMax12m : (mStat?.max12mKes ?? countyMax12m),
      std12mKes: useCountyScope ? 0 : (mStat?.std12mKes ?? 0),
      yoyInflationPct: useCountyScope ? (cStat?.medianYoyPct ?? null) : (mStat?.yoyInflationPct ?? cStat?.medianYoyPct ?? null),
      trustScore: useCountyScope ? null : (mStat?.trustScore ?? null),
      trend24m: cStat?.trend24m?.slice(-12) || [],
      provenanceSha256: this.provenance.sourceSha256 || null,
    };
  }

  checkQuoteFairness({ county, commodity, quotedPriceKes, packKg = 1 }) {
    const cid = normalizeCommodityId(commodity);
    if (!cid) {
      return { ok: false, reason: `Unsupported commodity '${commodity}'.` };
    }
    const price = Number(quotedPriceKes);
    const kg = cid === "livestock_goat_s_fao" ? 1 : Math.max(0.1, Number(packKg) || 1);
    if (!Number.isFinite(price) || price <= 0) {
      return { ok: false, reason: "quotedPriceKes must be a positive number." };
    }

    const benchmark = this.getMarketBenchmark({ marketOrCounty: county, commodity: cid, preferCounty: true });
    if (!benchmark.ok) {
      return benchmark;
    }

    const normalizedUnitKes = Math.round((price / kg) * 100) / 100;
    const refKes = benchmark.countyMedianKes || benchmark.latestCloseKes;
    const deviationPct = Math.round(((normalizedUnitKes - refKes) / refKes) * 1000) / 10;

    let verdict = "FAIR";
    if (deviationPct > 25) {
      verdict = "GOUGE_ALERT";
    } else if (deviationPct > 10) {
      verdict = "ELEVATED";
    } else if (deviationPct < -30) {
      verdict = "SUSPICIOUSLY_LOW";
    }

    return {
      ok: true,
      scope: benchmark.scope,
      marketCount: benchmark.marketCount,
      county: benchmark.county,
      commodity: cid,
      commodityLabel: benchmark.commodityLabel,
      unit: benchmark.unit,
      packKg: kg,
      quotedPriceKes: price,
      normalizedUnitKes,
      countyMedianKes: refKes,
      min12mKes: benchmark.min12mKes,
      max12mKes: benchmark.max12mKes,
      deviationPct,
      verdict,
      latestDate: benchmark.latestDate,
      provenanceSha256: benchmark.provenanceSha256,
    };
  }

  getCountyWatchlist({ commodity = "maize_fao", limit = 8 } = {}) {
    const cid = normalizeCommodityId(commodity);
    if (!cid) {
      return { ok: false, reason: `Unsupported commodity '${commodity}'.` };
    }
    const max = Math.min(27, Math.max(1, Number(limit) || 8));
    const ranked = this.counties
      .filter((c) => c.commodities?.[cid]?.medianCloseKes != null)
      .map((c) => ({
        county: c.county,
        region: c.region,
        countyGroup: c.countyGroup,
        marketCount: c.marketCount,
        medianCloseKes: c.commodities[cid].medianCloseKes,
        minCloseKes: c.commodities[cid].minCloseKes,
        maxCloseKes: c.commodities[cid].maxCloseKes,
        medianYoyPct: c.commodities[cid].medianYoyPct,
      }))
      .sort((a, b) => (b.medianCloseKes || 0) - (a.medianCloseKes || 0));

    return {
      ok: true,
      commodity: cid,
      commodityLabel: COMMODITY_META[cid].label,
      countyCount: ranked.length,
      watchlist: ranked.slice(0, max),
      provenanceSha256: this.provenance.sourceSha256 || null,
    };
  }
}
