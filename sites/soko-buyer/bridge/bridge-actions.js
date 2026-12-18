class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "get_buyer_state",
      description: "Read public SokoRelay Buyer Desk capabilities, supported staples, and partner links. Never exposes private budget ceilings or buyer details.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => ({
        ok: true,
        desk: "SokoRelay Procurement Desk",
        supportedCommodities: ["maize_fao", "beans", "livestock_goat_s_fao"],
        privacyPolicy: "Private cash ceilings and M-Pesa phones remain inside browser-local sly_data.",
        partners: {
          oracle: "https://mzigo-oracle.pages.dev/mzigo_oracle",
          riftCoop: "https://rift-coop.pages.dev/rift_coop",
          coastalDepot: "https://coastal-depot.pages.dev/coastal_depot",
        },
      }),
    });
  }
}

export const registerActions = BridgeActions.registerActions;
