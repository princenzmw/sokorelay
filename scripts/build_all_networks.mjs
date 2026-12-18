import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const AGENTIC_WEB = process.env.AGENTIC_WEB_DIR || path.join(ROOT, "..", "agentic-web");
const BUILD_SCRIPT = path.join(AGENTIC_WEB, "skills", "agentify-website", "scripts", "build_network.mjs");

if (!existsSync(BUILD_SCRIPT)) {
  throw new Error("Set AGENTIC_WEB_DIR to your clone of cognizant-ai-labs/agentic-web.");
}

execFileSync(process.execPath, [path.join(ROOT, "scripts", "sync_shared.mjs")], { stdio: "inherit" });

const SITES = [
  { dir: "mzigo-oracle", hocon: "mzigo_oracle.hocon" },
  { dir: "rift-coop", hocon: "rift_coop.hocon" },
  { dir: "coastal-depot", hocon: "coastal_depot.hocon" },
  { dir: "soko-buyer", hocon: "soko_buyer.hocon" },
];

for (const site of SITES) {
  const siteDir = path.join(ROOT, "sites", site.dir);
  console.log(`\n=== Building ${site.dir} ===`);
  execFileSync(
    process.execPath,
    [
      BUILD_SCRIPT,
      path.join(siteDir, site.hocon),
      "--manifest",
      path.join(siteDir, "agent-manifest.json"),
      "--runtime",
      path.join(siteDir, "runtime"),
    ],
    { stdio: "inherit" },
  );
}
