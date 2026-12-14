// Fail the Pages build when an outlet stopped answering.
// Usage: node scripts/check-outlets.mjs <grid-file>
// Exit 0 when every outlet answered, exit 1 when one did not.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Return one line per outlet that did not answer, or [] when all of them did.
export function failedOutlets(data) {
  const sources = data && Array.isArray(data.sources) ? data.sources : null;
  if (!sources) return ["the snapshot has no outlet list"];
  if (!sources.length) return ["the snapshot has an empty outlet list"];
  return sources
    .filter((source) => source.ok === false)
    .map((source) => `${source.id}${source.error ? ` (${source.error})` : ""}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let failed;
  let sources = 0;
  try {
    const data = JSON.parse(readFileSync(process.argv[2], "utf8"));
    failed = failedOutlets(data);
    sources = Array.isArray(data.sources) ? data.sources.length : 0;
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
