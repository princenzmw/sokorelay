import { verifyReceipt } from "./receipt-crypto.js";

const BaseElement = typeof HTMLElement === "undefined" ? class {} : HTMLElement;

/**
 * Reusable `<oaw-privacy-ledger>` Web Component (open shadow DOM, Trusted-Types safe).
 * Displays outbound peer-call egress records, blocked prompt-injection events,
 * and verifiable ECDSA P-256 receipts with 1-click 1-byte tamper detection.
 */
export class OawPrivacyLedgerElement extends BaseElement {
  constructor() {
    super();
    this._events = [];
    this._receipts = [];
    this.attachShadow({ mode: "open" });
  }

  connectedCallback() {
    this.render();
  }

  setEntries({ events = [], receipts = [] } = {}) {
    this._events = Array.isArray(events) ? events : [];
    this._receipts = Array.isArray(receipts) ? receipts : [];
    this.render();
  }

  addEvent(entry) {
    this._events = [entry, ...this._events].slice(0, 50);
    this.render();
  }

  addReceipt(receipt) {
    this._receipts = [receipt, ...this._receipts].slice(0, 20);
    this.render();
  }

  render() {
    const root = this.shadowRoot;
    if (!root) return;
    root.replaceChildren();

    const style = document.createElement("style");
    style.textContent = `
      :host { display: block; font-family: var(--oaw-font, "IBM Plex Sans", system-ui, sans-serif); color: var(--oaw-ink, #141917); }
      .wrap { border-top: 2px solid var(--oaw-ink, #141917); background: var(--oaw-surface, #ffffff); padding: 14px 0 4px; }
      .head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 10px; flex-wrap: wrap; }
      h3 { margin: 0; font-size: 14px; font-weight: 700; letter-spacing: -0.01em; color: var(--oaw-ink, #141917); }
      .meta { font-size: 12px; color: var(--oaw-muted, #525b56); font-variant-numeric: tabular-nums; }
      .list { border-top: 1px solid var(--oaw-line, #d5dad6); margin-bottom: 14px; }
      .row-item { border-bottom: 1px solid var(--oaw-line, #d5dad6); padding: 10px 12px; font-size: 12px; background: #ffffff; border-left: 3px solid transparent; }
      .row-item.warn { border-left-color: #b45309; background: #fffbeb; }
      .row-item.bad { border-left-color: #b91c1c; background: #fef2f2; }
      .row-item.ok { border-left-color: #15803d; background: #f3faf5; }
      .row-top { display: flex; justify-content: space-between; gap: 8px; align-items: center; margin-bottom: 4px; }
      .tag { font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 3px; background: #eef1ef; color: #2b332f; }
      .row-item.warn .tag { background: #fef3c7; color: #92400e; }
      .row-item.bad .tag { background: #fee2e2; color: #991b1b; }
      .row-item.ok .tag { background: #dcfce7; color: #166534; }
      .mono { font-family: var(--oaw-mono, "IBM Plex Mono", ui-monospace, monospace); font-size: 11px; color: var(--oaw-muted, #525b56); overflow-wrap: anywhere; }
      .actions { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
      button { border: 1px solid var(--oaw-ink, #141917); background: var(--oaw-ink, #141917); color: #ffffff; border-radius: 4px; padding: 5px 10px; font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; }
      button:hover { opacity: 0.9; }
      button.alt { background: #ffffff; color: var(--oaw-ink, #141917); border-color: var(--oaw-line, #9ca39e); }
      .status { margin-top: 6px; font-size: 11px; font-weight: 600; }
    `;
    root.append(style);

    const wrap = document.createElement("div");
    wrap.className = "wrap";

    const head = document.createElement("div");
    head.className = "head";
    const heading = document.createElement("h3");
    heading.textContent = "Outbound filter and signed receipts";
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = `${this._events.length} egress checks, ${this._receipts.length} signed receipts`;
    head.append(heading, meta);
    wrap.append(head);

    const eventList = document.createElement("div");
    eventList.className = "list";
    if (this._events.length === 0) {
      const empty = document.createElement("div");
      empty.className = "row-item";
      empty.textContent = "Run a 140-character scrub test or seal an order to inspect what leaves this tab.";
      eventList.append(empty);
    } else {
      for (const item of this._events.slice(0, 8)) {
        const row = document.createElement("div");
        row.className = `row-item ${item.status === "blocked" ? "bad" : item.status === "redacted" ? "warn" : "ok"}`;
        const top = document.createElement("div");
        top.className = "row-top";
        const title = document.createElement("strong");
        title.textContent = item.target || "Peer egress";
        const badge = document.createElement("span");
        badge.className = "tag";
        badge.textContent = item.status === "blocked" ? "Blocked" : item.status === "redacted" ? "Redacted" : "Clean";
        top.append(title, badge);
        const detail = document.createElement("div");
        detail.className = "mono";
        detail.textContent = item.summary || "";
        row.append(top, detail);
        eventList.append(row);
      }
    }
    wrap.append(eventList);

    if (this._receipts.length > 0) {
      const rHead = document.createElement("div");
      rHead.className = "head";
      const rHeading = document.createElement("h3");
      rHeading.textContent = "Signed purchase order receipts";
      rHead.append(rHeading);
      wrap.append(rHead);

      const rList = document.createElement("div");
      rList.className = "list";
      for (const receipt of this._receipts.slice(0, 5)) {
        const row = document.createElement("div");
        row.className = "row-item";
        const top = document.createElement("div");
        top.className = "row-top";
        const idEl = document.createElement("strong");
        idEl.textContent = receipt.payload?.reference || "Signed receipt";
        const alg = document.createElement("span");
        alg.className = "tag";
        alg.textContent = receipt.algorithm || "ECDSA-P256";
        top.append(idEl, alg);

        const hashEl = document.createElement("div");
        hashEl.className = "mono";
        hashEl.textContent = `Chain digest: ${receipt.chainHash}`;

        const status = document.createElement("div");
        status.className = "status";
        status.textContent = "Signed in browser. Verify or tamper-test below.";

        const actions = document.createElement("div");
        actions.className = "actions";
        const verifyBtn = document.createElement("button");
        verifyBtn.type = "button";
        verifyBtn.textContent = "Verify signature";
        verifyBtn.addEventListener("click", async () => {
          const res = await verifyReceipt(receipt);
          status.textContent = res.valid ? `Valid: ${res.reason}` : `Invalid: ${res.reason}`;
          row.className = `row-item ${res.valid ? "ok" : "bad"}`;
        });

        const tamperBtn = document.createElement("button");
        tamperBtn.type = "button";
        tamperBtn.className = "alt";
        tamperBtn.textContent = "Simulate 1-byte edit";
        tamperBtn.addEventListener("click", async () => {
          const mutated = structuredClone(receipt);
          mutated.payload = { ...(mutated.payload || {}), tamperedByte: 1 };
          const res = await verifyReceipt(mutated);
          status.textContent = res.valid ? "Unexpected pass" : `Tamper caught: ${res.reason}`;
          row.className = `row-item ${res.valid ? "ok" : "warn"}`;
        });

        const downloadBtn = document.createElement("button");
        downloadBtn.type = "button";
        downloadBtn.className = "alt";
        downloadBtn.textContent = "Download JSON";
        downloadBtn.addEventListener("click", () => {
          const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `${String(receipt.payload?.reference || "receipt").toLowerCase()}.json`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        });

        actions.append(verifyBtn, tamperBtn, downloadBtn);
        row.append(top, hashEl, actions, status);
        rList.append(row);
      }
      wrap.append(rList);
    }

    root.append(wrap);
  }
}

export function registerPrivacyLedgerElement(tagName = "oaw-privacy-ledger") {
  if (typeof customElements !== "undefined" && !customElements.get(tagName)) {
    customElements.define(tagName, OawPrivacyLedgerElement);
  }
}
