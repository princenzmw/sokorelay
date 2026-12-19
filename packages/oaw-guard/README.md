# @sokorelay/oaw-guard

Egress filter, prompt-injection scanner, and ECDSA P-256 receipt helpers for Open Agentic Websites (no npm dependencies).

## Modules

- `scrubOutboundText(text, options)`: scrubs Kenyan/international phone numbers (`+254`, `07`, `01`), emails, M-Pesa references, private terms, hidden Unicode characters, and budget ceilings (`40000`, `40,000`, `40000.00`, `40k`) before peer calls, capping outbound prompts at 140 characters without slicing redaction placeholders mid-token.
- `detectPromptInjection(text)`: detects instruction overrides, prompt extraction, `sly_data`/credential exfiltration prompts, spoofed `SYSTEM:`/`<tool_result>`/`[INST]` delimiters, Swahili override/exfiltration phrasing, and hidden BiDi/zero-width/Unicode tag characters in peer replies.
- `guardSlyData(slyData, allowedKeys)`: allowlist projector that throws on `"*"` or blank keys.
- `signReceipt` / `verifyReceipt`: browser-native and Node 22+ Web Crypto ECDSA P-256 and SHA-256 hash-chained receipts with 1-byte tamper detection.
- `<oaw-privacy-ledger>`: Web Component built with `createElement` and `textContent` (no `innerHTML`), supporting signature checks, 1-byte tamper simulation, and JSON receipt download.

## Run tests

```bash
npm test
npm run eval:adversarial
```
