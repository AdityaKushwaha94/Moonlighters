import { test } from "node:test";
import assert from "node:assert/strict";
import { boundsCheck, checkBounds, isTestFile } from "../../src/checks/bounds.ts";
import type { Item } from "../../src/contracts.ts";

const FILE = "mealie/a.py";
const STATUS = ` M ${FILE}\n`;
const LIMITS = { maxDeletedLines: 5 };

function makeItem(over: Partial<Item> = {}): Item {
  return {
    id: `commented-code:${FILE}:10`,
    chore: "commented-code",
    mode: "fix",
    file: FILE,
    startLine: 10,
    endLine: 12,
    source: { tool: "ruff", rule: "ERA001" },
    status: "in_progress",
    attempts: 1,
    checks: [],
    updatedAt: "2026-12-22T00:00:00.000Z",
    ...over
  };
}

// Builds a -U0 diff: each entry is a run of removed lines starting at `from`.
function removal(file: string, runs: Array<{ from: number; lines: string[] }>): string {
  let out = `diff --git a/${file} b/${file}\nindex 1..2 100644\n--- a/${file}\n+++ b/${file}\n`;
  let shift = 0;
  for (const run of runs) {
    out += `@@ -${run.from},${run.lines.length} +${run.from - shift - 1},0 @@\n`;
    for (const l of run.lines) out += `-${l}\n`;
    shift += run.lines.length;
  }
  return out;
}

const COMMENTS = ["# a", "# b", "# c"];
const run = (diff: string, status = STATUS, item = makeItem(), limits = LIMITS) =>
  checkBounds({ item, status, diff }, limits);

test("removing the flagged comment lines passes", () => {
  const v = run(removal(FILE, [{ from: 10, lines: COMMENTS }]));
  assert.equal(v.pass, true);
  assert.equal(v.detail, `removed 3 lines in ${FILE}:10-12`);
});

test("a removed blank line just outside the range passes, a far one fails", () => {
  assert.equal(run(removal(FILE, [{ from: 10, lines: [...COMMENTS, ""] }])).pass, true);
  assert.equal(run(removal(FILE, [{ from: 9, lines: ["", ...COMMENTS] }])).pass, true);
  const far = run(removal(FILE, [{ from: 10, lines: COMMENTS }, { from: 20, lines: [""] }]));
  assert.equal(far.pass, false);
  assert.match(far.detail, /20/);
  const spaces = run(removal(FILE, [{ from: 10, lines: COMMENTS }, { from: 20, lines: ["   "] }]));
  assert.equal(spaces.pass, false);
});

test("a removed code line outside the range fails", () => {
  const v = run(removal(FILE, [{ from: 10, lines: COMMENTS }, { from: 14, lines: ["x = 1"] }]));
  assert.equal(v.pass, false);
  assert.match(v.detail, /14/);
});

test("a removed line inside the range that is not a comment fails", () => {
  const v = run(removal(FILE, [{ from: 10, lines: ["# a", "x = 1", "# c"] }]));
  assert.equal(v.pass, false);
  assert.equal(v.detail, "line 11 is not a comment");
});

test("an indented comment counts as a comment", () => {
  assert.equal(run(removal(FILE, [{ from: 10, lines: ["    # a", "  # b", "# c"] }])).pass, true);
});

test("an added line fails", () => {
  const diff = removal(FILE, [{ from: 10, lines: COMMENTS }]) + "+y = 2\n";
  const v = run(diff);
  assert.equal(v.pass, false);
  assert.equal(v.detail, "a line was added");
});

test("untracked, extra, deleted, added and renamed paths fail", () => {
  const diff = removal(FILE, [{ from: 10, lines: COMMENTS }]);
  assert.match(run(diff, `${STATUS}?? new.py\n`).detail, /new\.py/);
  assert.match(run(diff, `${STATUS} M mealie/b.py\n`).detail, /mealie\/b\.py/);
  assert.equal(run(diff, ` D ${FILE}\n`).pass, false);
  assert.equal(run(diff, `A  ${FILE}\n`).pass, false);
  assert.equal(run(diff, `R  old.py -> ${FILE}\n`).pass, false);
  assert.equal(run(diff, `?? ${FILE}\n`).pass, false);
});

test("staged and mixed modifications are accepted", () => {
  const diff = removal(FILE, [{ from: 10, lines: COMMENTS }]);
  assert.equal(run(diff, `M  ${FILE}\n`).pass, true);
  assert.equal(run(diff, `MM ${FILE}\n`).pass, true);
});

test("empty status fails", () => {
  const v = run("", "");
  assert.equal(v.pass, false);
  assert.equal(v.detail, "nothing changed");
});

test("a quoted path in status is matched", () => {
  const item = makeItem({ file: "my dir/a.py" });
  const diff = removal("my dir/a.py", [{ from: 10, lines: COMMENTS }]);
  assert.equal(run(diff, ' M "my dir/a.py"\n', item).pass, true);
});

test("test files fail", () => {
  for (const file of ["tests/test_a.py", "pkg/test/x.py", "pkg/test_x.py", "pkg/x_test.py", "pkg/conftest.py"]) {
    assert.equal(isTestFile(file), true, file);
    const item = makeItem({ file });
    const v = run(removal(file, [{ from: 10, lines: COMMENTS }]), ` M ${file}\n`, item);
    assert.equal(v.pass, false, file);
    assert.match(v.detail, /test file/);
  }
  assert.equal(isTestFile("mealie/contest.py"), false);
  assert.equal(isTestFile("mealie/latest/a.py"), false);
});

test("a deletion with only blank lines removed fails", () => {
  const v = run(removal(FILE, [{ from: 11, lines: [""] }]));
  assert.equal(v.pass, false);
  assert.equal(v.detail, "nothing was removed inside the flagged lines");
});

test("a commented-code block larger than the limit fails", () => {
  const item = makeItem({ endLine: 17 });
  const lines = ["# 1", "# 2", "# 3", "# 4", "# 5", "# 6", "# 7", "# 8"];
  const v = run(removal(FILE, [{ from: 10, lines }]), STATUS, item);
  assert.equal(v.pass, false);
  assert.match(v.detail, /limit/);
});

const UNUSED_BODY = ["def f():", "    a = 1", "    b = 2", "    return a + b"];

test("unused-code allows exactly the item's real range", () => {
  const item = makeItem({ chore: "unused-code", startLine: 30, endLine: 33 });
  assert.equal(run(removal(FILE, [{ from: 30, lines: UNUSED_BODY }]), STATUS, item).pass, true);
});

test("unused-code removing past its end line fails and names the line", () => {
  const item = makeItem({ chore: "unused-code", startLine: 30, endLine: 33 });
  const seven = [...UNUSED_BODY, "x = 1", "y = 2", "z = 3"];
  const v = run(removal(FILE, [{ from: 30, lines: seven }]), STATUS, item);
  assert.equal(v.pass, false);
  assert.match(v.detail, /line 34 /);
});

test("unused-code removing only lines elsewhere fails", () => {
  const item = makeItem({ chore: "unused-code", startLine: 30, endLine: 33 });
  assert.equal(run(removal(FILE, [{ from: 40, lines: ["x = 1"] }]), STATUS, item).pass, false);
});

test("unused-code with endLine equal to startLine allows one line plus blank margin", () => {
  const item = makeItem({ chore: "unused-code", startLine: 30, endLine: 30 });
  assert.equal(run(removal(FILE, [{ from: 30, lines: ["x = 1"] }]), STATUS, item).pass, true);
  assert.equal(run(removal(FILE, [{ from: 30, lines: ["x = 1", "", ""] }]), STATUS, item).pass, true);
  assert.equal(run(removal(FILE, [{ from: 29, lines: ["", "x = 1"] }]), STATUS, item).pass, true);
  assert.equal(run(removal(FILE, [{ from: 30, lines: ["x = 1", "y = 2"] }]), STATUS, item).pass, false);
});

test("unused-code removing more than maxDeletedLines fails", () => {
  const item = makeItem({ chore: "unused-code", startLine: 30, endLine: 37 });
  const eight = ["def f():", "    a = 1", "    b = 2", "    c = 3", "    d = 4", "    e = 5", "    f = 6", "    return a"];
  const v = run(removal(FILE, [{ from: 30, lines: eight }]), STATUS, item);
  assert.equal(v.pass, false);
  assert.match(v.detail, /limit/);
});

test("unused-code does not require comments and rejects additions", () => {
  const item = makeItem({ chore: "unused-code", startLine: 30, endLine: 30 });
  const diff = removal(FILE, [{ from: 30, lines: ["x = 1"] }]) + "+y = 2\n";
  assert.equal(run(diff, STATUS, item).detail, "a line was added");
});

test("a hunk header without counts is read as one line", () => {
  const diff = `--- a/${FILE}\n+++ b/${FILE}\n@@ -10 +9,0 @@\n-# a\n`;
  const v = run(diff);
  assert.equal(v.pass, true);
  assert.equal(v.detail, `removed 1 lines in ${FILE}:10-10`);
});

test("a removed line whose text starts with dashes is still counted", () => {
  const diff = `--- a/${FILE}\n+++ b/${FILE}\n@@ -10,2 +9,0 @@\n-# a\n--# b\n\\ No newline at end of file\n`;
  const v = run(diff);
  assert.equal(v.pass, false);
  assert.equal(v.detail, "line 11 is not a comment");
});

test("other chores are bounded by added plus removed lines", () => {
  const item = makeItem({ chore: "lint", startLine: 3, endLine: 3 });
  const diff = `@@ -3,2 +3,2 @@\n-a\n-b\n+c\n+d\n`;
  assert.equal(run(diff, STATUS, item).pass, true);
  const big = `@@ -3,3 +3,3 @@\n-a\n-b\n-c\n+d\n+e\n+f\n`;
  const v = run(big, STATUS, item);
  assert.equal(v.pass, false);
  assert.match(v.detail, /6 lines/);
  assert.equal(run("", STATUS, item).pass, false);
});

test("multiple hunks report the first and last removed line", () => {
  const v = run(removal(FILE, [{ from: 10, lines: ["# a"] }, { from: 12, lines: ["# c"] }]));
  assert.equal(v.pass, true);
  assert.equal(v.detail, `removed 2 lines in ${FILE}:10-12`);
});

test("boundsCheck wraps the verdict in a CheckResult", async () => {
  const good = boundsCheck({
    limits: LIMITS,
    changes: async () => ({ status: STATUS, diff: removal(FILE, [{ from: 10, lines: COMMENTS }]) })
  });
  assert.equal(good.name, "in-bounds");
  const ctx = { targetRoot: "/t", stateDir: "/s", log: () => {} };
  const ok = await good.run(makeItem(), ctx);
  assert.equal(ok.check, "in-bounds");
  assert.equal(ok.pass, true);
  assert.ok(!Number.isNaN(Date.parse(ok.at)));

  const bad = boundsCheck({ limits: LIMITS, changes: async () => ({ status: "", diff: "" }) });
  const no = await bad.run(makeItem(), ctx);
  assert.equal(no.check, "in-bounds");
  assert.equal(no.pass, false);
  assert.equal(no.detail, "nothing changed");
});
