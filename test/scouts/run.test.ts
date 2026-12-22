import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { after, test } from "node:test";
import { safeTarget } from "../../src/scouts/run.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "janitor-target-")));
const allowed = join(root, "target");
const inside = join(allowed, "inside");
// Shares the allowed folder's name as a prefix, so a check without the separator would pass it.
const sibling = join(root, "target-sibling");
for (const folder of [inside, sibling]) mkdirSync(folder, { recursive: true });
after(() => rmSync(root, { recursive: true, force: true }));

const outside = /is outside JANITOR_TARGET_PATH/;

test("the allowed folder itself passes", () => {
  assert.equal(safeTarget(allowed, allowed), allowed);
});

test("a folder inside the allowed folder passes", () => {
  assert.equal(safeTarget(inside, allowed), inside);
});

test("a sibling folder is rejected", () => {
  assert.throws(() => safeTarget(sibling, allowed), outside);
});

test("a .. path that climbs out is rejected", () => {
  // Joined by hand: path.join would collapse the `..` before safeTarget sees it.
  assert.throws(() => safeTarget([inside, "..", ".."].join(sep), allowed), outside);
});

test("a symlink that leads out is rejected", () => {
  const link = join(allowed, "link");
  symlinkSync(sibling, link);
  assert.throws(() => safeTarget(link, allowed), outside);
});

test("a missing allowed folder is rejected by name", () => {
  assert.throws(() => safeTarget(allowed, ""), /JANITOR_TARGET_PATH/);
  const saved = process.env.JANITOR_TARGET_PATH;
  delete process.env.JANITOR_TARGET_PATH;
  try {
    assert.throws(() => safeTarget(allowed), /JANITOR_TARGET_PATH/);
  } finally {
    if (saved !== undefined) process.env.JANITOR_TARGET_PATH = saved;
  }
});

test("no argument returns the allowed folder", () => {
  assert.equal(safeTarget(undefined, allowed), allowed);
});

test("the command exits 2 with the message and usage for a target outside", () => {
  const script = join(import.meta.dirname, "../../src/scouts/run.ts");
  const env = { ...process.env, JANITOR_TARGET_PATH: allowed };
  const run = spawnSync(process.execPath, [script, sibling], { env, encoding: "utf8" });
  assert.equal(run.status, 2);
  assert.match(run.stderr, outside);
  assert.match(run.stderr, /usage: JANITOR_TARGET_PATH=<target> node src\/scouts\/run\.ts \[<target>\]/);
  assert.equal(run.stdout, "");
});
