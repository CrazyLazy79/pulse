// Build a news snapshot for a static site or a package.
// Usage: node scripts/fetch-snapshot.mjs <output-file> [--keep-previews]
// Starts Pulse on a spare port, reads fresh headlines, and writes:
//   <output-file>        the grid data, without preview text
//   pulse-previews.json  preview text by story id, fetched later by the page
//   build-info.json      where it came from, next to the output file
// When the fetch fails, it writes the saved copy in data/snapshot.json instead.

import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { snapshotProblem } from "./check-snapshot.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FALLBACK = join(ROOT, "data", "snapshot.json");
const PORT = Number(process.env.PULSE_SNAPSHOT_PORT) || 5181;
const START_TIMEOUT_MS = 60_000;
const FETCH_TIMEOUT_MS = 300_000;

// Start Pulse and give back its address once it says it is ready.
function startServer(dataDir) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(ROOT, "server.mjs")], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(PORT), PULSE_DATA_DIR: dataDir },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let log = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("Pulse did not start in 60 seconds"));
    }, START_TIMEOUT_MS);

    const read = (chunk) => {
      log += chunk;
      const address = log.match(/http:\/\/localhost:\d+/);
      if (address) {
        clearTimeout(timer);
        resolve({ child, address: address[0] });
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Pulse stopped before it was ready (exit ${code})`));
    });
  });
}

function stopServer(child) {
  if (child.exitCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    child.once("exit", resolve);
    child.kill();
  });
}

async function liveSnapshot(address) {
  const response = await fetch(`${address}/api/news?refresh=1`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  const problem = snapshotProblem(data);
  if (problem) throw new Error(problem);
  return data;
}

async function main() {
  const output = process.argv[2];
  if (!output) {
    console.error("Usage: node scripts/fetch-snapshot.mjs <output-file>");
    process.exitCode = 1;
    return;
  }

  const dataDir = mkdtempSync(join(tmpdir(), "pulse-snapshot-"));
  let server;
  let data;
  let reason = "";
  try {
    server = await startServer(dataDir);
    data = await liveSnapshot(server.address);
  } catch (error) {
    reason = error.message;
  } finally {
    if (server) await stopServer(server.child);
    rmSync(dataDir, { recursive: true, force: true });
  }

  const source = data ? "live" : "saved copy";
  if (!data) {
    data = JSON.parse(readFileSync(FALLBACK, "utf8"));
    const problem = snapshotProblem(data);
    if (problem) throw new Error(`the saved copy is bad too: ${problem}`);
  }

  // --keep-previews keeps one self-contained file, for the saved fallback copy.
  if (process.argv.includes("--keep-previews")) {
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, JSON.stringify(data));
    const keepLine = `Snapshot: full copy with previews (${data.stories.length} stories, ${Math.round(JSON.stringify(data).length / 1024)} KB).`;
    console.log(keepLine);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `**${keepLine}**\n`);
    return;
  }

  // The first load only needs what a card shows. Preview text comes later.
  const previews = {};
  const stories = data.stories.map((story) => {
    if (!story.preview) return story;
    previews[story.id] = story.preview;
    const { preview, ...rest } = story;
    return rest;
  });
  const text = JSON.stringify({ ...data, stories });
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, text);
  writeFileSync(join(dirname(output), "pulse-previews.json"), JSON.stringify(previews));
  writeFileSync(
    join(dirname(output), "build-info.json"),
    JSON.stringify({
      source,
      fetchedAt: data.fetchedAt || new Date().toISOString(),
      reason
    }, null, 2) + "\n"
  );

  const count = data.stories.length;
  const sizes = `${Math.round(text.length / 1024)} KB grid, ${Object.keys(previews).length} previews`;
  const line = source === "live"
    ? `Snapshot: fresh headlines (${count} stories, ${sizes}).`
    : `Snapshot: saved copy, because the live fetch failed: ${reason} (${count} stories, ${sizes}).`;
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `**${line}**\n`);
  }
}

main().catch((error) => {
  console.error(`Snapshot: failed. ${error.message}`);
  process.exitCode = 1;
});
