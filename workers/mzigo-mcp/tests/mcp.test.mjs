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

  const callRes = await handleMcpRequest(
    new Request("https://mcp.example/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "check_quote_fairness",
          arguments: { county: "Nairobi", commodity: "maize_fao", quotedPriceKes: 5400, packKg: 90 },
        },
      }),
    }),
  );
  assert.equal(callRes.status, 200);
  const callJson = await callRes.json();
  const payload = JSON.parse(callJson.result.content[0].text);
  assert.equal(payload.ok, true);
  assert.equal(payload.verdict, "FAIR");
});
