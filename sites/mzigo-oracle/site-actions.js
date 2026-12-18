import { loadOracleEngine } from "./oracle-data-loader.js";

/**
 * Registers Mzigo Price Oracle actions for the local page assistant.
 */
class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.overviewAction());
    actions.register(SiteActions.listMarketsAction());
    actions.register(SiteActions.benchmarkAction());
    actions.register(SiteActions.fairnessAction());
    actions.register(SiteActions.watchlistAction());
  }

  static overviewAction() {
    return {
      name: "get_oracle_overview",
      description: "Read dataset provenance, market count, county count, date coverage, and supported commodities on this oracle.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => {
        const engine = await loadOracleEngine();
        return {
          ok: true,
          ...engine.provenance,
          sampleCounties: engine.counties.slice(0, 10).map((c) => c.county),
        };
      },
    };
  }

  static listMarketsAction() {
    return {
      name: "list_markets",
      description: "List Kenyan physical markets from the 233-market RTFP index filtered by county, countyGroup, or search query.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          county: { type: "string", description: "Optional county name such as Nairobi, Uasin Gishu, Mombasa, or Turkana." },
          countyGroup: { type: "string", description: "Optional group filter: ASAL or Agricultural." },
          query: { type: "string", description: "Optional substring matching market name or county." },
          limit: { type: "integer", minimum: 1, maximum: 50, description: "Max rows to return (default 15)." },
        },
      },
      execute: async (args) => (await loadOracleEngine()).listMarkets(args || {}),
    };
  }

  static benchmarkAction() {
    return {
      name: "get_market_benchmark",
      description: "Return latest KES price, county median, 12-month min/max/std, YoY inflation, and 12-month trend for a market or county.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["marketOrCounty"],
        properties: {
          marketOrCounty: { type: "string", description: "Kenyan market or county name (e.g. Nairobi, Eldoret, Nakuru, Garissa)." },
          commodity: {
            type: "string",
            enum: ["maize_fao", "beans", "livestock_goat_s_fao"],
            description: "Commodity id: maize_fao, beans, or livestock_goat_s_fao.",
          },
        },
      },
      execute: async (args) => (await loadOracleEngine()).getMarketBenchmark(args || {}),
    };
  }

  static fairnessAction() {
    return {
      name: "check_quote_fairness",
      description: "Check whether a quoted supplier price in KES is FAIR, ELEVATED, GOUGE_ALERT, or SUSPICIOUSLY_LOW against county RTFP benchmarks.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["county", "commodity", "quotedPriceKes"],
        properties: {
          county: { type: "string", description: "Kenyan county name." },
          commodity: { type: "string", enum: ["maize_fao", "beans", "livestock_goat_s_fao"] },
          quotedPriceKes: { type: "number", minimum: 1, description: "Quoted total price in KES for the pack or head." },
          packKg: { type: "number", minimum: 0.1, description: "Pack weight in kg (e.g. 90 for a 90 kg bag, 1 for 1 kg). Ignored for goats." },
        },
      },
      execute: async (args) => (await loadOracleEngine()).checkQuoteFairness(args || {}),
    };
  }

  static watchlistAction() {
    return {
      name: "get_county_watchlist",
      description: "Rank Kenyan counties by latest median staple price and YoY inflation for maize_fao, beans, or livestock_goat_s_fao.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          commodity: { type: "string", enum: ["maize_fao", "beans", "livestock_goat_s_fao"] },
          limit: { type: "integer", minimum: 1, maximum: 27 },
        },
      },
      execute: async (args) => (await loadOracleEngine()).getCountyWatchlist(args || {}),
    };
  }
}

export const registerActions = SiteActions.registerActions;
