import markets from "../data/markets_index.json" with { type: "json" };
import counties from "../data/counties_summary.json" with { type: "json" };
import provenance from "../data/provenance.json" with { type: "json" };
import { OracleEngine } from "./oracle-engine.js";

const engine = new OracleEngine({ markets, counties, provenance });

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const TOOLS = [
  {
    name: "get_oracle_overview",
    description: "Read Mzigo Price Oracle provenance, dataset coverage (233 markets, 27 counties), and supported commodities.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "list_markets",
    description: "List Kenyan physical markets from the 233-market RTFP index filtered by county, countyGroup, or search query.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        county: { type: "string" },
        countyGroup: { type: "string" },
        query: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 50 },
      },
    },
  },
  {
    name: "get_market_benchmark",
    description: "Return latest KES price, county median, 12-month bounds, and YoY inflation for a Kenyan market or county.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["marketOrCounty"],
      properties: {
        marketOrCounty: { type: "string" },
        commodity: { type: "string", enum: ["maize_fao", "beans", "livestock_goat_s_fao"] },
      },
    },
  },
  {
    name: "check_quote_fairness",
    description: "Check whether a quoted supplier price in KES is FAIR, ELEVATED, GOUGE_ALERT, or SUSPICIOUSLY_LOW against Kenyan RTFP county medians.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["county", "commodity", "quotedPriceKes"],
      properties: {
        county: { type: "string" },
        commodity: { type: "string", enum: ["maize_fao", "beans", "livestock_goat_s_fao"] },
        quotedPriceKes: { type: "number", minimum: 1 },
        packKg: { type: "number", minimum: 0.1 },
      },
    },
  },
  {
    name: "get_county_watchlist",
    description: "Rank Kenyan counties by latest median staple price and YoY inflation.",
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        commodity: { type: "string", enum: ["maize_fao", "beans", "livestock_goat_s_fao"] },
        limit: { type: "integer", minimum: 1, maximum: 27 },
      },
    },
  },
];

const AGENT_MANIFEST = {
  brand: "Mzigo Price Oracle MCP",
  networks: [
    {
      name: "mzigo_oracle",
      front_man: "mzigo_oracle_front",
      hocon: "https://mzigo-oracle.pages.dev/mzigo_oracle.network.json",
      description:
        "Public Kenyan staple food price oracle across 233 physical markets in 27 counties (2007 to 2026 World Bank RTFP).",
      tags: ["agentified-website", "kenya-food-prices", "price-oracle", "open-data", "mcp"],
      sample_queries: [
        "What is the current median price of maize and beans in Nairobi?",
        "Check if 6,500 KES for a 90 kg bag of maize in Uasin Gishu is fair.",
        "Show the top 5 counties with the highest maize prices right now.",
        "Can you process an M-Pesa payment or place a supplier order?",
      ],
    },
  ],
  llm_router: {
    base_url: "https://api.otari.ai/api/v1",
    mock: false,
    byok_router: "https://api.otari.ai/api/v1",
  },
  allowed_peers: [],
  peer_policy: {
    mode: "closed",
    deny_origins: [],
    note: "Public read-only MCP endpoint; serves benchmark data to any calling agent or MCP client.",
  },
  companion_site: "https://mzigo-oracle.pages.dev/",
  agent_mcp: {
    protocol: "nsdeploy-agent-mcp/v1",
    network: "mzigo_oracle",
    front_man: "mzigo_oracle_front",
    available: true,
    endpoint: "https://mzigo-oracle-mcp.pnzamuwe.workers.dev/mcp",
    transport: "streamable-http",
    auth: "none",
  },
  actions: {
    version: 1,
    agentTools: TOOLS.map((t) => t.name),
  },
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id",
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...CORS_HEADERS,
    },
  });
}

function executeTool(name, args = {}) {
  switch (name) {
    case "get_oracle_overview":
      return { ok: true, ...engine.provenance };
    case "list_markets":
      return engine.listMarkets(args);
    case "get_market_benchmark":
      return engine.getMarketBenchmark(args);
    case "check_quote_fairness":
      return engine.checkQuoteFairness(args);
    case "get_county_watchlist":
      return engine.getCountyWatchlist(args);
    default:
      return null;
  }
}

export async function handleMcpRequest(request) {
  const url = new URL(request.url);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if ((request.method === "GET" || request.method === "HEAD") && url.pathname === "/agent-manifest.json") {
    if (request.method === "HEAD") {
      return new Response(null, {
        status: 200,
        headers: { "Content-Type": "application/json", ...CORS_HEADERS },
      });
    }
    return jsonResponse(AGENT_MANIFEST);
  }

  if ((request.method === "GET" || request.method === "HEAD") && (url.pathname === "/health" || url.pathname === "/")) {
    const payload = {
      ok: true,
      service: "mzigo-price-oracle-mcp",
      markets: engine.provenance.marketCount,
      counties: engine.provenance.countyCount,
      latestDate: engine.provenance.dateMax,
      provenanceSha256: engine.provenance.sourceSha256,
      mcpEndpoint: "/mcp",
    };
    if (request.method === "HEAD") {
      return new Response(null, {
        status: 200,
        headers: { "Content-Type": "application/json", ...CORS_HEADERS },
      });
    }
    return jsonResponse(payload);
  }

  if (request.method !== "POST" || (url.pathname !== "/mcp" && url.pathname !== "/")) {
    return jsonResponse({ error: "Not found. POST JSON-RPC 2.0 requests to /mcp." }, 404);
  }

  let rpc;
  try {
    rpc = await request.json();
  } catch {
    return jsonResponse({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }

  const id = rpc?.id ?? null;
  const method = rpc?.method;

  if (method === "initialize") {
    return jsonResponse({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-06-18",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "mzigo-price-oracle-mcp", version: "0.2.0" },
      },
    });
  }

  if (method === "notifications/initialized") {
    return new Response(null, { status: 202, headers: CORS_HEADERS });
  }

  if (method === "tools/list") {
    return jsonResponse({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  }

  if (method === "tools/call") {
    const name = rpc?.params?.name;
    const rawArgs = rpc?.params?.arguments;
    const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? rawArgs : {};
    const out = executeTool(name, args);
    if (!out) {
      return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool '${name}'` } }, 400);
    }
    return jsonResponse({
      jsonrpc: "2.0",
      id,
      result: {
        content: [{ type: "text", text: JSON.stringify(out) }],
        isError: out.ok === false,
      },
    });
  }

  return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unsupported method '${method}'` } }, 400);
}

export default {
  fetch: handleMcpRequest,
};
