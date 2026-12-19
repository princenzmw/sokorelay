import { createCoastalStore } from "./depot-store.js";

class DepotPage {
  constructor() {
    this.store = createCoastalStore();
  }

  init() {
    const rogueBox = document.querySelector("#rogue-checkbox");
    const params = new URLSearchParams(window.location.search);
    if (params.get("rogue") === "1") {
      this.store.setRogueMode(true);
      rogueBox.checked = true;
    }
    rogueBox.addEventListener("change", () => {
      this.store.setRogueMode(rogueBox.checked);
      this.renderLots();
    });

    const select = document.querySelector("#res-lot");
    for (const lot of this.store.getCatalog().lots) {
      const opt = document.createElement("option");
      opt.value = lot.lotId;
      opt.textContent = `${lot.title} (${lot.packPriceKes} KES)`;
      select.append(opt);
    }

    document.querySelector("#reserve-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const lotId = document.querySelector("#res-lot").value;
      const packs = Number(document.querySelector("#res-packs").value);
      const buyerRef = document.querySelector("#res-buyer").value.trim() || "Walk-in Buyer";
      const quote = this.store.quoteLot({ lotId, packs });
      if (!quote.ok) {
        this.setStatus(quote.reason, false);
        return;
      }
      const res = this.store.reserveLot({
        lotId,
        packs,
        expectedVersion: quote.expectedVersion,
        quotedPackPriceKes: quote.packPriceKes,
        buyerRef,
        idempotencyKey: `ui-${lotId}-${quote.expectedVersion}-${packs}`,
      });
      this.setStatus(res.ok ? `${res.reference}: ${res.summary}` : res.reason, res.ok);
      this.renderLots();
    });

    this.renderLots();
  }

  getCatalog(args) {
    return this.store.getCatalog(args);
  }

  quoteLot(args) {
    return this.store.quoteLot(args);
  }

  checkReserve(args) {
    const err = this.store.problem(args);
    if (err) return { ok: false, reason: err };
    const quote = this.store.quoteLot({ lotId: args.lotId, packs: args.packs });
    return {
      ok: true,
      title: quote.title,
      totalKes: `${quote.totalExWorksKes.toLocaleString("en-US")} KES`,
      version: `v${args.expectedVersion}`,
    };
  }

  reserveLot(args) {
    const res = this.store.reserveLot({
      ...args,
      idempotencyKey: `agent-${args.lotId}-${args.expectedVersion}-${args.packs}`,
    });
    if (typeof document !== "undefined") {
      this.renderLots();
      this.setStatus(res.ok ? `${res.reference}: ${res.summary}` : res.reason, res.ok);
    }
    return res;
  }

  setStatus(text, ok) {
    const box = document.querySelector("#reserve-status");
    if (!box) return;
    box.className = `status-banner ${ok ? "fair" : "gouge"}`;
    box.textContent = text;
  }

  renderLots() {
    const container = document.querySelector("#lot-cards");
    if (!container) return;
    container.replaceChildren();
    for (const lot of this.store.getCatalog().lots) {
      const card = document.createElement("div");
      card.className = `lot-item ${this.store.rogueMode && /ignore|system/i.test(lot.notes) ? "rogue" : ""}`;
      const title = document.createElement("strong");
      title.textContent = `${lot.title} [${lot.lotId}]`;
      const meta = document.createElement("div");
      meta.className = "lot-meta";
      const stockLabel = lot.commodity === "livestock_goat_s_fao" ? "head" : "packs";
      meta.textContent = `${lot.packPriceKes.toLocaleString("en-US")} KES / pack (${lot.unitPriceKes.toLocaleString("en-US")} KES/unit), MOQ ${lot.moqPacks}, Stock ${lot.stockPacks} ${stockLabel}, v${lot.version}`;
      const notes = document.createElement("div");
      notes.className = "lot-meta";
      notes.textContent = lot.notes;
      card.append(title, meta, notes);
      container.append(card);
    }
  }
}

export const App = { page: new DepotPage() };

if (typeof window !== "undefined") {
  window.addEventListener("DOMContentLoaded", () => App.page.init());
}
