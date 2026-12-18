import { App } from "./script.js";

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_buyer_state",
      description: "Read the current restocking basket, destination county, version, partner directory links, and latest audit summary. Private budget numbers stay hidden in sly_data.",
      effect: "read",
      slyData: { reads: ["cashCeilingKes", "reserveBufferKes"], writes: [] },
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: (_args, context) => App.page.getPublicState(context?.slyData),
    });

    actions.register({
      name: "set_basket",
      description: "Update the buyer's restocking basket quantities (maizeKg, beansKg, goatsHead) or destination Kenyan county. Reversible page change.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          county: { type: "string", description: "Any of the 27 supported Kenyan counties (e.g., Nairobi, Nakuru, Mombasa, Uasin Gishu, Garissa, Turkana, Mandera)." },
          maizeKg: { type: "integer", minimum: 0, maximum: 5000 },
          beansKg: { type: "integer", minimum: 0, maximum: 5000 },
          goatsHead: { type: "integer", minimum: 0, maximum: 100 },
        },
      },
      execute: (args) => App.page.setBasket(args || {}),
    });

    actions.register({
      name: "audit_and_plan_split",
      description: "Run deterministic landed-cost calculation, Mzigo Price Oracle fairness check, prompt-injection scan, and budget-safe split allocation across supplier lots.",
      effect: "read",
      slyData: { reads: ["cashCeilingKes", "reserveBufferKes"], writes: [] },
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: (_args, context) => App.page.runAuditAndPlan(context?.slyData),
    });

    actions.register({
      name: "stage_purchase_order",
      description: "Stage and cryptographically sign (ECDSA P-256) the purchase order for the current split allocation. Call website_get_buyer_state in this turn first for expectedVersion. The browser asks the visitor to confirm.",
      effect: "irreversible",
      slyData: {
        reads: ["cashCeilingKes", "reserveBufferKes"],
        writes: ["lastReceiptId", "lastAuditSummary"],
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["expectedVersion"],
        properties: {
          expectedVersion: { type: "integer", minimum: 1 },
          orderNote: { type: "string", maxLength: 100 },
        },
      },
      execute: (args, context) => App.page.stagePurchaseOrder(args, context?.slyData),
    });
  }
}

export const registerActions = SiteActions.registerActions;
