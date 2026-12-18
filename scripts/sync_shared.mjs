import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITES = ["soko-buyer", "mzigo-oracle", "rift-coop", "coastal-depot"];

function resolveRuntimeSource() {
  if (process.env.AGENTIC_WEB_DIR) {
    return path.join(process.env.AGENTIC_WEB_DIR, "skills", "agentify-website", "runtime");
  }
  const localSibling = path.join(ROOT, "..", "agentic-web", "skills", "agentify-website", "runtime");
  if (existsSync(localSibling)) return localSibling;
  return null;
}

const runtimeSource = resolveRuntimeSource();

for (const site of SITES) {
  const siteDir = path.join(ROOT, "sites", site);

  const libTarget = path.join(siteDir, "lib", "oaw-guard");
  rmSync(libTarget, { recursive: true, force: true });
  mkdirSync(libTarget, { recursive: true });
  cpSync(path.join(ROOT, "packages", "oaw-guard", "src"), libTarget, { recursive: true });

  if (runtimeSource) {
    const runtimeTarget = path.join(siteDir, "runtime");
    rmSync(runtimeTarget, { recursive: true, force: true });
    mkdirSync(runtimeTarget, { recursive: true });
    cpSync(runtimeSource, runtimeTarget, { recursive: true });
  }
}

// Keep coastal-depot's WholesaleStore base synchronized with rift-coop's store module.
cpSync(
  path.join(ROOT, "sites", "rift-coop", "coop-store.js"),
  path.join(ROOT, "sites", "coastal-depot", "coop-store-base.js"),
);

// Keep Cloudflare Worker /mcp copy synchronized with mzigo-oracle engine.
cpSync(
  path.join(ROOT, "sites", "mzigo-oracle", "oracle-engine.js"),
  path.join(ROOT, "workers", "mzigo-mcp", "src", "oracle-engine.js"),
);

console.log(
  runtimeSource
    ? "Synchronized oaw-guard, reference runtime, WholesaleStore base, and Worker oracle-engine."
    : "Synchronized oaw-guard, WholesaleStore base, and Worker oracle-engine (kept committed runtime/; set AGENTIC_WEB_DIR to refresh runtime).",
);
