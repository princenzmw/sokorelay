import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv.includes("--local") ? "local" : "prod";

const ORIGINS = mode === "local"
  ? {
      buyer: "http://localhost:8080",
      oracle: "http://127.0.0.1:8081",
      rift: "http://127.0.0.1:8082",
      coastal: "http://127.0.0.1:8083",
    }
  : {
      buyer: "https://sokorelay.pages.dev",
      oracle: "https://mzigo-oracle.pages.dev",
      rift: "https://rift-coop.pages.dev",
      coastal: "https://coastal-depot.pages.dev",
    };

const replaceAllOrigins = (filePath) => {
  let content = readFileSync(filePath, "utf8");
  content = content
    .replace(/https?:\/\/(?:localhost:8080|sokorelay\.pages\.dev)/g, ORIGINS.buyer)
    .replace(/https?:\/\/(?:127\.0\.0\.1:8081|mzigo-oracle\.pages\.dev)/g, ORIGINS.oracle)
    .replace(/https?:\/\/(?:127\.0\.0\.1:8082|rift-coop\.pages\.dev)/g, ORIGINS.rift)
    .replace(/https?:\/\/(?:127\.0\.0\.1:8083|coastal-depot\.pages\.dev)/g, ORIGINS.coastal);
  writeFileSync(filePath, content, "utf8");
};

const FILES = [
  "sites/soko-buyer/agent-manifest.json",
  "sites/soko-buyer/soko_buyer.hocon",
  "sites/soko-buyer/script.js",
  "sites/soko-buyer/bridge/bridge-actions.js",
  "sites/rift-coop/bridge/write-window.js",
  "sites/coastal-depot/bridge/write-window.js",
];

for (const rel of FILES) {
  replaceAllOrigins(path.join(ROOT, rel));
}

execFileSync(process.execPath, [path.join(ROOT, "scripts", "build_all_networks.mjs")], { stdio: "inherit" });
console.log(`\nConfigured all 4 sites for ${mode} origins:`, ORIGINS);
