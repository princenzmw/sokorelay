import { App } from "./script.js";

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_catalog",
      description: "Read current wholesale maize, beans, and goat lots, pack weights, KES prices, stock levels, and version numbers at Rift Valley Co-op.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          commodity: { type: "string", description: "Optional filter such as maize_fao, beans, or livestock_goat_s_fao." },
        },
      },
      execute: (args) => App.page.getCatalog(args || {}),
    });

    actions.register({
      name: "quote_lot",
      description: "Calculate an exact ex-works wholesale quote for a lot and return its current expectedVersion and packPriceKes.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["lotId", "packs"],
        properties: {
          lotId: { type: "string", enum: ["rv-maize-90", "rv-beans-90", "rv-goat-1"] },
          packs: { type: "integer", minimum: 1, maximum: 500 },
        },
      },
      execute: (args) => App.page.quoteLot(args),
    });

    actions.register({
      name: "reserve_lot",
      description: "Reserve stock for a wholesale lot using expectedVersion and quotedPackPriceKes. First call website_get_catalog or website_quote_lot in this turn. The browser asks the visitor to confirm.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["lotId", "packs", "expectedVersion", "quotedPackPriceKes"],
        properties: {
          lotId: { type: "string", enum: ["rv-maize-90", "rv-beans-90", "rv-goat-1"] },
          packs: { type: "integer", minimum: 1, maximum: 500 },
          expectedVersion: { type: "integer", minimum: 1 },
          quotedPackPriceKes: { type: "number", minimum: 1 },
          buyerRef: { type: "string", minLength: 1, maxLength: 60 },
        },
      },
      execute: (args) => App.page.reserveLot(args),
    });
  }
}

export const registerActions = SiteActions.registerActions;
