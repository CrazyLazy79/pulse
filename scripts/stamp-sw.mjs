// Put the build's own version into the service worker, so nobody edits sw.js by hand.
// Usage: node scripts/stamp-sw.mjs <sw-file> <build-info.json>
// The version comes from build-info.json's fetchedAt: pulse-20261214T172730.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PLACEHOLDER = "__PULSE_VERSION__";
// A copy that was already stamped once can be stamped again with the same pattern.
const VERSION_LINE = /(const VERSION = ')(?:__PULSE_VERSION__|pulse-\d{8}T\d{6})(')/;

// Return a version like "pulse-20261214T172730" from an ISO time.
export function versionFrom(fetchedAt) {
  const stamp = String(fetchedAt || "").replace(/[^0-9T]/g, "").slice(0, 15);
  if (!/^\d{8}T\d{6}$/.test(stamp)) throw new Error(`cannot read a time from "${fetchedAt}"`);
  return `pulse-${stamp}`;
}

// Return the service worker source with the version filled in.
export function stampSw(source, version) {
  if (!VERSION_LINE.test(source)) {
    throw new Error(`no ${PLACEHOLDER} place in the service worker`);
  }
  return source.replace(VERSION_LINE, `$1${version}$2`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const [swPath, infoPath] = process.argv.slice(2);
    if (!swPath || !infoPath) throw new Error("usage: node scripts/stamp-sw.mjs <sw-file> <build-info.json>");
    const info = JSON.parse(readFileSync(infoPath, "utf8"));
    const version = versionFrom(info.fetchedAt);
    writeFileSync(swPath, stampSw(readFileSync(swPath, "utf8"), version));
    console.log(`Service worker version: ${version}`);
  } catch (error) {
    console.error(`Service worker stamp failed: ${error.message}`);
    process.exitCode = 1;
  }
}
