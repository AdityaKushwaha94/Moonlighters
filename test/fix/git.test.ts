import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { branchFor, createTargetGit } from "../../src/fix/git.ts";
import type { Exec } from "../../src/fix/exec.ts";

const DEFAULT = "mealie-next";

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

function configure(dir: string): void {
  git(dir, "config", "user.name", "Test");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "commit.gpgsign", "false");
}

interface Setup {
  base: string;
  bare: string;
  clone: string;
}

function setup(): Setup {
  const base = mkdtempSync(join(tmpdir(), "janitor-git-"));
  const bare = join(base, "remote.git");
  const clone = join(base, "clone");
  git(base, "init", "--bare", bare);
  git(base, "clone", bare, clone);
  configure(clone);
  git(clone, "checkout", "-b", DEFAULT);
  writeFileSync(join(clone, "app.py"), "1\n2\n3\n4\n5\n");
  writeFileSync(join(clone, ".gitignore"), ".venv/\n");
  git(clone, "add", ".");
  git(clone, "commit", "-m", "initial");
  git(clone, "push", "origin", DEFAULT);
  return { base, bare, clone };
}

test("branchFor is stable, prefixed by chore, and differs per id", () => {
  const a = branchFor({ id: "commented-code:a.py:1", chore: "commented-code" });
  assert.equal(a, branchFor({ id: "commented-code:a.py:1", chore: "commented-code" }));
  assert.ok(a.startsWith("janitor/commented-code-"));
  assert.equal(a.length, "janitor/commented-code-".length + 12);
  assert.notEqual(a, branchFor({ id: "commented-code:a.py:2", chore: "commented-code" }));
});

test("startBranch removes edits and untracked files, keeps ignored files, and is repeatable", async () => {
  const { clone } = setup();
  const target = createTargetGit({ root: clone, defaultBranch: DEFAULT });
  mkdirSync(join(clone, ".venv"));
  writeFileSync(join(clone, ".venv", "keep.txt"), "keep");
  const prepare = (): void => {
    writeFileSync(join(clone, "app.py"), "changed\n");
    writeFileSync(join(clone, "stray.txt"), "stray");
  };

  for (let round = 0; round < 2; round++) {
    prepare();
    await target.startBranch("janitor/x");
    assert.equal(readFileSync(join(clone, "app.py"), "utf8"), "1\n2\n3\n4\n5\n");
    assert.equal(existsSync(join(clone, "stray.txt")), false);
    assert.equal(existsSync(join(clone, ".venv", "keep.txt")), true);
    assert.equal(git(clone, "branch", "--show-current").trim(), "janitor/x");
  }
});

test("changes reports status and a zero-context diff", async () => {
  const { clone } = setup();
  const target = createTargetGit({ root: clone, defaultBranch: DEFAULT });
  writeFileSync(join(clone, "app.py"), "1\n2\n4\n5\n");
  writeFileSync(join(clone, "new.txt"), "new\n");
  const { status, diff } = await target.changes();
  assert.match(status, /app\.py/);
  assert.match(status, /new\.txt/);
  const removed = diff.split("\n").filter((line) => line.startsWith("-") && !line.startsWith("---"));
  assert.equal(removed.length, 1);
});

test("commit returns a new head, and an empty second commit returns the same head", async () => {
  const { clone } = setup();
  const target = createTargetGit({ root: clone, defaultBranch: DEFAULT });
  const before = await target.head();
  await target.startBranch("janitor/c");
  writeFileSync(join(clone, "app.py"), "1\n2\n4\n5\n");
  const first = await target.commit("app.py", "remove a line");
  assert.notEqual(first, before);
  assert.equal(await target.commit("app.py", "again"), first);
});

test("push then syncDefault picks up a commit made through a second clone", async () => {
  const { base, bare, clone } = setup();
  const target = createTargetGit({ root: clone, defaultBranch: DEFAULT });
  await target.startBranch("janitor/p");
  writeFileSync(join(clone, "app.py"), "1\n");
  await target.commit("app.py", "shrink");
  await target.push("janitor/p");
  await target.push("janitor/p");
  assert.match(git(bare, "branch", "--list", "janitor/p"), /janitor\/p/);

  const other = join(base, "other");
  git(base, "clone", "--branch", DEFAULT, bare, other);
  configure(other);
  writeFileSync(join(other, "extra.txt"), "extra\n");
  git(other, "add", ".");
  git(other, "commit", "-m", "extra");
  git(other, "push", "origin", DEFAULT);
  const expected = git(other, "rev-parse", "HEAD").trim();

  assert.equal(await target.syncDefault(), expected);
  assert.equal(git(clone, "branch", "--show-current").trim(), DEFAULT);
});

test("dropBranch is repeatable and leaves a clean clone on the default branch", async () => {
  const { clone } = setup();
  const target = createTargetGit({ root: clone, defaultBranch: DEFAULT });
  await target.startBranch("janitor/d");
  writeFileSync(join(clone, "junk.txt"), "junk");
  await target.dropBranch("janitor/d");
  await target.dropBranch("janitor/d");
  assert.equal(git(clone, "branch", "--show-current").trim(), DEFAULT);
  assert.equal(git(clone, "status", "--porcelain").trim(), "");
  assert.equal(git(clone, "branch", "--list", "janitor/d").trim(), "");
});

test("a failing git call throws with the subcommand and the end of stderr", async () => {
  const { clone } = setup();
  const target = createTargetGit({ root: clone, defaultBranch: "no-such-branch" });
  await assert.rejects(target.reset(), /^Error: git checkout failed: /);
});

test("the token stays out of the command line and goes through the environment", async () => {
  const token = "ghp_secret_token_value";
  const calls: { command: string[]; env?: Record<string, string> }[] = [];
  const fake: Exec = async (command, options) => {
    calls.push(options.env === undefined ? { command } : { command, env: options.env });
    return { code: 0, signal: null, stdout: "abc123\n", stderr: "", timedOut: false, seconds: 0 };
  };
  const target = createTargetGit({ root: "/unused", defaultBranch: DEFAULT, token, exec: fake });
  await target.push("janitor/t");
  await target.syncDefault();

  assert.ok(calls.length > 0);
  for (const call of calls) {
    for (const arg of call.command) assert.equal(arg.includes(token), false);
  }
  const push = calls.find((call) => call.command[1] === "push");
  assert.ok(push?.env?.GIT_CONFIG_VALUE_0?.startsWith("Authorization: Basic "));
  assert.equal(push?.env?.GIT_CONFIG_KEY_0, "http.https://github.com/.extraheader");
  assert.equal(push?.env?.GIT_CONFIG_COUNT, "1");
  const fetchCall = calls.find((call) => call.command[1] === "fetch");
  assert.ok(fetchCall?.env?.GIT_CONFIG_VALUE_0);
  const others = calls.filter((call) => call.command[1] !== "push" && call.command[1] !== "fetch");
  for (const call of others) assert.equal(call.env, undefined);
});
