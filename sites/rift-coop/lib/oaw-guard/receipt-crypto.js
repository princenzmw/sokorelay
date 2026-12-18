/**
 * Canonical JSON, SHA-256 hash chaining, and Web Crypto ECDSA P-256 signing/verification.
 * Works identically in modern browsers and Node.js 22+ without external dependencies.
 */

const TEXT_ENCODER = new TextEncoder();

function getSubtle() {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto subtle API is unavailable in this environment.");
  }
  return subtle;
}

/**
 * Deterministic canonical JSON serialization with recursively sorted object keys.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  const entries = keys
    .filter((k) => value[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`);
  return `{${entries.join(",")}}`;
}

/**
 * Compute lowercase hexadecimal SHA-256 digest of a string or canonical object.
 *
 * @param {unknown} input
 * @returns {Promise<string>}
 */
export async function sha256Hex(input) {
  const text = typeof input === "string" ? input : canonicalJson(input);
  const digest = await getSubtle().digest("SHA-256", TEXT_ENCODER.encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(base64, "base64"));
  }
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Generate an ephemeral ECDSA P-256 keypair for browser-local receipt signing.
 *
 * @returns {Promise<{ privateKey: CryptoKey, publicKey: CryptoKey, publicJwk: JsonWebKey }>}
 */
export async function generateSigningKeyPair() {
  const subtle = getSubtle();
  const pair = await subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  );
  const publicJwk = await subtle.exportKey("jwk", pair.publicKey);
  return { privateKey: pair.privateKey, publicKey: pair.publicKey, publicJwk };
}

/**
 * Create a hash-chained, ECDSA P-256 signed receipt over a canonical JSON payload.
 *
 * @param {unknown} payload
 * @param {CryptoKey} privateKey
 * @param {JsonWebKey} publicJwk
 * @param {string} [previousHash]
 * @param {string} [issuedAt]
 */
export async function signReceipt(
  payload,
  privateKey,
  publicJwk,
  previousHash = "0".repeat(64),
  issuedAt = new Date().toISOString(),
) {
  const subtle = getSubtle();
  const payloadSha256 = await sha256Hex(payload);
  const chainMaterial = canonicalJson({ issuedAt, payloadSha256, previousHash });
  const chainHash = await sha256Hex(chainMaterial);

  const signatureBuffer = await subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    TEXT_ENCODER.encode(chainHash),
  );

  return {
    version: 1,
    algorithm: "ECDSA-P256-SHA256",
    issuedAt,
    previousHash,
    payloadSha256,
    chainHash,
    signatureBase64: bytesToBase64(new Uint8Array(signatureBuffer)),
    publicJwk,
    payload,
  };
}

/**
 * Recompute canonical payload SHA-256, chain hash, and verify ECDSA P-256 signature.
 *
 * @param {object} receipt
 * @returns {Promise<{ valid: boolean, reason: string, computedPayloadSha256?: string, computedChainHash?: string }>}
 */
export async function verifyReceipt(receipt) {
  if (!receipt || typeof receipt !== "object") {
    return { valid: false, reason: "Missing receipt object." };
  }
  try {
    const computedPayloadSha256 = await sha256Hex(receipt.payload);
    if (computedPayloadSha256 !== receipt.payloadSha256) {
      return {
        valid: false,
        reason: "Payload SHA-256 mismatch (payload tampered).",
        computedPayloadSha256,
      };
    }

    const chainMaterial = canonicalJson({
      issuedAt: receipt.issuedAt,
      payloadSha256: computedPayloadSha256,
      previousHash: receipt.previousHash,
    });
    const computedChainHash = await sha256Hex(chainMaterial);
    if (computedChainHash !== receipt.chainHash) {
      return {
        valid: false,
        reason: "Chain hash mismatch (metadata or chain link tampered).",
        computedPayloadSha256,
        computedChainHash,
      };
    }

    const subtle = getSubtle();
    const publicKey = await subtle.importKey(
      "jwk",
      receipt.publicJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const sigOk = await subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      base64ToBytes(receipt.signatureBase64),
      TEXT_ENCODER.encode(computedChainHash),
    );
    if (!sigOk) {
      return {
        valid: false,
        reason: "ECDSA P-256 signature verification failed.",
        computedPayloadSha256,
        computedChainHash,
      };
    }

    return {
      valid: true,
      reason: "Verified canonical payload digest, hash chain, and ECDSA P-256 signature.",
      computedPayloadSha256,
      computedChainHash,
    };
  } catch (err) {
    return {
      valid: false,
      reason: `Verification error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
