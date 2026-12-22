import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseTodoNotes, todoNotesScout } from "../../src/scouts/todo-notes.ts";

test("parseTodoNotes makes one report item per row, with the date when there is one", () => {
  const items = parseTodoNotes(
    "mealie/a.py\x003\x00    # TODO: remove this\nmealie/od:d/b.py\x0012\x00x = 1  # FIXME later  \n",
    (file) => (file === "mealie/a.py" ? "2024-03-01" : undefined)
  );

  assert.deepEqual(items.map((item) => [item.id, item.file, item.startLine, item.endLine, item.source.message]), [
    ["todo-note:mealie/a.py:3", "mealie/a.py", 3, 3, "2024-03-01 # TODO: remove this"],
    ["todo-note:mealie/od:d/b.py:12", "mealie/od:d/b.py", 12, 12, "x = 1  # FIXME later"]
  ]);
  for (const item of items) {
    assert.equal(item.chore, "todo-note");
    assert.equal(item.mode, "report");
    assert.equal(item.source.tool, "git grep");
    assert.equal(item.source.rule, "todo-note");
    assert.equal(item.status, "queued");
    assert.equal(item.attempts, 0);
    assert.deepEqual(item.checks, []);
  }
});

test("parseTodoNotes gives no items for no output", () => {
  assert.deepEqual(parseTodoNotes("", () => undefined), []);
});

test("the scout dates a committed note, and none is not an error", async (t) => {
  const repo = mkdtempSync(join(tmpdir(), "todo-"));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: repo });
  git("init", "-q");

  assert.deepEqual(await todoNotesScout.find(repo), []);

  mkdirSync(join(repo, "mealie"));
  writeFileSync(join(repo, "mealie", "a.py"), "x = 1\n# TODO: remove this\n");
  git("add", ".");
  git("commit", "-qm", "init");

  const items = await todoNotesScout.find(repo);

  assert.deepEqual(items.map((item) => item.id), ["todo-note:mealie/a.py:2"]);
  assert.match(items[0]?.source.message ?? "", /^\d{4}-\d{2}-\d{2} # TODO: remove this$/);
});
