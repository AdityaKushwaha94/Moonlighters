import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFixParts } from "../../src/fix/index.ts";
import type { Exec } from "../../src/fix/exec.ts";

const TOKEN = "gh-token-value-123";
const HEAD = "abc1234def5678";

function fullEnv(extra: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return {
    JANITOR_TARGET_REMOTE: "https://github.com/night-fork/mealie.git",
    GITHUB_TOKEN: TOKEN,
    SONAR_ORGANIZATION: "night-org",
    SONAR_PROJECT_KEY_TARGET: "night-org_mealie",
    SONAR_TOKEN: "sonar-token-value-456",
    ...extra,
  };
}

function fakeExec(recorded: string[][] = []): Exec {
  return async (command) => {
    recorded.push(command);
    return { code: 0, signal: null, stdout: `${HEAD}\n`, stderr: "", timedOut: false, seconds: 0 };
  };
}

const fakeFetch: typeof fetch = async () =>
  new Response(
    JSON.stringify({ component: { measures: [{ metric: "bugs", value: "0" }, { metric: "ncloc", value: "1200" }] } }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

let root = "";

before(() => {
  root = mkdtempSync(join(process.cwd(), "fix-index-test-"));
});

after(() => {
  rmSync(root, { recursive: true, force: true });
});

test("createFixParts returns every part and names the three checks", () => {
  const parts = createFixParts(fullEnv(), root, { exec: fakeExec(), fetch: fakeFetch, scouts: [] });
  assert.equal(parts.config.target.owner, "night-fork");
  assert.equal(parts.config.target.defaultBranch, "mealie-next");
  assert.equal(typeof parts.remover.remove, "function");
  assert.equal(typeof parts.merger.merge, "function");
  assert.equal(typeof parts.merger.undo, "function");
  assert.equal(typeof parts.baseCommit, "function");
  assert.equal(typeof parts.baseline, "function");
  assert.equal(parts.checks["in-bounds"].name, "in-bounds");
  assert.equal(parts.checks.proven.name, "proven");
  assert.equal(parts.checks.judged.name, "judged");
});

test("an environment without GITHUB_TOKEN throws and names the variable", () => {
  assert.throws(
    () => createFixParts(fullEnv({ GITHUB_TOKEN: undefined }), root, { exec: fakeExec(), fetch: fakeFetch }),
    /GITHUB_TOKEN/,
  );
});

test("an environment whose remote is the upstream throws", () => {
  const env = fullEnv({ JANITOR_TARGET_REMOTE: "https://github.com/mealie-recipes/mealie.git" });
  assert.throws(() => createFixParts(env, root, { exec: fakeExec(), fetch: fakeFetch }), /upstream/);
});

test("a targetRoot outside the current folder throws", () => {
  const outside = mkdtempSync(join(tmpdir(), "fix-index-outside-"));
  try {
    assert.throws(() => createFixParts(fullEnv(), outside, { exec: fakeExec(), fetch: fakeFetch }), /outside/);
  } finally {
    rmSync(outside, { recursive: true, force: true });
  }
});

test("JANITOR_TARGET_PATH makes a folder outside the current folder the base", () => {
  const base = mkdtempSync(join(tmpdir(), "fix-index-base-"));
  const other = mkdtempSync(join(tmpdir(), "fix-index-other-"));
  try {
    const env = fullEnv({ JANITOR_TARGET_PATH: base });
    const parts = createFixParts(env, base, { exec: fakeExec(), fetch: fakeFetch, scouts: [] });
    assert.equal(parts.config.target.owner, "night-fork");
    assert.throws(() => createFixParts(env, other, { exec: fakeExec(), fetch: fakeFetch }), /outside/);
  } finally {
    rmSync(base, { recursive: true, force: true });
    rmSync(other, { recursive: true, force: true });
  }
});

test("baseCommit fetches through exec, returns the head, and no command line holds the token", async () => {
  const recorded: string[][] = [];
  const parts = createFixParts(fullEnv(), root, { exec: fakeExec(recorded), fetch: fakeFetch, scouts: [] });
  assert.equal(await parts.baseCommit(root), HEAD);
  assert.ok(recorded.some((command) => command[0] === "git" && command[1] === "fetch"));
  assert.ok(recorded.every((command) => !command.join(" ").includes(TOKEN)));
});

test("baseline reads the SonarQube measures through the given fetch", async () => {
  const parts = createFixParts(fullEnv(), root, { exec: fakeExec(), fetch: fakeFetch, scouts: [] });
  assert.deepEqual(await parts.baseline(), { bugs: "0", ncloc: "1200" });
});
