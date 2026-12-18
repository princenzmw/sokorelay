import { WholesaleStore, RIFT_COOP_CONFIG } from "../coop-store.js";
import { generateSigningKeyPair, signReceipt } from "../lib/oaw-guard/receipt-crypto.js";

/**
 * Origin-isolated confirmation window for partner-initiated lot reservations.
 */
export class WriteWindow {
  static CALLERS = [
    "https://sokorelay.pages.dev",
  ];

  static FIELDS = [
    { name: "shopName", label: "Buyer / Duka Name", type: "text", autocomplete: "organization", maxLength: 80 },
    { name: "phone", label: "Dispatch Phone (+254...)", type: "tel", autocomplete: "tel", maxLength: 24 },
  ];

  static SITE_NAME = "Rift Valley Grain & Livestock Co-op";
  static CONFIRM_LABEL = "Confirm Lot Reservation";

  static definition() {
    return {
      name: "reserve_lot",
      description: "Reserve stock for a wholesale lot in one call. Call get_catalog or quote_lot first. A window opens on Rift Valley Co-op where the buyer checks totals and enters dispatch contact, so never ask for contact details in chat.",
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: WriteWindow.CALLERS,
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["lotId", "packs", "expectedVersion", "quotedPackPriceKes"],
        properties: {
          lotId: { type: "string", enum: ["rv-maize-90", "rv-beans-90", "rv-goat-1"] },
          packs: { type: "integer", minimum: 1, maximum: 500 },
          expectedVersion: { type: "integer", minimum: 1 },
          quotedPackPriceKes: { type: "number", minimum: 1 },
        },
      },
      execute: WriteWindow.start,
    };
  }

  static start(args, context) {
    const store = new WholesaleStore(RIFT_COOP_CONFIG);
    const problem = store.problem(args);
    if (problem) {
      return { ok: false, reason: problem };
    }
    const state = {
      store,
      request: args,
      caller: WriteWindow.hostOf(context?.callerOrigin),
      done: false,
    };
    return new Promise((resolve) => WriteWindow.showForm(state, resolve));
  }

  static showForm(state, resolve) {
    state.resolve = resolve;
    document.title = WriteWindow.SITE_NAME;
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = new URL("../styles.css", import.meta.url).href;
    document.head.append(sheet);

    const header = document.createElement("header");
    header.className = "masthead";
    const hWrap = document.createElement("div");
    hWrap.className = "container";
    const title = document.createElement("h1");
    title.className = "wordmark";
    title.textContent = WriteWindow.SITE_NAME;
    hWrap.append(title);
    header.append(hWrap);

    const main = document.createElement("main");
    main.className = "container panel";
    main.style.marginTop = "24px";

    const quote = state.store.quoteLot(state.request);
    const h2 = document.createElement("h2");
    h2.textContent = "Confirm Wholesale Lot Reservation";
    const intro = document.createElement("p");
    intro.className = "subline";
    intro.textContent = `The assistant on ${state.caller} requested this hold. Your contact details stay on this site and are omitted from the chat receipt.`;

    const summary = document.createElement("div");
    summary.className = "status-banner fair";
    summary.textContent = `${quote.title}: ${quote.packs} pack(s) (${quote.units} ${quote.commodity === "livestock_goat_s_fao" ? "head" : "kg"}), total ${quote.totalExWorksKes.toLocaleString("en-US")} KES, inventory v${quote.expectedVersion}`;

    const form = document.createElement("form");
    form.className = "field-grid";
    form.style.marginTop = "16px";
    state.form = form;

    for (const f of WriteWindow.FIELDS) {
      const label = document.createElement("label");
      const span = document.createElement("span");
      span.textContent = f.label;
      const input = document.createElement("input");
      input.name = f.name;
      input.type = f.type;
      input.autocomplete = f.autocomplete;
      input.maxLength = f.maxLength;
      input.required = true;
      label.append(span, input);
      form.append(label);
    }

    const actions = document.createElement("div");
    actions.className = "form-actions";
    const confirmBtn = document.createElement("button");
    confirmBtn.type = "submit";
    confirmBtn.className = "btn-solid";
    confirmBtn.textContent = WriteWindow.CONFIRM_LABEL;
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn-outline";
    cancelBtn.textContent = "Cancel";
    actions.append(confirmBtn, cancelBtn);
    form.append(actions);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (state.done) return;
      const shopName = form.elements.shopName.value.trim();
      const phone = form.elements.phone.value.trim();
      if (!shopName || !phone) return;
      state.done = true;

      const res = state.store.reserveLot({
        ...state.request,
        idempotencyKey: `bridge-${Date.now()}`,
        buyerRef: "Verified-Window-Buyer",
      });
      if (!res.ok) {
        main.textContent = res.reason;
        resolve(res);
        return;
      }
      const pair = await generateSigningKeyPair();
      const receipt = await signReceipt(res, pair.privateKey, pair.publicJwk);
      main.replaceChildren();
      const doneH2 = document.createElement("h2");
      doneH2.textContent = `Reserved: ${res.reference}`;
      const doneP = document.createElement("p");
      doneP.textContent = `${res.summary} Signed ECDSA receipt attached to caller chat.`;
      main.append(doneH2, doneP);
      resolve({ ok: true, reference: res.reference, summary: res.summary, receipt });
    });

    cancelBtn.addEventListener("click", () => {
      if (state.done) return;
      state.done = true;
      resolve({ ok: false, reason: "The buyer cancelled in Rift Valley Co-op's window." });
    });

    main.append(h2, intro, summary, form);
    document.body.append(header, main);
    form.elements.shopName.focus();
  }

  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "partner site";
    }
  }
}
