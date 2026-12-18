import { loadOracleEngine } from "../oracle-data-loader.js";

/**
 * Public read-only bridge actions shared with every Open Agentic Website ("*").
 */
class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "get_oracle_overview",
      description: "Read Mzigo Price Oracle provenance, dataset coverage (233 markets, 27 counties), and supported commodities.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => {
        const engine = await loadOracleEngine();
        return { ok: true, ...engine.provenance };
      },
    });

    actions.register({
      name: "list_markets",
      description: "List Kenyan physical markets from the 233-market RTFP index filtered by county, countyGroup, or query.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          county: { type: "string" },
          countyGroup: { type: "string" },
          query: { type: "string" },
          limit: { type: "integer", minimum: 1, maximum: 50 },
        },
      },
      execute: async (args) => (await loadOracleEngine()).listMarkets(args || {}),
    });

    actions.register({
      name: "get_market_benchmark",
      description: "Get latest KES price, county median, 12-month bounds, and YoY inflation for a Kenyan market or county.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["marketOrCounty"],
        properties: {
          marketOrCounty: { type: "string" },
          commodity: { type: "string", enum: ["maize_fao", "beans", "livestock_goat_s_fao"] },
        },
      },
      execute: async (args) => (await loadOracleEngine()).getMarketBenchmark(args || {}),
    });

    actions.register({
      name: "check_quote_fairness",
      description: "Check whether a quoted supplier price in KES is FAIR, ELEVATED, GOUGE_ALERT, or SUSPICIOUSLY_LOW against Kenyan RTFP county medians.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["county", "commodity", "quotedPriceKes"],
        properties: {
          county: { type: "string" },
          commodity: { type: "string", enum: ["maize_fao", "beans", "livestock_goat_s_fao"] },
          quotedPriceKes: { type: "number", minimum: 1 },
          packKg: { type: "number", minimum: 0.1 },
        },
      },
      execute: async (args) => (await loadOracleEngine()).checkQuoteFairness(args || {}),
    });

    actions.register({
      name: "get_county_watchlist",
      description: "Rank Kenyan counties by latest median staple price and YoY inflation.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          commodity: { type: "string", enum: ["maize_fao", "beans", "livestock_goat_s_fao"] },
          limit: { type: "integer", minimum: 1, maximum: 27 },
        },
      },
      execute: async (args) => (await loadOracleEngine()).getCountyWatchlist(args || {}),
    });
  }
}

export const registerActions = BridgeActions.registerActions;
