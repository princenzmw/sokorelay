import { loadOracleEngine } from "./oracle-data-loader.js";

const SVG_NS = "http://www.w3.org/2000/svg";

class OraclePage {
  constructor() {
    this.engine = null;
  }

  async init() {
    this.engine = await loadOracleEngine();
    const prov = this.engine.provenance;
    document.querySelector("#kpi-markets").textContent = String(prov.marketCount || 233);
    document.querySelector("#kpi-counties").textContent = String(prov.countyCount || 27);
    document.querySelector("#kpi-rows").textContent = Number(prov.totalRows || 55692).toLocaleString("en-US");
    document.querySelector("#provenance-hash").textContent = `sha256: ${String(prov.sourceSha256 || "").slice(0, 12)}`;

    const watch = this.engine.getCountyWatchlist({ commodity: "maize_fao", limit: 27 });
    const spreadEl = document.querySelector("#county-spread-strip");
    if (watch.ok && watch.watchlist.length >= 2 && spreadEl) {
      const hi = watch.watchlist[0];
      const lo = watch.watchlist[watch.watchlist.length - 1];
      spreadEl.textContent = `Latest Kenyan maize spread (${prov.dateMax}): ${hi.county} median ${hi.medianCloseKes} KES/kg vs ${lo.county} median ${lo.medianCloseKes} KES/kg across ${prov.marketCount} physical markets.`;
    }

    const countySelect = document.querySelector("#fair-county");
    for (const c of this.engine.counties) {
      const opt = document.createElement("option");
      opt.value = c.county;
      opt.textContent = `${c.county} (${c.countyGroup === "Arid & Semi-Arid (ASAL)" ? "ASAL" : "Agri-Urban"})`;
      if (c.county === "Nairobi") opt.selected = true;
      countySelect.append(opt);
    }

    document.querySelector("#fairness-form").addEventListener("submit", (e) => {
      e.preventDefault();
      this.runFairnessCheck();
    });
    document.querySelector("#fair-county").addEventListener("change", () => this.runFairnessCheck());
    document.querySelector("#fair-commodity").addEventListener("change", () => {
      const cid = document.querySelector("#fair-commodity").value;
      const packInput = document.querySelector("#fair-pack");
      const priceInput = document.querySelector("#fair-price");
      if (cid === "livestock_goat_s_fao") {
        packInput.value = "1";
        priceInput.value = "6500";
      } else if (cid === "beans") {
        packInput.value = "90";
        priceInput.value = "13500";
      } else {
        packInput.value = "90";
        priceInput.value = "5400";
      }
      this.runFairnessCheck();
    });

    document.querySelector("#mkt-search").addEventListener("input", () => this.renderMarkets());
    document.querySelector("#mkt-group").addEventListener("change", () => this.renderMarkets());
    document.querySelector("#test-mcp-btn")?.addEventListener("click", () => this.testLiveMcp());

    this.runFairnessCheck();
    this.renderMarkets();
  }

  async testLiveMcp() {
    const out = document.querySelector("#mcp-live-status");
    const county = document.querySelector("#fair-county")?.value || "Nairobi";
    const commodity = document.querySelector("#fair-commodity")?.value || "maize_fao";
    const packKg = Number(document.querySelector("#fair-pack")?.value) || 90;
    const quotedPriceKes = Number(document.querySelector("#fair-price")?.value) || 5400;
    if (out) out.textContent = "Calling live Cloudflare Worker /mcp...";
    const started = performance.now();
    try {
      const res = await fetch("https://mzigo-oracle-mcp.pnzamuwe.workers.dev/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: Date.now(),
          method: "tools/call",
          params: { name: "check_quote_fairness", arguments: { county, commodity, quotedPriceKes, packKg } },
        }),
      });
      const elapsed = Math.round(performance.now() - started);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rpc = await res.json();
      const data = JSON.parse(rpc?.result?.content?.[0]?.text || "{}");
      if (!data.ok) throw new Error(data.reason || "Unexpected response");
      const sign = data.deviationPct >= 0 ? "+" : "";
      if (out) {
        out.textContent = `${elapsed} ms | ${data.verdict}: ${data.county} (${data.marketCount} mkts) median ${data.countyMedianKes} KES/${data.unit}, quote ${data.normalizedUnitKes} (${sign}${data.deviationPct}%), 12m ${data.min12mKes} to ${data.max12mKes}.`;
      }
    } catch (err) {
      if (out) out.textContent = `MCP call failed: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  runFairnessCheck() {
    if (!this.engine) return;
    const county = document.querySelector("#fair-county").value;
    const commodity = document.querySelector("#fair-commodity").value;
    const packKg = Number(document.querySelector("#fair-pack").value);
    const quotedPriceKes = Number(document.querySelector("#fair-price").value);

    const check = this.engine.checkQuoteFairness({ county, commodity, quotedPriceKes, packKg });
    const box = document.querySelector("#fairness-result");
    if (!check.ok) {
      box.className = "verdict-banner gouge";
      box.textContent = check.reason;
      return;
    }

    const cls = check.verdict === "FAIR" ? "fair" : check.verdict === "ELEVATED" ? "elevated" : "gouge";
    box.className = `verdict-banner ${cls}`;
    const sign = check.deviationPct >= 0 ? "+" : "";
    box.textContent = `${check.verdict}: ${check.normalizedUnitKes} KES/${check.unit} against ${check.county} median ${check.countyMedianKes} KES/${check.unit} (${sign}${check.deviationPct}%, ${check.marketCount} markets, 12-month median range ${check.min12mKes} to ${check.max12mKes} KES, latest ${check.latestDate}).`;

    const bench = this.engine.getMarketBenchmark({ marketOrCounty: county, commodity, preferCounty: true });
    if (bench.ok) {
      this.renderTrend(bench);
    }
  }

  renderTrend(bench) {
    document.querySelector("#trend-title").textContent = `${bench.county}: ${bench.commodityLabel}`;
    const svg = document.querySelector("#trend-svg");
    svg.replaceChildren();
    const pts = bench.trend24m || [];
    if (pts.length < 2) return;

    const vals = pts.map((p) => p.medianKes);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = Math.max(0.01, max - min);
    const w = 520;
    const h = 140;
    const padX = 32;
    const padY = 22;

    const coords = pts.map((p, i) => {
      const x = padX + (i / (pts.length - 1)) * (w - padX * 2);
      const y = h - padY - ((p.medianKes - min) / span) * (h - padY * 2);
      return { x, y, p };
    });

    const midY = h - padY - 0.5 * (h - padY * 2);
    const guide = document.createElementNS(SVG_NS, "line");
    guide.setAttribute("x1", String(padX));
    guide.setAttribute("x2", String(w - padX));
    guide.setAttribute("y1", midY.toFixed(1));
    guide.setAttribute("y2", midY.toFixed(1));
    guide.setAttribute("stroke", "#d5dad6");
    guide.setAttribute("stroke-dasharray", "4 4");
    svg.append(guide);

    const poly = document.createElementNS(SVG_NS, "polyline");
    poly.setAttribute("fill", "none");
    poly.setAttribute("stroke", "#0e4d64");
    poly.setAttribute("stroke-width", "2.4");
    poly.setAttribute("points", coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" "));
    svg.append(poly);

    const last = coords[coords.length - 1];
    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("cx", last.x.toFixed(1));
    dot.setAttribute("cy", last.y.toFixed(1));
    dot.setAttribute("r", "4");
    dot.setAttribute("fill", "#0e4d64");
    svg.append(dot);

    const startLabel = document.createElementNS(SVG_NS, "text");
    startLabel.setAttribute("x", String(padX));
    startLabel.setAttribute("y", String(h - 6));
    startLabel.setAttribute("font-size", "10");
    startLabel.setAttribute("fill", "#525b56");
    startLabel.textContent = `${pts[0].date}: ${pts[0].medianKes} KES`;

    const endLabel = document.createElementNS(SVG_NS, "text");
    endLabel.setAttribute("x", String(w - padX));
    endLabel.setAttribute("y", "14");
    endLabel.setAttribute("text-anchor", "end");
    endLabel.setAttribute("font-size", "10");
    endLabel.setAttribute("font-weight", "700");
    endLabel.setAttribute("fill", "#0e4d64");
    endLabel.textContent = `${pts[pts.length - 1].date}: ${pts[pts.length - 1].medianKes} KES`;

    svg.append(startLabel, endLabel);
  }

  renderMarkets() {
    if (!this.engine) return;
    const query = document.querySelector("#mkt-search").value;
    const countyGroup = document.querySelector("#mkt-group").value;
    const res = this.engine.listMarkets({ query, countyGroup, limit: 45 });
    const tbody = document.querySelector("#markets-tbody");
    tbody.replaceChildren();
    for (const m of res.markets) {
      const tr = document.createElement("tr");
      tr.addEventListener("click", () => {
        const sel = document.querySelector("#fair-county");
        if (sel) {
          sel.value = m.county;
          this.runFairnessCheck();
        }
      });
      const vals = [
        { text: m.mktName, num: false },
        { text: m.county, num: false },
        { text: m.maizeKesPerKg != null ? `${m.maizeKesPerKg}` : "-", num: true },
        { text: m.beansKesPerKg != null ? `${m.beansKesPerKg}` : "-", num: true },
        { text: m.goatKesPerHead != null ? `${m.goatKesPerHead}` : "-", num: true },
      ];
      for (const cell of vals) {
        const td = document.createElement("td");
        if (cell.num) td.className = "num-col";
        td.textContent = cell.text;
        tr.append(td);
      }
      tbody.append(tr);
    }
  }
}

export const App = { page: new OraclePage() };

if (typeof window !== "undefined") {
  window.addEventListener("DOMContentLoaded", () => {
    App.page.init().catch((err) => {
      const box = document.querySelector("#fairness-result");
      if (box) box.textContent = err.message;
    });
  });
}
