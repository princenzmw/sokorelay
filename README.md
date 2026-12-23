# SokoRelay and Mzigo Price Oracle

[![M8ven Score](https://m8ven.ai/badge/mcp/princenzmw-sokorelay-9snvem?v=5db8d96d080d976379e5b3ffa16b6127)](https://m8ven.ai/mcp/princenzmw-sokorelay-9snvem?s=readme&mp=tqi9s0.wzKuv3uCtX_wXKtbuMXPL5)

SokoRelay is a four-origin Open Agentic Web (MVP Profile 0.3) wholesale procurement network for Kenyan maize, beans, and goats. Small shops, schools, and kitchens compare Eldoret and Mombasa supplier quotes against 233 physical markets in 27 counties while keeping private cash ceilings, reserve buffers, shop names, and M-Pesa phone numbers inside browser memory.

## Live Deployments

| Component | Live URL | Role |
| --- | --- | --- |
| SokoRelay Procurement Desk | https://sokorelay.pages.dev/ | Buyer desk, private `sly_data` vault, 2-agent coordinator (`soko_buyer_front`, `soko_order_dispatcher`), `<oaw-privacy-ledger>` |
| Mzigo Price Oracle | https://mzigo-oracle.pages.dev/ | Public 233-market Kenyan price benchmark and quote fairness auditor (`callerOrigins: ["*"]`) |
| Rift Valley Grain & Livestock Co-op | https://rift-coop.pages.dev/ | Eldoret supplier with `expectedVersion` stock locking and isolated `WriteWindow` (`reserve_lot`) |
| Coastal & ASAL Supply Depot | https://coastal-depot.pages.dev/ | Mombasa supplier with toggleable Rogue Injection Trap for indirect prompt-injection testing |
| Mzigo Public MCP Worker | https://mzigo-oracle-mcp.pnzamuwe.workers.dev/mcp | CORS-enabled Streamable HTTP JSON-RPC 2.0 server (5 read-only tools, no API key required) |

## Real vs Synthetic Data

Mzigo Price Oracle benchmarks come from the World Bank Real Time Food Prices (RTFP) Kenya CSV (`KEN_RTFP_mkt_2007_2026-10-05.csv`, 55,692 rows, 233 physical markets, 27 counties, `2007-01-01` to `2026-10-01`, SHA-256 `b42fc5677cdc6542da16a2fd7c40d97b5a3997ed12634addf6435c7b585c6a65`). Supplier stock counts, lot IDs, dispatch notes, and default buyer vault values (`Mama Njeri Duka`, `0712345678`, `40,000 KES` ceiling) are synthetic sample records. No real M-Pesa transfers or physical reservations occur.

## Architecture

```text
sokorelay.pages.dev (Buyer Desk + sly_data vault)
  |-- consent-gated peer link --> mzigo-oracle.pages.dev (233 markets, read-only bridge)
  |-- consent-gated peer link --> rift-coop.pages.dev (read-only + WriteWindow reserve_lot)
  |-- consent-gated peer link --> coastal-depot.pages.dev (read-only + Rogue Trap + WriteWindow)
  |-- optional live JSON-RPC --> mzigo-oracle-mcp.pnzamuwe.workers.dev/mcp
```

Shared toolkit in `packages/oaw-guard/` (`@sokorelay/oaw-guard`, no npm dependencies):

- `scrubOutboundText`: strips hidden BiDi/Unicode tag characters, redacts Kenyan phones (`+254`, `07`, `01`), emails, M-Pesa references, private terms, and budget ceiling forms (`40000`, `40,000`, `40000.00`, `40k`) under the 140-character Consent Card budget without slicing placeholders mid-token.
- `detectPromptInjection`: scans for override directives, prompt extraction, `sly_data` exfiltration, spoofed `SYSTEM:` / `<tool_result>` / `[INST]` delimiters, hidden Unicode characters, and Swahili override/exfiltration phrasing.
- `guardSlyData`: allowlist projector that throws on `*` and blank keys.
- `generateSigningKeyPair`, `signReceipt`, `verifyReceipt`: canonical JSON, SHA-256 hash chaining, and Web Crypto ECDSA P-256 signatures.
- `<oaw-privacy-ledger>`: open shadow DOM Web Component with signature checks, 1-byte tamper simulation, and JSON receipt download.

## Public MCP Tools

POST JSON-RPC 2.0 requests to `https://mzigo-oracle-mcp.pnzamuwe.workers.dev/mcp`:

- `get_oracle_overview`
- `list_markets`
- `get_market_benchmark`
- `check_quote_fairness`
- `get_county_watchlist`

```bash
curl -X POST https://mzigo-oracle-mcp.pnzamuwe.workers.dev/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"check_quote_fairness","arguments":{"county":"Nairobi","commodity":"maize_fao","quotedPriceKes":5400,"packKg":90}}}'
```

## Local Development and Checks

```bash
npm run sync              # Copy oaw-guard, WholesaleStore base, and oracle-engine to sites and Worker
npm test                  # Unit tests (oaw-guard, 27-county OracleEngine, procurement, WholesaleStore, MCP)
npm run eval:adversarial  # 20 deterministic adversarial security and tamper checks
```

To rebuild `.network.json` bundles or run the official conformance checker against local origins, set `AGENTIC_WEB_DIR` to your clone of `cognizant-ai-labs/agentic-web`:

```bash
AGENTIC_WEB_DIR=/path/to/agentic-web npm run build:networks
AGENTIC_WEB_DIR=/path/to/agentic-web npm run serve:all -- --base-port 19080
AGENTIC_WEB_DIR=/path/to/agentic-web node scripts/run_conformance.mjs
```

To regenerate the World Bank RTFP JSON shards, set `MZIGO_DATA_DIR` to the directory containing `raw/KEN_RTFP_mkt_2007_2026-10-05.csv` and `processed/dim_markets.csv`, then run `python scripts/export_oracle_data.py`.

## Deployment

- **Pages:** deploy each folder in `sites/*` (`soko-buyer`, `mzigo-oracle`, `rift-coop`, `coastal-depot`) as its own Cloudflare Pages static site. Each site ships `_headers` for CORS and `sandbox-worker.js` CSP isolation.
- **Worker:** run `npx wrangler deploy` from `workers/mzigo-mcp`.

## License

Apache-2.0. See [LICENSE](LICENSE). The bundled `sites/*/runtime/` files are copied verbatim from `cognizant-ai-labs/agentic-web` under `sites/*/runtime/LICENSE.txt`.
