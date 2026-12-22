import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative } from "node:path";
import type { Item, LogEvent, RunContext } from "../../src/contracts.ts";
import type { ExecOptions, ExecResult } from "../../src/fix/exec.ts";
import { branchFor } from "../../src/fix/git.ts";
import { createRemover, instructionFor } from "../../src/fix/remover.ts";
import type { TirionOutcome } from "../../src/fix/tirion.ts";

const TARGET = "/target/checked";
const COMPLETED: TirionOutcome = { kind: "completed", exitCode: 0, result: {}, seconds: 9 };
const FORMATTED: ExecResult = { code: 0, signal: null, stdout: "", stderr: "", timedOut: false, seconds: 1 };

const base = mkdtempSync(join(tmpdir(), "janitor-remover-"));
after(() => rmSync(base, { recursive: true, force: true }));

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: "commented-code:mealie/app.py:41",
    chore: "commented-code",
    mode: "fix",
    file: "mealie/app.py",
    startLine: 41,
    endLine: 47,
    source: { tool: "ruff", rule: "ERA001" },
    status: "in_progress",
    attempts: 1,
    checks: [],
    updatedAt: "2026-12-22T00:00:00.000Z",
    ...overrides,
  };
}

const unusedItem = (overrides: Partial<Item> = {}): Item =>
  makeItem({
    id: "unused-code:mealie/app.py:41",
    chore: "unused-code",
    symbol: "old_helper",
    source: { tool: "vulture", rule: "function" },
    ...overrides,
  });

function setup(outcome: TirionOutcome = COMPLETED, formatted: Partial<ExecResult> = {}) {
  const order: string[] = [];
  const branches: string[] = [];
  const tirion: { file: string; workingCopy: string; text: string }[] = [];
  const formats: { command: string[]; options: ExecOptions }[] = [];
  const events: LogEvent[] = [];
  // ctx.targetRoot differs from deps.targetRoot, so using the wrong one fails a test.
  const ctx: RunContext = {
    targetRoot: "/target/unchecked",
    stateDir: mkdtempSync(join(base, "state-")),
    log: (event) => events.push(event),
  };
  const remover = createRemover({
    targetRoot: TARGET,
    git: {
      async startBranch(branch) {
        order.push("startBranch");
        branches.push(branch);
      },
    },
    async runTirion(file, workingCopy) {
      order.push("runTirion");
      tirion.push({ file, workingCopy, text: readFileSync(file, "utf8") });
      return outcome;
    },
    async exec(command, options) {
      order.push("format");
      formats.push({ command, options });
      return { ...FORMATTED, ...formatted };
    },
    formatCommand: ["uv", "run", "ruff", "format", "{file}"],
  });
  return { remover, ctx, order, branches, tirion, formats, events };
}

test("a completed run starts the branch, runs Tirion, then the formatter", async () => {
  const s = setup();
  const item = makeItem();
  await s.remover.remove(item, s.ctx);

  assert.deepEqual(s.order, ["startBranch", "runTirion", "format"]);
  assert.deepEqual(s.branches, [branchFor(item)]);
  const call = s.tirion[0];
  assert.ok(call);
  assert.equal(call.workingCopy, TARGET);
  assert.ok(isAbsolute(call.file));
  assert.equal(call.file, join(s.ctx.stateDir, "instructions", `${branchFor(item).replace("/", "_")}.md`));
  assert.match(call.text, /mealie\/app\.py/);
  assert.match(call.text, /lines 41 to 47/);
});

test("a relative state folder still gives Tirion an absolute path", async () => {
  const s = setup();
  const stateDir = relative(process.cwd(), s.ctx.stateDir);
  await s.remover.remove(makeItem(), { ...s.ctx, stateDir });
  const call = s.tirion[0];
  assert.ok(call);
  assert.ok(isAbsolute(call.file));
  assert.equal(dirname(call.file), join(s.ctx.stateDir, "instructions"));
});

test("the formatter gets the item's file and runs in the checked target root", async () => {
  const s = setup();
  await s.remover.remove(makeItem({ file: "mealie/$&.py" }), s.ctx);
  assert.deepEqual(s.formats, [
    { command: ["uv", "run", "ruff", "format", "mealie/$&.py"], options: { cwd: TARGET } },
  ]);
});

test("the outcome is logged", async () => {
  const s = setup();
  const item = makeItem();
  await s.remover.remove(item, s.ctx);
  assert.equal(s.events.length, 1);
  const { at, ...event } = s.events[0] as LogEvent;
  assert.ok(!Number.isNaN(Date.parse(at)));
  assert.deepEqual(event, {
    runId: "",
    kind: "tirion.finished",
    itemId: item.id,
    data: { outcome: "completed", exitCode: 0, seconds: 9 },
  });
});

const failures: TirionOutcome[] = [
  { kind: "refused", exitCode: 1, detail: "needs permission", seconds: 2 },
  { kind: "timeout", exitCode: 143, detail: "too slow", seconds: 600 },
  { kind: "connection-lost", exitCode: 75, detail: "no network", seconds: 3 },
];
for (const outcome of failures) {
  test(`outcome ${outcome.kind} is logged and throws before the formatter`, async () => {
    const s = setup(outcome);
    const detail = outcome.kind === "completed" ? "" : outcome.detail;
    await assert.rejects(s.remover.remove(makeItem(), s.ctx), { message: `Tirion ${outcome.kind}: ${detail}` });
    assert.deepEqual(s.order, ["startBranch", "runTirion"]);
    assert.equal(s.events[0]?.data?.outcome, outcome.kind);
  });
}

test("a formatter that exits 1 throws with the last 300 characters of its output", async () => {
  const s = setup(COMPLETED, { code: 1, stderr: "x".repeat(400) + "end" });
  await assert.rejects(s.remover.remove(makeItem(), s.ctx), {
    message: `formatter failed: ${"x".repeat(297)}end`,
  });
});

test("a formatter that times out throws", async () => {
  const s = setup(COMPLETED, { code: null, signal: "SIGKILL", timedOut: true, stdout: "stuck" });
  await assert.rejects(s.remover.remove(makeItem(), s.ctx), { message: "formatter failed: stuck" });
});

test("removing twice starts the branch twice and overwrites the instruction file", async () => {
  const s = setup();
  await s.remover.remove(makeItem(), s.ctx);
  await s.remover.remove(makeItem({ endLine: 52 }), s.ctx);

  assert.equal(s.branches.length, 2);
  assert.equal(s.branches[0], s.branches[1]);
  const folder = join(s.ctx.stateDir, "instructions");
  const files = readdirSync(folder);
  assert.equal(files.length, 1);
  assert.equal(readFileSync(join(folder, files[0] as string), "utf8"), instructionFor(makeItem({ endLine: 52 })));
});

test("instructionFor describes each kind of chore and always holds the shared rules", () => {
  const commented = instructionFor(makeItem());
  const unused = instructionFor(unusedItem());
  const other = instructionFor(
    makeItem({ chore: "sonar-finding", source: { tool: "sonarqube", rule: "python:S1481", message: "Remove x" } }),
  );
  assert.ok(commented.includes("They are commented-out code, flagged by ruff rule ERA001."));
  assert.ok(unused.includes("delete the whole function `old_helper` that starts at line 41"));
  assert.ok(unused.includes("Nothing uses it: flagged by vulture."));
  assert.ok(other.includes("In the file `mealie/app.py`, fix this finding at line 41: Remove x."));
  for (const text of [commented, unused, other]) {
    assert.ok(text.includes("- Change only this one file."));
    assert.ok(text.includes("- Do not run any command"));
    assert.ok(text.includes("- If what you find at those lines is not what is described, change nothing"));
  }
});

test("only the deletion chores get the deletion rule, every other chore gets the fix rule", () => {
  const deletionRule = "- Delete only what is named above. Do not add, move or rewrite any other line.\n";
  const fixRule =
    "- Change only what this finding needs. Do not touch any other line, " +
    "and do not add comments that explain the change.\n";
  for (const item of [makeItem(), unusedItem()]) {
    const text = instructionFor(item);
    assert.ok(text.includes(deletionRule), item.chore);
    assert.ok(!text.includes(fixRule), item.chore);
  }
  for (const chore of ["sonar-finding", "lint", "typecheck", "failing-test"] as const) {
    const text = instructionFor(makeItem({ chore }));
    assert.ok(text.includes(fixRule), chore);
    assert.ok(!text.includes(deletionRule), chore);
  }
});

test("instructionFor never writes undefined: it rewords, or throws when nothing names the work", () => {
  const noRule = { tool: "scan" };
  assert.ok(instructionFor(makeItem({ source: noRule })).includes("flagged by scan."));
  assert.ok(instructionFor(unusedItem({ source: noRule })).includes("the whole definition `old_helper`"));
  assert.ok(instructionFor(makeItem({ chore: "lint" })).includes("at line 41: ERA001."));
  const { symbol: _symbol, ...unnamed } = unusedItem();
  assert.throws(() => instructionFor(unnamed), /no symbol to delete/);
  assert.throws(() => instructionFor(makeItem({ chore: "lint", source: noRule })), /no finding to describe/);
});
