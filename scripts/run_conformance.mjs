import { spawn, execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const AGENTIC_WEB = process.env.AGENTIC_WEB_DIR || path.join(ROOT, "..", "agentic-web");
const SERVE_SCRIPT = path.join(AGENTIC_WEB, "skills", "agentify-website", "scripts", "serve_site.mjs");
const CHECK_SCRIPT = path.join(AGENTIC_WEB, "conformance", "check_site.mjs");

if (!existsSync(CHECK_SCRIPT) || !existsSync(SERVE_SCRIPT)) {
  throw new Error("Set AGENTIC_WEB_DIR to your clone of cognizant-ai-labs/agentic-web.");
}

const TARGETS = [
  { name: "mzigo-oracle", host: "127.0.0.1", port: "18081" },
  { name: "rift-coop", host: "127.0.0.1", port: "18082" },
  { name: "coastal-depot", host: "127.0.0.1", port: "18083" },
  { name: "soko-buyer", host: "localhost", port: "18080" },
];

async function waitForServer(url) {
  for (let i = 0; i < 30; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

let allPassed = true;

for (const target of TARGETS) {
  const siteDir = path.join(ROOT, "sites", target.name);
  const url = `http://${target.host}:${target.port}/`;
  const server = spawn(process.execPath, [SERVE_SCRIPT, siteDir, "--host", target.host, "--port", target.port], {
    stdio: "ignore",
  });

  try {
    await waitForServer(`${url}agent-manifest.json`);
    console.log(`\n==================== CHECKING ${target.name} (${url}) ====================`);
    try {
      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [CHECK_SCRIPT, url, "--local-site", "--scripted-only"],
        { cwd: AGENTIC_WEB, maxBuffer: 10 * 1024 * 1024 },
      );
      console.log(stdout);
      if (stderr) console.error(stderr);
    } catch (err) {
      allPassed = false;
      console.log(err.stdout || "");
      console.error(err.stderr || err.message);
    }
  } finally {
    server.kill();
  }
}

if (!allPassed) {
  process.exit(1);
}
