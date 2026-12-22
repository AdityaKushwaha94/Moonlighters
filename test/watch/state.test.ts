// Tests for the live view's data. Boards and logs come from real stub nights; hand-written events
// are appended with the engine's own logger where a case needs an exact moment.
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Item } from "../../src/contracts.ts";
import { boardPath, createBoard, saveBoard, setCurrentItem } from "../../src/engine/board.ts";
import { STEP_ORDER, type StepId } from "../../src/engine/crew.ts";
import { type LogInput, createLogger, logPath, readLog } from "../../src/engine/log.ts";
import { runNight } from "../../src/engine/loop.ts";
import { type StubCrewOptions, createStubCrew, stubItem, stubItemId } from "../../src/engine/stubs.ts";
import { type WatchState, buildWatchState } from "../../src/watch/state.ts";

const RUN_ID = "run-watched";
const START = Date.parse("2026-12-22T00:00:00.000Z");
const NO_COUNTS = { queued: 0, in_progress: 0, merged: 0, undone: 0, skipped: 0, reported: 0 };

const freshStateDir = (): string => mkdtempSync(join(tmpdir(), "nj-watch-"));
const at = (seconds: number): Date => new Date(START + seconds * 1000);

/** Appends one event, `seconds` after the start of the run. */
const logAt = (stateDir: string, seconds: number, event: LogInput): void =>
  createLogger({ stateDir, runId: RUN_ID, clock: () => at(seconds) }).log(event);

const night = (stateDir: string, crew: StubCrewOptions, maxItems?: number) =>
  runNight({
    stateDir,
    targetRoot: stateDir,
    runId: RUN_ID,
    crew: createStubCrew(crew),
    heartbeatMs: 60000,
    ...(maxItems === undefined ? {} : { maxItems })
  });

/** A board with one item in flight. */
function boardInFlight(stateDir: string, overrides: Partial<Item> = {}): string {
  const item = stubItem(1, { status: "in_progress", attempts: 1, ...overrides });
  const board = createBoard({ runId: RUN_ID, targetPath: "/target", baseCommit: "c", items: [item, stubItem(2)] });
  saveBoard(stateDir, setCurrentItem(board, item.id));
  return item.id;
}

const stepStates = (state: WatchState): Record<string, string> =>
  Object.fromEntries(state.steps.map(({ step, state: value }) => [step, value]));

/** The state of every step: `known` for the ones named, "waiting" for the rest. */
const expectedSteps = (known: Partial<Record<StepId, string>>): Record<string, string> =>
  Object.fromEntries(STEP_ORDER.map((step) => [step, known[step] ?? "waiting"]));

test("an empty folder and a missing folder are waiting, with nothing filled in", () => {
  const empty = freshStateDir();
  for (const stateDir of [empty, join(empty, "never-made")]) {
    assert.deepEqual(buildWatchState(stateDir, at(0)), {
      generatedAt: "2026-12-22T00:00:00.000Z",
      runId: null,
      target: null,
      startedAt: null,
      lastEventAt: null,
      lastHeartbeatAt: null,
      secondsSinceLastEvent: null,
      status: "waiting",
      longestGapSeconds: 0,
      damagedLines: 0,
      processes: { started: 0, resumed: 0, crew: null, pid: null },
      counts: NO_COUNTS,
      total: 0,
      savedBySkeptic: 0,
      byChore: {},
      current: null,
      steps: STEP_ORDER.map((step) => ({ step, state: "waiting", detail: null })),
      planner: { chosen: 0, fallback: 0, lastReason: null },
      throughput: { finished: 0, perHour: null, etaMinutes: null },
      recentItems: [],
      recentEvents: []
    });
  }
  assert.deepEqual(readdirSync(empty), [], "nothing is written");
});

test("a finished stub night: counts, chores, recent items newest first, and untouched files", async () => {
  const stateDir = freshStateDir();
  await night(stateDir, {
    items: 4,
    reportItems: 2,
    failAt: { [stubItemId(1)]: "doubted", [stubItemId(2)]: "found", [stubItemId(3)]: "proven" }
  });
  const before = [boardPath(stateDir), logPath(stateDir)].map((path) => readFileSync(path, "utf8"));
  const events = readLog(stateDir);

  const state = buildWatchState(stateDir, new Date(Date.parse(events.at(-1)!.at) + 3_600_000));

  assert.equal(state.status, "finished", "a finished run never becomes stalled");
  assert.equal(state.secondsSinceLastEvent, 3600);
  assert.equal(state.runId, RUN_ID);
  assert.equal(state.target, stateDir);
  assert.equal(state.startedAt, events[0]!.at);
  assert.equal(state.lastEventAt, events.at(-1)!.at);
  assert.equal(state.lastHeartbeatAt, events.findLast((event) => event.kind === "heartbeat")!.at);
  assert.deepEqual(state.processes, { started: 1, resumed: 0, crew: "stub", pid: process.pid });
  assert.deepEqual(state.counts, { ...NO_COUNTS, merged: 1, undone: 1, skipped: 2, reported: 2 });
  assert.equal(state.total, 6);
  assert.deepEqual(state.byChore, {
    "commented-code": { ...NO_COUNTS, merged: 1, undone: 1, skipped: 2 },
    "todo-note": { ...NO_COUNTS, reported: 2 }
  });
  assert.equal(state.savedBySkeptic, 1, "the item that failed `found` is not the Skeptic's");
  assert.deepEqual(state.throughput, { finished: 4, perHour: null, etaMinutes: null });
  assert.equal(state.current, null);
  assert.deepEqual(stepStates(state), expectedSteps({}));

  assert.deepEqual(
    state.recentItems.map(({ id, status, step, reason }) => ({ id, status, step, reason })),
    [
      { id: stubItemId(4), status: "merged", step: null, reason: null },
      { id: stubItemId(3), status: "undone", step: "proven", reason: "stub proven failed" },
      { id: stubItemId(2), status: "skipped", step: "found", reason: "stub found failed" },
      { id: stubItemId(1), status: "skipped", step: "doubted", reason: "stub doubted failed" }
    ]
  );
  assert.match(state.recentItems[0]!.commit ?? "", /^stub-[0-9a-f]{7}$/);
  assert.equal(state.recentItems[0]!.file, "stub/file-4.py");
  assert.equal(state.recentItems[0]!.at, events.findLast((event) => event.kind === "item.merged")!.at);
  assert.equal(state.recentEvents[0]!.text, "run finished: queue-empty");

  assert.deepEqual([boardPath(stateDir), logPath(stateDir)].map((path) => readFileSync(path, "utf8")), before);
});

test("recent items and recent events are capped, and keep the newest", async () => {
  const stateDir = freshStateDir();
  await night(stateDir, { items: 17, reportItems: 0 });

  const state = buildWatchState(stateDir);

  const merged = readLog(stateDir).filter((event) => event.kind === "item.merged").map((event) => event.itemId);
  assert.equal(state.throughput.finished, 17);
  assert.deepEqual(state.recentItems.map((item) => item.id), merged.toReversed().slice(0, 15));
  assert.equal(state.recentEvents.length, 40);
  assert.equal(state.recentEvents[0]!.kind, "run.finished");
});

test("a run stopped with maxItems and started again is running, then stalled", async () => {
  const stateDir = freshStateDir();
  await night(stateDir, { items: 4, reportItems: 0 }, 2);
  const stoppedAt = Date.parse(readLog(stateDir).at(-1)!.at);
  const after = (seconds: number): Date => new Date(stoppedAt + seconds * 1000);
  assert.equal(buildWatchState(stateDir, after(30)).status, "finished", "the stop itself logs run.finished");

  createLogger({ stateDir, runId: RUN_ID, clock: () => after(0) }).log({ kind: "process.started", data: { resumed: true } });

  const running = buildWatchState(stateDir, after(30));
  assert.equal(running.status, "running");
  assert.equal(running.secondsSinceLastEvent, 30);
  assert.equal(running.counts.merged, 2);
  assert.equal(running.counts.queued, 2);
  assert.equal(running.processes.started, 2);
  assert.equal(running.recentEvents[0]!.text, "process started (resumed)");
  assert.equal(buildWatchState(stateDir, after(150)).status, "running");
  assert.equal(buildWatchState(stateDir, after(151)).status, "stalled");
  assert.equal(buildWatchState(stateDir, after(630)).status, "stalled");
});

test("an item in flight: the current item and its done, running and waiting steps", () => {
  const stateDir = freshStateDir();
  const itemId = boardInFlight(stateDir, { symbol: "old_helper" });
  // Another item's events, and an earlier attempt at this one, must not leak into the steps.
  logAt(stateDir, 0, { kind: "check.finished", itemId: stubItemId(2), data: { check: "judged", pass: true, detail: "other" } });
  logAt(stateDir, 1, { kind: "check.finished", itemId, data: { check: "proven", pass: true, detail: "earlier" } });
  logAt(stateDir, 2, { kind: "item.started", itemId, data: { attempts: 1 } });
  for (const [index, check] of ["found", "allowed", "doubted"].entries()) {
    logAt(stateDir, 3 + index, { kind: "step.started", itemId, data: { step: check } });
    logAt(stateDir, 3 + index, { kind: "check.finished", itemId, data: { check, pass: true, detail: `${check} ok` } });
  }
  logAt(stateDir, 6, { kind: "step.started", itemId, data: { step: "remove" } });

  const removing = buildWatchState(stateDir, at(7));
  assert.deepEqual(removing.current, {
    id: itemId,
    chore: "commented-code",
    file: "stub/file-1.py",
    startLine: 10,
    endLine: 12,
    symbol: "old_helper",
    attempts: 1,
    step: "remove",
    stepStartedAt: at(6).toISOString()
  });
  assert.deepEqual(
    stepStates(removing),
    expectedSteps({ found: "done", allowed: "done", doubted: "done", remove: "running" })
  );
  assert.equal(removing.steps[0]!.detail, "found ok");
  assert.equal(removing.steps[3]!.detail, null);

  logAt(stateDir, 8, { kind: "step.finished", itemId, data: { step: "remove" } });
  logAt(stateDir, 9, { kind: "step.started", itemId, data: { step: "in-bounds" } });
  assert.deepEqual(
    stepStates(buildWatchState(stateDir, at(9))),
    expectedSteps({ found: "done", allowed: "done", doubted: "done", remove: "done", "in-bounds": "running" })
  );
});

test("a failed check gives a failed step, and the same step is running again after a resume", () => {
  const stateDir = freshStateDir();
  const itemId = boardInFlight(stateDir);
  logAt(stateDir, 0, { kind: "item.started", itemId });
  logAt(stateDir, 1, { kind: "step.started", itemId, data: { step: "found" } });
  logAt(stateDir, 2, { kind: "check.finished", itemId, data: { check: "found", pass: false, detail: "nothing flagged it" } });

  const failed = buildWatchState(stateDir, at(3));
  assert.deepEqual(stepStates(failed), expectedSteps({ found: "failed" }));
  assert.equal(failed.steps[0]!.detail, "nothing flagged it");

  logAt(stateDir, 4, { kind: "process.resumed", itemId, data: { from: "checkpoint" } });
  logAt(stateDir, 5, { kind: "step.started", itemId, data: { step: "found" } });
  const resumed = buildWatchState(stateDir, at(5));
  assert.deepEqual(stepStates(resumed), expectedSteps({ found: "running" }));
  assert.equal(resumed.processes.resumed, 1);
});

test("the planner's decisions and fallbacks are counted and its last own reason is kept", () => {
  const stateDir = freshStateDir();
  logAt(stateDir, 0, { kind: "plan.chosen", data: { chosen: "a", reason: "first reason" } });
  logAt(stateDir, 1, { kind: "plan.chosen", data: { chosen: "b", reason: "second\nreason" } });
  logAt(stateDir, 2, { kind: "plan.fallback", data: { chosen: "c", why: "timed out" } });

  const state = buildWatchState(stateDir, at(2));

  assert.deepEqual(state.planner, { chosen: 2, fallback: 1, lastReason: "second\nreason" });
  assert.deepEqual(state.recentEvents.map((event) => event.text), [
    "Planner fell back to c: timed out",
    "Planner chose b: second reason",
    "Planner chose a: first reason"
  ]);
});

test("throughput, the time left and the longest gap come from the log's own times", () => {
  const stateDir = freshStateDir();
  const items = [1, 2, 3, 4, 5].map((n) => stubItem(n, n <= 2 ? { status: "skipped" } : {}));
  saveBoard(stateDir, createBoard({ runId: RUN_ID, targetPath: "t", baseCommit: "c", items }));
  logAt(stateDir, 0, { kind: "process.started" });
  logAt(stateDir, 299, { kind: "heartbeat" });
  assert.equal(buildWatchState(stateDir, at(299)).throughput.perHour, null, "under five minutes");

  logAt(stateDir, 600, { kind: "heartbeat" });
  assert.deepEqual(buildWatchState(stateDir, at(600)).throughput, { finished: 0, perHour: 0, etaMinutes: null });

  logAt(stateDir, 900, { kind: "item.skipped", itemId: stubItemId(1), data: { step: "doubted", reason: "r" } });
  logAt(stateDir, 1800, { kind: "item.skipped", itemId: stubItemId(2), data: { step: "allowed", reason: "r" } });
  const state = buildWatchState(stateDir, at(1800));
  assert.deepEqual(state.throughput, { finished: 2, perHour: 4, etaMinutes: 45 });
  assert.equal(state.savedBySkeptic, 1);
  assert.equal(state.longestGapSeconds, 900);
});

test("damaged lines are counted and the rest of the log still parses", () => {
  const stateDir = freshStateDir();
  logAt(stateDir, 0, { kind: "process.started" });
  appendFileSync(logPath(stateDir), 'null\n{"kind":"heartbeat","at":"not a time"}\n{"at":"2026-12-22T00:00:01.000Z","kind":"heartb');
  logAt(stateDir, 2, { kind: "heartbeat" });

  const state = buildWatchState(stateDir, at(2));

  assert.equal(state.damagedLines, 3);
  assert.deepEqual(state.recentEvents.map((event) => event.text), ["heartbeat", "process started"]);
  assert.equal(state.status, "running");
});

test("a half-written board leaves the log's part of the view", () => {
  const stateDir = freshStateDir();
  logAt(stateDir, 0, { kind: "process.started" });
  logAt(stateDir, 600, { kind: "item.merged", itemId: stubItemId(1), data: { commit: "abc" } });
  writeFileSync(boardPath(stateDir), '{"version": 1, "items": [');

  const state = buildWatchState(stateDir, at(600));
  assert.equal(state.status, "running");
  assert.equal(state.runId, RUN_ID, "the log knows the run id");
  assert.equal(state.target, null);
  assert.equal(state.total, 0);
  assert.equal(state.throughput.etaMinutes, null, "no board, so the queue is unknown");
  assert.deepEqual(state.recentItems, []);
});

test("long text from the board and the log is cut to 200 characters", () => {
  const long = "x".repeat(500);
  const cut = "x".repeat(200);
  const stateDir = freshStateDir();
  const itemId = boardInFlight(stateDir, { file: long, symbol: long });
  logAt(stateDir, 0, { kind: "plan.chosen", data: { chosen: itemId, reason: long } });
  logAt(stateDir, 1, { kind: "item.started", itemId });
  logAt(stateDir, 2, { kind: "check.finished", itemId, data: { check: "found", pass: false, detail: long } });
  logAt(stateDir, 3, { kind: "item.skipped", itemId, data: { step: "found", reason: long } });

  const state = buildWatchState(stateDir, at(3));

  assert.equal(state.planner.lastReason, cut);
  assert.equal(state.current!.file, cut);
  assert.equal(state.current!.symbol, cut);
  assert.equal(state.steps[0]!.detail, cut);
  assert.equal(state.recentItems[0]!.reason, cut);
  assert.equal(state.recentItems[0]!.file, cut);
  assert.equal(state.recentEvents[1]!.text, `check found failed: ${long}`.slice(0, 200));
  for (const event of state.recentEvents) assert.ok(event.text.length <= 200);
});

test("every kind of event has one readable line", () => {
  const itemId = stubItemId(1);
  const cases: [LogInput, string][] = [
    [{ kind: "process.resumed", itemId, data: { from: "start" } }, `resumed ${itemId} from start`],
    [{ kind: "process.stopped", data: { signal: "SIGTERM" } }, "process stopped: SIGTERM"],
    [{ kind: "scout.finished", data: { chore: "lint", found: 3 } }, "scout lint found 3"],
    [{ kind: "scout.failed", data: { chore: "lint", error: "no ruff" } }, "scout lint failed: no ruff"],
    [{ kind: "board.created" }, "board created"],
    [{ kind: "plan.changed", itemId, data: { added: ["a", "b"] } }, `plan changed: 2 added by ${itemId}`],
    [{ kind: "item.started", itemId }, `started ${itemId}`],
    [{ kind: "step.started", itemId, data: { step: "remove" } }, "step remove started"],
    [{ kind: "step.finished", itemId, data: { step: "remove" } }, "step remove finished"],
    [{ kind: "check.finished", itemId, data: { check: "proven", pass: true, detail: "3974 tests" } }, "check proven passed: 3974 tests"],
    [{ kind: "item.merged", itemId, data: { commit: "abc" } }, `merged ${itemId}`],
    [{ kind: "item.undone", itemId, data: { reason: "tests failed" } }, `undone ${itemId}: tests failed`],
    [{ kind: "rescan.failed", itemId, data: { error: "e" } }, "rescan failed: e"],
    [{ kind: "undo.failed", itemId, data: { error: "e" } }, "undo failed: e"],
    [{ kind: "resume.failed", itemId, data: { error: "e" } }, "resume failed: e"],
    [{ kind: "run.finished" }, "run finished"],
    [{ kind: "something.new" }, "something.new"]
  ];
  const stateDir = freshStateDir();
  for (const [index, [event]] of cases.entries()) logAt(stateDir, index, event);

  const texts = buildWatchState(stateDir, at(cases.length)).recentEvents.map((event) => event.text);

  assert.deepEqual(texts.reverse(), cases.map(([, text]) => text));
});
