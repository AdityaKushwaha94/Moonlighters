import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { config } from "../../src/scouts/config.ts";
import { rescan } from "../../src/scouts/index.ts";
import { nameSearch } from "../../src/scouts/name-search.ts";
import { buildBoard } from "../../src/scouts/run.ts";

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

test("nameSearch returns whole-word hits with relative paths", async () => {
  assert.deepEqual(await nameSearch("helper", repo), [
    { file: "a.py", line: 1, text: "def helper():" },
    { file: "a.py", line: 4, text: "x = helper()  # a: b" }
  ]);
  assert.deepEqual(await nameSearch("absent", repo), []);
  assert.deepEqual(await nameSearch("-x", repo), []);
});

test("rescan keeps one file's commented code and all unused code", async () => {
  const ids = (await rescan("a.py", repo)).map((item) => item.id);

  assert.deepEqual(ids, ["commented-code:a.py:1", "unused-code:mealie/c.py:3"]);
});

test("buildBoard holds the items of both scouts and the import map", async () => {
  const board = await buildBoard(repo);

  assert.equal(board.items.length, 3);
  assert.deepEqual(board.importMap, { "a.py": [] });
  assert.match(board.target.baseCommit, /^[0-9a-f]{40}$/);
});

test("an unexpected exit code is an error, not an empty result", async () => {
  config.unusedCode.command = fake("", 1);

  await assert.rejects(rescan("a.py", repo), /failed \(1\)/);
});
