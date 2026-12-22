import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Item, Scout } from "../../src/contracts.ts";
import { commentedCodeScout } from "../../src/scouts/commented-code.ts";
import { config } from "../../src/scouts/config.ts";
import { rescan } from "../../src/scouts/index.ts";
import { nameSearch } from "../../src/scouts/name-search.ts";
import { buildBoard } from "../../src/scouts/run.ts";
import { unusedCodeScout } from "../../src/scouts/unused-code.ts";

const repo = mkdtempSync(join(tmpdir(), "scouts-"));
after(() => rmSync(repo, { recursive: true, force: true }));

const git = (...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: repo });

git("init", "-q");
writeFileSync(join(repo, "a.py"), "def helper():\n    pass\nhelper_two = 1\nx = helper()  # a: b\n");
git("add", ".");
git("commit", "-qm", "init");

// Stand-ins for ruff and vulture: node scripts with the real exit codes.
const fake = (stdout: string, code: number) => [
  process.execPath, "-e", `process.stdout.write(${JSON.stringify(stdout)}); process.exitCode = ${code}`
];
const ruffHit = (filename: string) => ({ filename, message: "m", location: { row: 1 }, end_location: { row: 1 } });
config.commentedCode.command = fake(JSON.stringify([ruffHit("a.py"), ruffHit("b.py")]), 1);
config.unusedCode.command = fake("mealie/c.py:3: unused function 'f' (60% confidence)\n", 3);
config.unusedCode.rangesCommand = fake(JSON.stringify({ "mealie/c.py": [{ name: "f", first: 3, def: 4, end: 6 }] }), 0);
config.lint.command = fake(JSON.stringify([{ ...ruffHit("a.py"), code: "RET504" }, { ...ruffHit("b.py"), code: "RET504" }]), 1);

test("nameSearch returns whole-word hits with relative paths", async () => {
  assert.deepEqual(await nameSearch("helper", repo), [
    { file: "a.py", line: 1, text: "def helper():" },
    { file: "a.py", line: 4, text: "x = helper()  # a: b" }
  ]);
  assert.deepEqual(await nameSearch("absent", repo), []);
  assert.deepEqual(await nameSearch("-x", repo), []);
});

test("rescan keeps one file's commented code and all unused code", async () => {
  const items = await rescan("a.py", repo);

  assert.deepEqual(items.map((item) => [item.id, item.startLine, item.endLine]), [
    ["commented-code:a.py:1", 1, 1], ["unused-code:mealie/c.py:3", 3, 6], ["lint:a.py:1", 1, 1]
  ]);
});

test("buildBoard holds the items of both scouts and the import map", async () => {
  const board = await buildBoard(repo, [commentedCodeScout, unusedCodeScout]);

  assert.equal(board.items.length, 3);
  assert.deepEqual(board.importMap, { "a.py": [] });
  assert.match(board.target.baseCommit, /^[0-9a-f]{40}$/);
});

test("buildBoard skips a scout that throws and keeps the others", async (t) => {
  const stderr = t.mock.method(console, "error", () => {});
  const item: Item = {
    id: "unused-code:a.py:1", chore: "unused-code", mode: "fix", file: "a.py", startLine: 1, endLine: 1,
    source: { tool: "vulture" }, status: "queued", attempts: 0, checks: [], updatedAt: new Date().toISOString()
  };
  const broken: Scout = { chore: "sonar-finding", find: async () => { throw new Error("SONAR_TOKEN is not set"); } };
  const working: Scout = { chore: "unused-code", find: async () => [item] };

  const board = await buildBoard(repo, [broken, working]);

  assert.deepEqual(board.items, [item]);
  assert.deepEqual(stderr.mock.calls.map((call) => call.arguments), [["scout sonar-finding failed: SONAR_TOKEN is not set"]]);
});

test("an unexpected exit code is an error, not an empty result", async () => {
  config.unusedCode.command = fake("", 1);

  await assert.rejects(rescan("a.py", repo), /failed \(1\)/);
});
