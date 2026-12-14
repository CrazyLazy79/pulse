import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { snapshotProblem } from "../scripts/check-snapshot.mjs";

const snapshotFile = fileURLToPath(new URL("../data/snapshot.json", import.meta.url));
const script = fileURLToPath(new URL("../scripts/check-snapshot.mjs", import.meta.url));
const stories = (count) => ({ stories: new Array(count).fill({}) });

test("data/snapshot.json is a good snapshot", () => {
  assert.equal(snapshotProblem(JSON.parse(readFileSync(snapshotFile, "utf8"))), null);
});

test("a stale snapshot is rejected", () => {
  assert.equal(snapshotProblem({ ...stories(400), stale: true }), "marked stale");
});

test("a small snapshot is rejected", () => {
  assert.match(snapshotProblem(stories(3)), /only 3 stories/);
});

test("the command exits 0 for data/snapshot.json and 1 for a stale file", () => {
  assert.equal(spawnSync(process.execPath, [script, snapshotFile]).status, 0);

  const dir = mkdtempSync(join(tmpdir(), "pulse-snapshot-"));
  try {
    const stale = join(dir, "stale.json");
    writeFileSync(stale, JSON.stringify({ ...stories(400), stale: true }));
    assert.equal(spawnSync(process.execPath, [script, stale]).status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
