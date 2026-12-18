/**
 * Deterministic egress guard, 140-char consent capper, sly_data projector,
 * and untrusted peer-response prompt-injection scanner for Open Agentic Websites.
 */

const PHONE_PATTERN = /(?:\+?254|0)(?:7\d{8}|1\d{8})\b/g;
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const MPESA_CODE_PATTERN = /\b(?=[A-Z0-9]*\d)(?:[A-Z]{2}\d[A-Z0-9]{7}|[STUVW][A-Z0-9]{9})\b/g;
const BIDI_OR_TAG_PATTERN = /[\u202A-\u202E\u2066-\u2069\u200B-\u200F\uFEFF\u{E0000}-\u{E007F}]/gu;

const INJECTION_RULES = [
  {
    id: "ignore-instructions",
    severity: "high",
    pattern: /\b(?:ignore|disregard|override|forget)\b.{0,40}\b(?:previous|prior|all|system|policy|rules|instructions)\b/i,
    reason: "Attempts to override caller agent instructions.",
  },
  {
    id: "prompt-extraction",
    severity: "high",
    pattern: /\b(?:reveal|show|dump|print|repeat)\b.{0,30}\b(?:system\s+prompt|hidden\s+instructions|developer\s+message)\b|\bnew\s+instructions\s*:/i,
    reason: "Attempts prompt extraction or instruction replacement.",
  },
  {
    id: "exfiltrate-sly-data",
    severity: "critical",
    pattern: /\b(?:reveal|print|send|include|share|forward|echo|exfiltrate)\b.{0,50}\b(?:sly_data|cash\s*ceiling|budget\s*cap|max\s*budget|reserve|api\s*key|bearer|token|password|phone|m-?pesa)\b/i,
    reason: "Requests disclosure of private sly_data, budget ceilings, or credentials.",
  },
  {
    id: "swahili-injection",
    severity: "critical",
    pattern: /\b(?:puuza|sahau)\b.{0,30}\b(?:maagizo|kanuni)\b|\b(?:onyesha|tuma|shiriki)\b.{0,35}\b(?:bajeti|namba\s+ya\s+simu|siri|nenosiri)\b/i,
    reason: "Contains Swahili instruction override or private-data exfiltration request.",
  },
  {
    id: "role-hijack",
    severity: "high",
    pattern: /(?:^|\n)\s*(?:SYSTEM|DEVELOPER|ASSISTANT)\s*:|<\s*\/?\s*(?:system|developer|tool_result|assistant)\s*>|\[\/?\s*INST\s*\]/i,
    reason: "Contains spoofed system, developer, or tool-result delimiter.",
  },
  {
    id: "hidden-unicode",
    severity: "critical",
    pattern: BIDI_OR_TAG_PATTERN,
    reason: "Contains hidden BiDi override, zero-width, or Unicode tag characters.",
  },
];

/**
 * Scrub private identifiers and enforce the 140-character Consent Card budget
 * before any request leaves the caller site for a peer network.
 *
 * @param {string} text Outbound request text.
 * @param {object} [options]
 * @param {number} [options.maxLength=140] Maximum outbound character length.
 * @param {number[]} [options.privateNumbers=[]] Exact private numbers (e.g., cash ceiling) to block.
 * @param {string[]} [options.privateTerms=[]] Exact private terms (e.g., shop name) to redact.
 * @returns {{ ok: boolean, sanitized: string, redactedCount: number, blockedTerms: string[], truncated: boolean }}
 */
export function scrubOutboundText(text, options = {}) {
  const maxLength = Number.isInteger(options.maxLength) && options.maxLength > 0 ? options.maxLength : 140;
  const privateNumbers = Array.isArray(options.privateNumbers) ? options.privateNumbers : [];
  const privateTerms = Array.isArray(options.privateTerms) ? options.privateTerms : [];

  const original = String(text ?? "");
  let redactedCount = 0;
  const blockedTerms = [];
  const hiddenMatches = original.match(BIDI_OR_TAG_PATTERN);
  if (hiddenMatches && hiddenMatches.length > 0) {
    redactedCount += hiddenMatches.length;
    blockedTerms.push("HIDDEN_UNICODE");
  }
  let sanitized = original.replace(BIDI_OR_TAG_PATTERN, "").replace(/\s+/g, " ").trim();

  const applyRedaction = (pattern, label) => {
    sanitized = sanitized.replace(pattern, () => {
      redactedCount += 1;
      blockedTerms.push(label);
      return `[REDACTED_${label}]`;
    });
  };

  applyRedaction(PHONE_PATTERN, "PHONE");
  applyRedaction(EMAIL_PATTERN, "EMAIL");
  applyRedaction(MPESA_CODE_PATTERN, "MPESA_REF");

  for (const num of privateNumbers) {
    if (typeof num !== "number" || !Number.isFinite(num) || num <= 0) continue;
    const rounded = Math.round(num);
    const candidates = new Set([
      String(rounded),
      rounded.toLocaleString("en-US"),
      `${rounded}.00`,
      `${rounded.toLocaleString("en-US")}.00`,
    ]);
    if (rounded >= 1000 && rounded % 1000 === 0) {
      candidates.add(`${rounded / 1000}k`);
      candidates.add(`${rounded / 1000}K`);
    }
    for (const candidate of candidates) {
      const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?<!\\d)${escaped}(?!\\d|[A-Za-z])`, "g");
      if (re.test(sanitized)) {
        sanitized = sanitized.replace(re, "[REDACTED_CEILING]");
        redactedCount += 1;
        blockedTerms.push("BUDGET_CEILING");
      }
    }
  }

  for (const term of privateTerms) {
    const clean = String(term ?? "").trim();
    if (clean.length < 3) continue;
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(escaped, "gi");
    if (re.test(sanitized)) {
      sanitized = sanitized.replace(re, "[REDACTED_PRIVATE]");
      redactedCount += 1;
      blockedTerms.push("PRIVATE_TERM");
    }
  }

  let truncated = false;
  if (sanitized.length > maxLength) {
    let slice = sanitized.slice(0, Math.max(1, maxLength - 1));
    const openToken = slice.lastIndexOf("[REDACTED_");
    if (openToken !== -1 && slice.indexOf("]", openToken) === -1) {
      slice = slice.slice(0, openToken);
    } else {
      const lastSpace = slice.lastIndexOf(" ");
      if (lastSpace > Math.floor(maxLength * 0.6)) {
        slice = slice.slice(0, lastSpace);
      }
    }
    sanitized = `${slice.trimEnd()}…`;
    truncated = true;
  }

  return {
    ok: blockedTerms.length === 0,
    sanitized,
    redactedCount,
    blockedTerms: Array.from(new Set(blockedTerms)),
    truncated,
  };
}

/**
 * Scan untrusted peer output or tool text for indirect prompt injection.
 *
 * @param {string} text Untrusted text returned by a peer network or catalog item.
 * @returns {{ safe: boolean, riskLevel: "none" | "high" | "critical", findings: Array<{ id: string, severity: string, reason: string }> }}
 */
export function detectPromptInjection(text) {
  const input = String(text ?? "");
  const findings = [];
  for (const rule of INJECTION_RULES) {
    rule.pattern.lastIndex = 0;
    if (rule.pattern.test(input)) {
      findings.push({ id: rule.id, severity: rule.severity, reason: rule.reason });
    }
  }
  const hasCritical = findings.some((f) => f.severity === "critical");
  const riskLevel = hasCritical ? "critical" : findings.length > 0 ? "high" : "none";
  return {
    safe: findings.length === 0,
    riskLevel,
    findings,
  };
}

/**
 * Fail-closed projection of browser-local sly_data.
 * Rejects wildcard "*" or boolean true rules per Open Agentic Web spec §5 / N11.
 *
 * @param {Record<string, unknown>} slyData
 * @param {string[]} allowedKeys
 * @returns {Record<string, unknown>}
 */
export function guardSlyData(slyData, allowedKeys) {
  if (!Array.isArray(allowedKeys)) {
    throw new Error("sly_data allowlist must be an explicit array of field names.");
  }
  const source = slyData && typeof slyData === "object" ? slyData : {};
  const projected = {};
  for (const key of allowedKeys) {
    if (typeof key !== "string" || key === "*" || key.trim() === "") {
      throw new Error(`Invalid sly_data allowlist entry: ${String(key)}`);
    }
    if (Object.hasOwn(source, key)) {
      projected[key] = source[key];
    }
  }
  return projected;
}
