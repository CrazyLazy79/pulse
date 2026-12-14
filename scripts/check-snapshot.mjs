// Check a news snapshot before the Pages workflow publishes it.
// Usage: node scripts/check-snapshot.mjs <file>
// Exit 0 when the file is good, exit 1 when it is not.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const MIN_STORIES = 400;

// Return a short reason when the snapshot is not good, or null when it is good.
export function snapshotProblem(data) {
  if (!data || typeof data !== "object") return "not an object";
  if (data.stale) return "marked stale";
  if (!Array.isArray(data.stories)) return "stories is not an array";
  if (data.stories.length < MIN_STORIES) return `only ${data.stories.length} stories, need ${MIN_STORIES}`;
  return null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let problem;
  try {
    problem = snapshotProblem(JSON.parse(readFileSync(process.argv[2], "utf8")));
  } catch (error) {
    problem = error.message;
  }
  if (problem) {
    console.error(`Snapshot check failed: ${problem}`);
    process.exitCode = 1;
  }
}
