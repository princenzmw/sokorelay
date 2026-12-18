import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const AGENTIC_WEB = process.env.AGENTIC_WEB_DIR || path.join(ROOT, "..", "agentic-web");
const SERVE_SCRIPT = path.join(AGENTIC_WEB, "skills", "agentify-website", "scripts", "serve_site.mjs");

if (!existsSync(SERVE_SCRIPT)) {
  throw new Error("Set AGENTIC_WEB_DIR to your clone of cognizant-ai-labs/agentic-web.");
}

const portArg = process.argv.indexOf("--base-port");
const basePort = portArg !== -1 ? Number(process.argv[portArg + 1]) || 19080 : 19080;

const SERVERS = [
  { name: "soko-buyer", host: "localhost", port: String(basePort) },
  { name: "mzigo-oracle", host: "127.0.0.1", port: String(basePort + 1) },
  { name: "rift-coop", host: "127.0.0.1", port: String(basePort + 2) },
  { name: "coastal-depot", host: "127.0.0.1", port: String(basePort + 3) },
];

const procs = [];
for (const srv of SERVERS) {
  const child = spawn(
    process.execPath,
    [SERVE_SCRIPT, path.join(ROOT, "sites", srv.name), "--host", srv.host, "--port", srv.port],
    { stdio: "inherit" },
  );
  console.log(`Serving ${srv.name} at http://${srv.host}:${srv.port}/`);
  procs.push(child);
}

const shutdown = () => {
  for (const p of procs) p.kill();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
