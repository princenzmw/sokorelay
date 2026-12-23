import test from "node:test";
import assert from "node:assert/strict";
import { handleMcpRequest } from "../src/index.js";

test("mzigo-mcp handles CORS preflight, /health, initialize, tools/list, and tools/call", async () => {
  const preflight = await handleMcpRequest(new Request("https://mcp.example/mcp", { method: "OPTIONS" }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "*");

  const manifestGet = await handleMcpRequest(new Request("https://mcp.example/agent-manifest.json", { method: "GET" }));
  assert.equal(manifestGet.status, 200);
  assert.equal(manifestGet.headers.get("Access-Control-Allow-Origin"), "*");
  const manifest = await manifestGet.json();
  assert.equal(manifest.networks[0].hocon, "https://mzigo-oracle.pages.dev/mzigo_oracle.network.json");
  assert.equal(manifest.llm_router.base_url, "https://api.otari.ai/api/v1");
  assert.deepEqual(manifest.allowed_peers, []);
  assert.equal(manifest.peer_policy.mode, "closed");
  assert.equal(manifest.agent_mcp.available, true);
  assert.equal(manifest.agent_mcp.endpoint, "https://mzigo-oracle-mcp.pnzamuwe.workers.dev/mcp");
  assert.equal(manifest.actions.agentTools.length, 5);

  const manifestHead = await handleMcpRequest(new Request("https://mcp.example/agent-manifest.json", { method: "HEAD" }));
  assert.equal(manifestHead.status, 200);

  const health = await handleMcpRequest(new Request("https://mcp.example/health", { method: "GET" }));
  assert.equal(health.status, 200);
  const hJson = await health.json();
  assert.equal(hJson.markets, 233);
  assert.equal(hJson.counties, 27);

  const listRes = await handleMcpRequest(
    new Request("https://mcp.example/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }),
  );
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.equal(listJson.result.tools.length, 5);
  for (const tool of listJson.result.tools) {
    assert.deepEqual(tool.annotations, {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
  }

  async function callTool(id, name, args = {}) {
    const res = await handleMcpRequest(
      new Request("https://mcp.example/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }),
      }),
    );
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.result.isError, false);
    return JSON.parse(json.result.content[0].text);
  }

  const overview = await callTool(2, "get_oracle_overview");
  assert.equal(overview.ok, true);
  assert.equal(overview.marketCount, 233);
  assert.equal(overview.countyCount, 27);
  assert.match(overview.sourceSha256, /^[0-9a-f]{64}$/);

  const markets = await callTool(3, "list_markets", { county: "Nairobi", limit: 20 });
  assert.equal(markets.ok, true);
  assert.equal(markets.totalMatched, 8);
  assert.equal(markets.markets.length, 8);

  const benchmark = await callTool(4, "get_market_benchmark", {
    marketOrCounty: "Mandera",
    commodity: "maize_fao",
  });
  assert.equal(benchmark.ok, true);
  assert.equal(benchmark.county, "Mandera");
  assert.ok(benchmark.countyMedianKes > 0);

  const fairness = await callTool(5, "check_quote_fairness", {
    county: "Nairobi",
    commodity: "maize_fao",
    quotedPriceKes: 5400,
    packKg: 90,
  });
  assert.equal(fairness.ok, true);
  assert.equal(fairness.verdict, "FAIR");

  const watchlist = await callTool(6, "get_county_watchlist", {
    commodity: "maize_fao",
    limit: 5,
  });
  assert.equal(watchlist.ok, true);
  assert.equal(watchlist.watchlist.length, 5);
  assert.ok(watchlist.watchlist[0].medianCloseKes >= watchlist.watchlist[4].medianCloseKes);
});
