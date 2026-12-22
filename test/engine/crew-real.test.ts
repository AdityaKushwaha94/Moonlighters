// Tests for the real crew's wiring: every part is present, and it refuses to start half-configured.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createRealCrew } from "../../src/engine/crew-real.ts";
import { CHECK_NAMES } from "../../src/engine/crew.ts";
import type { Exec } from "../../src/fix/exec.ts";
import { importMap, rescan, scouts } from "../../src/scouts/index.ts";

const fullEnv = (extra: Record<string, string | undefined> = {}): Record<string, string | undefined> => ({
  OMEGA_MODEL: "test:model",
  JANITOR_TARGET_REMOTE: "https://github.com/night-fork/mealie.git",
  GITHUB_TOKEN: "fake-github-token",
  SONAR_ORGANIZATION: "night-org",
  SONAR_PROJECT_KEY_TARGET: "night-org_mealie",
  SONAR_TOKEN: "fake-sonar-token",
  ...extra
});

const exec: Exec = async () => ({ code: 0, signal: null, stdout: "abc1234\n", stderr: "", timedOut: false, seconds: 0 });

const fakeFetch: typeof fetch = async () =>
  new Response(JSON.stringify({ component: { measures: [{ metric: "bugs", value: "0" }] } }), {
    status: 200,
    headers: { "content-type": "application/json" }
  });

const fix = { exec, fetch: fakeFetch };
let root = "";

before(() => {
  root = mkdtempSync(join(process.cwd(), "crew-real-test-"));
});

after(() => {
  rmSync(root, { recursive: true, force: true });
});

test("the real crew has all six checks under their own names, and every part", async () => {
  const crew = createRealCrew(fullEnv(), root, { fix });
  assert.equal(crew.name, "real");
  assert.equal(crew.scouts, scouts);
  assert.equal(Object.keys(crew.checks).length, CHECK_NAMES.length);
  for (const name of CHECK_NAMES) assert.equal(crew.checks[name].name, name);
  assert.equal(typeof crew.remover.remove, "function");
  assert.equal(typeof crew.merger.merge, "function");
  assert.equal(typeof crew.merger.undo, "function");
  assert.equal(crew.importMap, importMap);
  assert.equal(crew.rescan, rescan);
  assert.equal(await crew.baseCommit?.(root), "abc1234");
  assert.deepEqual(await crew.baseline?.(), { bugs: "0" });
});

test("scouts passed as an override replace the real ones", () => {
  const own = [{ chore: "unused-code" as const, find: async () => [] }];
  assert.equal(createRealCrew(fullEnv(), root, { fix: { ...fix, scouts: own } }).scouts, own);
});

test("a missing or empty OMEGA_MODEL throws and names the variable", () => {
  for (const value of [undefined, "", "  "]) {
    assert.throws(() => createRealCrew(fullEnv({ OMEGA_MODEL: value }), root, { fix }), /OMEGA_MODEL/);
  }
});

test("a missing GITHUB_TOKEN throws and names the variable", () => {
  assert.throws(() => createRealCrew(fullEnv({ GITHUB_TOKEN: undefined }), root, { fix }), /GITHUB_TOKEN/);
});
