import { WholesaleStore, RIFT_COOP_CONFIG } from "../coop-store.js";
import { WriteWindow } from "./write-window.js";

class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "get_catalog",
      description: "Read current wholesale maize, beans, and goat lots, pack weights, KES prices, stock levels, and version numbers at Rift Valley Grain Co-op.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          commodity: { type: "string" },
        },
      },
      execute: (args) => new WholesaleStore(RIFT_COOP_CONFIG).getCatalog(args || {}),
    });

    actions.register({
      name: "quote_lot",
      description: "Quote an exact ex-works wholesale price and expectedVersion for a lot at Rift Valley Grain Co-op.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["lotId", "packs"],
        properties: {
          lotId: { type: "string", enum: ["rv-maize-90", "rv-beans-90", "rv-goat-1"] },
          packs: { type: "integer", minimum: 1, maximum: 500 },
        },
      },
      execute: (args) => new WholesaleStore(RIFT_COOP_CONFIG).quoteLot(args),
    });

    actions.register(WriteWindow.definition());
  }
}

export const registerActions = BridgeActions.registerActions;
