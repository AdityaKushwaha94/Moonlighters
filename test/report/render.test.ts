import assert from "node:assert/strict";
import { test } from "node:test";
import type { Board, Item, LogEvent } from "../../src/contracts.ts";
import { capped, cell, formatDuration, formatTime, renderReport, severityOf } from "../../src/report/render.ts";

const RUN = "run-test";

function ev(kind: string, at: string, itemId?: string, data?: Record<string, unknown>): LogEvent {
  return { at, runId: RUN, kind, ...(itemId === undefined ? {} : { itemId }), ...(data === undefined ? {} : { data }) };
}

function item(id: string, patch: Partial<Item> = {}): Item {
  return {
    id,
    chore: "commented-code",
    mode: "fix",
    file: "mealie/app.py",
    startLine: 10,
    endLine: 12,
    source: { tool: "ruff", rule: "ERA001" },
    status: "queued",
    attempts: 0,
    checks: [],
    updatedAt: "2026-12-22T14:00:00.000Z",
    ...patch
  };
}

function board(items: Item[]): Board {
  return { version: 1, runId: RUN, target: { path: "/work/mealie", baseCommit: "abc1234def" }, items, importMap: {} };
}

/** The lines of one `## ` section, heading included, up to the next `## `. */
function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(`## ${heading}\n`);
  assert.notEqual(start, -1, `no section ${heading}`);
  const next = markdown.indexOf("\n## ", start + 3);
  return markdown.slice(start, next === -1 ? undefined : next);
}

test("times are shown in IST, and durations read in hours and minutes", () => {
  assert.equal(formatTime("2026-12-22T14:03:00.000Z"), "22 Dec, 7:33 PM");
  assert.equal(formatTime(undefined), "not measured");
  assert.equal(formatTime("garbage"), "not measured");
  assert.equal(formatDuration(3 * 3600 + 5 * 60 + 7), "3 h 5 min");
  assert.equal(formatDuration(65), "1 min 5 s");
  assert.equal(formatDuration(4), "4 s");
});

test("a merged item with two pull-request.ready events shows the pull request once", () => {
  const id = "commented-code:mealie/app.py:10";
  const b = board([
    item(id, {
      status: "merged",
      symbol: "old_helper",
      commit: "fedcba9876",
      checks: [{ check: "judged", pass: true, detail: "quality gate OK, 0 new issues, pull request #42", at: "x" }]
    })
  ]);
  const events = [
    ev("process.started", "2026-12-22T14:00:00.000Z", undefined, { pid: 1, resumed: false }),
    ev("tirion.finished", "2026-12-22T14:01:00.000Z", id, { seconds: 9 }),
    ev("proof.step", "2026-12-22T14:02:00.000Z", id, { step: "tests", ok: true, seconds: 120 }),
    ev("pull-request.ready", "2026-12-22T14:03:00.000Z", id, { number: 41, url: "https://example.test/pr/41" }),
    ev("pull-request.ready", "2026-12-22T14:04:00.000Z", id, { number: 42, url: "https://example.test/pr/42" }),
    ev("item.merged", "2026-12-22T14:05:00.000Z", id, { commit: "1234567890" })
  ];
  const merged = section(renderReport({ events, damagedLines: 0, board: b }), "Merged");
  assert.equal(merged.match(/\[#\d+\]/g)?.length, 1);
  assert.match(merged, /\[#42\]\(https:\/\/example\.test\/pr\/42\)/);
  assert.match(merged, /\| commented-code \| mealie\/app\.py:10-12 \| old_helper \|/);
  assert.match(merged, /\| 1234567 \| 9 \| 120 \| quality gate OK/);
});

test("the three kinds of Skeptic saves land in the right group", () => {
  const b = board([
    item("a", { status: "skipped", symbol: "handler" }),
    item("b", { status: "skipped" }),
    item("c", { status: "skipped" }),
    item("d", { status: "skipped" }),
    item("e", { status: "skipped", chore: "lint" }),
    item("f", { status: "skipped", chore: "lint" })
  ]);
  const t = "2026-12-22T14:00:00.000Z";
  const events = [
    ev("item.skipped", t, "a", { step: "doubted", reason: "unsafe: called by the framework" }),
    ev("item.skipped", t, "b", { step: "doubted", reason: "rule decorator: x is registered by @app.get" }),
    ev("item.skipped", t, "c", { step: "doubted", reason: "rule decorator: y is registered by @app.post" }),
    ev("item.skipped", t, "d", { step: "doubted", reason: "missing evidence: cannot read mealie/app.py" }),
    ev("item.skipped", t, "e", { step: "doubted", reason: "not judged: lint rule E1 is not on the safe list" }),
    ev("item.skipped", t, "f", { step: "doubted", reason: "not judged: lint rule E2 is not on the safe list" }),
    ev("item.skipped", t, "g", { step: "allowed", reason: "file is under migrations" })
  ];
  const out = renderReport({ events, damagedLines: 0, board: b });
  const saved = section(out, "Saved by the Skeptic");
  const [model = "", rule = "", notJudged = ""] = saved.split("### ").slice(1);
  assert.match(model, /\| mealie\/app\.py \| handler \| unsafe: called by the framework \|/);
  assert.match(rule, /\| decorator \| 2 \| rule decorator: x is registered by @app.get \|/);
  assert.match(rule, /\| missing evidence \| 1 \|/);
  assert.doesNotMatch(rule, /not judged/);
  assert.match(notJudged, /\| lint \| 2 \|/);
  assert.match(section(out, "At a glance"), /Saved by the Skeptic: 6\n- Skipped at other checks: 1/);
  assert.match(section(out, "Skipped at other checks"), /\| allowed \| 1 \| file is under migrations \|/);
});

test("a run with no stop event says so", () => {
  const events = [ev("process.started", "2026-12-22T14:00:00.000Z", undefined, { pid: 1 })];
  const out = renderReport({ events, damagedLines: 2, board: board([]) });
  assert.match(out, /Ended: no stop event: the process ended without logging one/);
  assert.match(out, /Damaged log lines: 2/);
  assert.match(section(out, "Undone"), /None\./);
});

test("a run with run.finished shows its stoppedBy, preferred over process.stopped", () => {
  const events = [
    ev("process.started", "2026-12-22T14:00:00.000Z", undefined, { pid: 1, resumed: false }),
    ev("process.stopped", "2026-12-22T15:00:00.000Z", undefined, { signal: "SIGTERM" }),
    ev("process.started", "2026-12-22T15:00:30.000Z", undefined, { pid: 2, resumed: true }),
    ev("process.resumed", "2026-12-22T15:00:31.000Z", "a", { from: "checkpoint", next: ["proven"] }),
    ev("heartbeat", "2026-12-22T15:01:31.000Z"),
    ev("run.finished", "2026-12-22T17:00:00.000Z", undefined, { stoppedBy: "shift-ended" })
  ];
  const out = renderReport({ events, damagedLines: 0, board: board([]) });
  assert.match(out, /Ended: run\.finished, stopped by shift-ended/);
  assert.match(out, /From 22 Dec, 7:30 PM to 22 Dec, 10:30 PM IST/);
  assert.match(out, /Duration: 3 h 0 min/);
  const ran = section(out, "Ran unattended");
  assert.match(ran, /Heartbeats: 1/);
  assert.match(ran, /Longest gap between two events: 7109 s/);
  assert.match(ran, /Process starts: 2\n- Resumes: 1/);
  assert.match(ran, /- a resumed from steps proven/);
});

test("the last process.stopped is used when there is no run.finished", () => {
  const events = [ev("process.stopped", "2026-12-22T14:00:00.000Z", undefined, { signal: "SIGKILL" })];
  assert.match(renderReport({ events, damagedLines: 0, board: board([]) }), /Ended: process\.stopped, signal SIGKILL/);
});

test("a missing run.baseline prints not measured, and after comes from a baseline after the first merge", () => {
  const none = section(renderReport({ events: [], damagedLines: 0, board: board([]) }), "SonarQube");
  assert.match(none, /\| Bugs \| not measured \| not measured \|/);
  assert.match(none, /0 of 0 merged pull requests passed the quality gate/);
  assert.match(renderReport({ events: [], damagedLines: 0, board: board([]) }), /Duration: not measured/);

  const t = "2026-12-22T14:00:00.000Z";
  const events = [
    ev("run.baseline", t, undefined, { bugs: "3", vulnerabilities: "0", code_smells: "40", duplicated_lines_density: "1.5" }),
    ev("item.merged", t, "a", { commit: "abcdef0" }),
    ev("item.merged", t, "b", { commit: "abcdef1" }),
    ev("run.baseline", t, undefined, { bugs: "2" })
  ];
  const b = board([
    item("a", { status: "merged", checks: [{ check: "judged", pass: true, detail: "ok", at: t }] }),
    item("b", { status: "merged" })
  ]);
  const sonar = section(renderReport({ events, damagedLines: 0, board: b }), "SonarQube");
  assert.match(sonar, /\| Bugs \| 3 \| 2 \|/);
  assert.match(sonar, /\| Code smells \| 40 \| not measured \|/);
  assert.match(sonar, /\| Duplicated lines \| 1\.5 % \| not measured \|/);
  assert.match(sonar, /1 of 2 merged pull requests passed the quality gate/);
});

test("severity ranking puts CRITICAL before MAJOR before a message with no prefix", () => {
  const finding = (id: string, file: string, message: string): Item =>
    item(id, { chore: "sonar-finding", mode: "report", status: "reported", file, source: { tool: "sonarqube", rule: "S1", message } });
  const b = board([
    finding("1", "a.py", "no prefix here"),
    finding("2", "b.py", "MAJOR: major one"),
    finding("3", "c.py", "CRITICAL: critical one"),
    item("4", { chore: "todo-note", mode: "report", status: "reported", file: "z.py", startLine: 3, source: { tool: "git grep", message: "TODO later" } })
  ]);
  const needs = section(renderReport({ events: [], damagedLines: 0, board: b }), "Needs you");
  const critical = needs.indexOf("critical one");
  const major = needs.indexOf("major one");
  const plain = needs.indexOf("no prefix here");
  assert.ok(critical !== -1 && critical < major && major < plain);
  assert.match(needs, /\| CRITICAL \| S1 \| c\.py:10 \| critical one \|/);
  assert.match(needs, /### sonar-finding \(3\)/);
  assert.match(needs, /### todo-note \(1\)\n\n- z\.py:3: TODO later/);
  assert.deepEqual(severityOf("WEIRD: x"), { severity: undefined, text: "WEIRD: x" });
});

test("a list over 10 ends with ... and N more", () => {
  assert.deepEqual(capped(["a", "b"]), ["a", "b"]);
  const twelve = Array.from({ length: 12 }, (_, i) => String(i));
  assert.equal(capped(twelve).at(-1), "... and 2 more");
  assert.equal(capped(twelve).length, 11);

  const items = Array.from({ length: 13 }, (_, i) =>
    item(`t${i}`, { chore: "skipped-test", mode: "report", status: "reported", startLine: i + 1 })
  );
  const needs = section(renderReport({ events: [], damagedLines: 0, board: board(items) }), "Needs you");
  assert.match(needs, /\.\.\. and 3 more/);
  assert.equal(needs.match(/^- mealie/gm)?.length, 10);

  const undone = Array.from({ length: 11 }, (_, i) =>
    ev("item.undone", "2026-12-22T14:00:00.000Z", `u${i}`, { step: "proven", reason: "tests failed" })
  );
  assert.match(section(renderReport({ events: undone, damagedLines: 0, board: board([]) }), "Undone"), /\.\.\. and 1 more/);
});

test("| in a reason is escaped", () => {
  assert.equal(cell("a|b\nc"), "a\\|b c");
  const events = [ev("item.undone", "2026-12-22T14:00:00.000Z", "x", { step: "proven", reason: "exit 1 | tests failed" })];
  const undone = section(renderReport({ events, damagedLines: 0, board: board([]) }), "Undone");
  assert.match(undone, /\| x \| proven \| exit 1 \\\| tests failed \|/);
});

test("the planner section counts chosen and fallback picks", () => {
  const t = "2026-12-22T14:00:00.000Z";
  const events = [ev("plan.chosen", t), ev("plan.chosen", t), ev("plan.fallback", t)];
  const planner = section(renderReport({ events, damagedLines: 0, board: board([]) }), "Planner");
  assert.match(planner, /Chosen by the Planner: 2\n- Fell back to the fixed order: 1/);
});
