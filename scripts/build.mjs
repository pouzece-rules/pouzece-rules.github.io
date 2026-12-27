// Builds everything the site publishes: data/rules.js from data/rules.json and
// data/headlines.json, the rendered rules in index.html, then the network file, discovery
// files and bridge with the agentify-website build script.
// Usage: AGENTIC_WEB_DIR=/path/to/agentic-web node scripts/build.mjs [--check]
// AGENTIC_WEB_DIR is a checkout of https://github.com/cognizant-ai-labs/agentic-web.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const skill = process.env.AGENTIC_WEB_DIR;
if (!skill) {
  console.error("Set AGENTIC_WEB_DIR to a checkout of https://github.com/cognizant-ai-labs/agentic-web.");
  process.exit(2);
}
const run = (args) => execFileSync(process.execPath, args, { cwd: root, stdio: "inherit" });
run(["scripts/build-data.mjs"]);
run(["scripts/build-page.mjs"]);
const extra = process.argv.includes("--check") ? ["--check"] : [];
run([`${skill}/skills/agentify-website/scripts/build_network.mjs`, "carrier_rules.hocon", "--manifest", "agent-manifest.json", ...extra]);
