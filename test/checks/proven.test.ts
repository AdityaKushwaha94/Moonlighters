import { test } from "node:test";
import assert from "node:assert/strict";
import { provenCheck } from "../../src/checks/proven.ts";
import type { ProvenDeps } from "../../src/checks/proven.ts";
import type { Item, LogEvent, RunContext, Scout } from "../../src/contracts.ts";
import type { Exec, ExecResult } from "../../src/fix/exec.ts";

const FILE = "mealie/a.py";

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

const OK: ExecResult = { code: 0, signal: null, stdout: "", stderr: "", timedOut: false, seconds: 0 };

const COMMANDS = {
  formatCheck: ["ruff", "format", "--check", "{file}"],
  lint: ["ruff", "check", "{file}"],
  test: ["pytest", "-rf"]
};

interface Call { command: string[]; cwd: string; timeoutMs?: number }

function fakeExec(answers: Record<string, Partial<ExecResult>> = {}) {
  const calls: Call[] = [];
  const exec: Exec = async (command, options) => {
    calls.push({ command, cwd: options.cwd, timeoutMs: options.timeoutMs });
    return { ...OK, ...answers[command[0] + " " + command[1]] };
  };
  return { exec, calls };
}

function scoutReturning(chore: Item["chore"], found: Item[]): Scout {
  return { chore, find: async () => found };
}

function setup(over: Partial<ProvenDeps> = {}, answers: Record<string, Partial<ExecResult>> = {}) {
  const { exec, calls } = fakeExec(answers);
  const events: LogEvent[] = [];
  const ctx: RunContext = { targetRoot: "/wrong", stateDir: "/state", log: (e) => events.push(e) };
  const check = provenCheck({
    targetRoot: "/target",
    scouts: [scoutReturning("commented-code", [])],
    exec,
    commands: COMMANDS,
    testTimeoutMs: 120000,
    ...over
  });
  return { check, calls, events, ctx };
}

const steps = (events: LogEvent[]) => events.map((e) => (e.data as { step: string }).step);

test("everything clean passes with four proof.step events in order", async () => {
  const { check, calls, events, ctx } = setup();
  const result = await check.run(makeItem(), ctx);
  assert.equal(check.name, "proven");
  assert.equal(result.check, "proven");
  assert.equal(result.pass, true);
  assert.match(result.detail, /^finding gone; format, lint and tests pass in \d+ s$/);
  assert.deepEqual(steps(events), ["scout", "format", "lint", "tests"]);
  assert.ok(events.every((e) => e.kind === "proof.step" && e.runId === "" && e.itemId === makeItem().id));
  assert.ok(events.every((e) => (e.data as { ok: boolean }).ok));
  assert.equal(calls.length, 3);
  assert.ok(calls.every((c) => c.cwd === "/target"));
  assert.equal(calls[2]?.timeoutMs, 120000);
});

test("a scout that still returns the item's id fails at scout and no command runs", async () => {
  const item = makeItem();
  const { check, calls, events, ctx } = setup({ scouts: [scoutReturning("commented-code", [item])] });
  const result = await check.run(item, ctx);
  assert.equal(result.pass, false);
  assert.equal(result.detail, `ruff still reports ${FILE}:10`);
  assert.equal(calls.length, 0);
  assert.deepEqual(steps(events), ["scout"]);
  assert.equal((events[0]?.data as { ok: boolean }).ok, false);
});

test("unused-code matches on file and symbol, not on id", async () => {
  const item = makeItem({ id: `unused-code:${FILE}:10`, chore: "unused-code", symbol: "helper" });
  const sameSymbol = makeItem({ id: `unused-code:${FILE}:14`, chore: "unused-code", symbol: "helper", startLine: 14 });
  const otherFile = makeItem({ id: "unused-code:b.py:10", chore: "unused-code", symbol: "helper", file: "mealie/b.py" });

  const failing = setup({ scouts: [scoutReturning("unused-code", [sameSymbol])] });
  const bad = await failing.check.run(item, failing.ctx);
  assert.equal(bad.pass, false);
  assert.equal(bad.detail, `ruff still reports ${FILE}:14`);

  const passing = setup({ scouts: [scoutReturning("unused-code", [otherFile])] });
  const good = await passing.check.run(item, passing.ctx);
  assert.equal(good.pass, true);
  assert.equal(passing.calls.length, 3);
});

test("a different id for a non-unused chore passes the scout step", async () => {
  const other = makeItem({ id: `commented-code:${FILE}:50`, startLine: 50 });
  const { check, ctx } = setup({ scouts: [scoutReturning("commented-code", [other])] });
  assert.equal((await check.run(makeItem(), ctx)).pass, true);
});

test("no scout for the chore: the commands still run", async () => {
  const { check, calls, events, ctx } = setup({ scouts: [scoutReturning("lint", [])] });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, true);
  assert.equal(calls.length, 3);
  assert.deepEqual(steps(events), ["format", "lint", "tests"]);
});

test("format check exits 1: fail with the command and output tail, tests did not run", async () => {
  const long = "x".repeat(500) + "END";
  const { check, calls, events, ctx } = setup({}, { "ruff format": { code: 1, stdout: long } });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.match(result.detail, /^ruff format failed: x+END$/);
  assert.equal(result.detail.length, "ruff format failed: ".length + 300);
  assert.equal(calls.length, 1);
  assert.deepEqual(steps(events), ["scout", "format"]);
});

test("lint exits 1: fail naming ruff check, tests did not run", async () => {
  const { check, calls, ctx } = setup({}, { "ruff check": { code: 1, stderr: "E501" } });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.equal(result.detail, "ruff check failed: E501");
  assert.equal(calls.some((c) => c.command[0] === "pytest"), false);
});

const FAILED_OUTPUT = "=== short test summary ===\nFAILED tests/a.py::test_x - boom\n1 failed";

test("tests fail with a FAILED line: fail naming the id; known failure passes", async () => {
  const answers = { "pytest -rf": { code: 1, stdout: FAILED_OUTPUT } };
  const bad = setup({}, answers);
  const failed = await bad.check.run(makeItem(), bad.ctx);
  assert.equal(failed.pass, false);
  assert.match(failed.detail, /tests\/a\.py::test_x/);
  assert.doesNotMatch(failed.detail, /boom/);

  const good = setup({ knownFailures: ["tests/a.py::test_x"] }, answers);
  const passed = await good.check.run(makeItem(), good.ctx);
  assert.equal(passed.pass, true);
  assert.match(passed.detail, /1 known failures/);
});

test("one unknown failure among known ones fails, naming at most three ids", async () => {
  const stdout = ["a", "b", "c", "d"].map((n) => `FAILED t.py::${n} - x`).join("\n");
  const { check, ctx } = setup({ knownFailures: ["t.py::a"] }, { "pytest -rf": { code: 1, stdout } });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.match(result.detail, /t\.py::a, t\.py::b, t\.py::c$/);
});

test("tests fail with no FAILED line: fail with the output tail", async () => {
  const { check, ctx } = setup({ knownFailures: ["x"] }, { "pytest -rf": { code: 2, stderr: "collection error" } });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.equal(result.detail, "tests failed: collection error");
});

test("tests time out: fail", async () => {
  const { check, ctx } = setup({ testTimeoutMs: 90000 }, { "pytest -rf": { code: null, timedOut: true } });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.equal(result.detail, "tests timed out after 90 s");
});

test("a scout that throws fails instead of rejecting", async () => {
  const scout: Scout = { chore: "commented-code", find: async () => { throw new Error("ruff missing"); } };
  const { check, calls, ctx } = setup({ scouts: [scout] });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.match(result.detail, /ruff missing/);
  assert.equal(calls.length, 0);
});

test("an exec that rejects with a non-Error fails instead of rejecting", async () => {
  const exec: Exec = async () => { throw "spawn failed"; };
  const { check, ctx } = setup({ exec });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.match(result.detail, /spawn failed/);
});

test("{file} is replaced in every command the exec received", async () => {
  const { check, calls, ctx } = setup({
    commands: { formatCheck: ["fmt", "{file}"], lint: ["lint", "--path={file}"], test: ["t", "{file}"] }
  });
  await check.run(makeItem(), ctx);
  assert.deepEqual(calls.map((c) => c.command), [
    ["fmt", FILE],
    ["lint", `--path=${FILE}`],
    ["t", FILE]
  ]);
});
