# @sokorelay/oaw-guard

Zero-dependency security and cryptographic verification toolkit for Open Agentic Websites (MVP Profile 0.3).

## Modules

- `scrubOutboundText(text, options)`: scrubs Kenyan/international phone numbers (`+254`, `07`, `01`), emails, M-Pesa references, private terms, hidden Unicode characters, and budget ceilings (`40000`, `40,000`, `40000.00`, `40k`) before peer calls, capping outbound prompts at 140 characters without slicing redaction placeholders mid-token.
- `detectPromptInjection(text)`: detects instruction overrides, prompt extraction, `sly_data`/credential exfiltration prompts, spoofed `SYSTEM:`/`<tool_result>`/`[INST]` delimiters, Swahili override/exfiltration phrasing, and hidden BiDi/zero-width/Unicode tag characters in peer replies.
- `guardSlyData(slyData, allowedKeys)`: fail-closed allowlist projector rejecting `"*"` or blank keys.
- `signReceipt` / `verifyReceipt`: browser-native and Node 22+ Web Crypto ECDSA P-256 + SHA-256 hash-chained receipts with 1-byte tamper detection.
- `<oaw-privacy-ledger>`: drop-in Web Component with Trusted-Types-safe DOM rendering, signature verification, 1-byte tamper simulation, and JSON receipt download.

## Run tests

```bash
npm test
npm run eval:adversarial
```
