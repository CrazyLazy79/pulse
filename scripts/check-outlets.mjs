// Fail the Pages build when an outlet stopped answering.
// Usage: node scripts/check-outlets.mjs <grid-file> [<grid-file> ...]
// Exit 0 when every outlet answered, exit 1 when an outlet missed every fetch.
// With two files, an outlet must fail in both to stop the build: a slow fetch can
// miss a different outlet each time, and that is not a dead feed.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Return one line per outlet that did not answer in every given snapshot.
export function failedOutlets(snapshots) {
  const files = Array.isArray(snapshots) ? snapshots : [snapshots];
  if (!files.length) return ["no snapshot was given"];

  const misses = new Map();
  for (const data of files) {
    const sources = data && Array.isArray(data.sources) ? data.sources : [];
    if (!sources.length) return ["a snapshot has no outlet list"];
    for (const source of sources) {
      if (source.ok !== false) continue;
      const seen = misses.get(source.id) || { count: 0, error: "" };
      misses.set(source.id, {
        count: seen.count + 1,
        error: seen.error || source.error || ""
      });
    }
  }

  return [...misses]
    .filter(([, miss]) => miss.count === files.length)
    .map(([id, miss]) => `${id}${miss.error ? ` (${miss.error})` : ""}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let failed;
  let sources = 0;
  try {
    const snapshots = process.argv.slice(2).map((path) => JSON.parse(readFileSync(path, "utf8")));
    failed = failedOutlets(snapshots);
    sources = snapshots.length && Array.isArray(snapshots[0].sources) ? snapshots[0].sources.length : 0;
  } catch (error) {
    failed = [error.message];
  }
  if (failed.length) {
    console.error(`Feed check failed: ${failed.length} outlet(s) did not answer:`);
    for (const line of failed) console.error(`  - ${line}`);
    console.error("Fix or drop the feed in public/sources.js. Nothing was deployed.");
    process.exitCode = 1;
  } else {
    console.log(`Feed check passed: all ${sources} outlets answered.`);
  }
}
