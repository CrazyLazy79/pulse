// Say in the run summary where this build got its news, and warn when it used
// the saved copy instead of a live fetch.
// Usage: node scripts/report-source.mjs <build-info.json>

import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Return the lines for a run summary: one for live news, two for the saved copy.
export function sourceLines(info = {}) {
  if (info.source === "live") {
    return [`News source: the live feeds (${info.fetchedAt || "time unknown"}).`];
  }
  const why = info.reason ? ` The fetch said: ${info.reason}` : "";
  return [
    `News source: the saved copy, not the live feeds (${info.fetchedAt || "time unknown"}).${why}`,
    "Readers see a note about this. Run the fetch again, or check the feeds, before the copy gets old."
  ];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let lines;
  try {
    const info = JSON.parse(readFileSync(process.argv[2], "utf8"));
    lines = sourceLines(info);
    if (info.source !== "live") {
      // A warning shows on the run page; the deploy still goes out on purpose.
      console.log(`::warning title=Saved copy used::${lines[0]}`);
    }
    for (const line of lines) console.log(line);
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.map((line) => `- ${line}`).join("\n") + "\n");
    }
  } catch (error) {
    console.error(`Source report failed: ${error.message}`);
    process.exitCode = 1;
  }
}
