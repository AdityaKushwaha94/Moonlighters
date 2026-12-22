// Tests for the night loop: a clean run, every kind of step failure, the rescan, and the
// max-items stop followed by a second run on the same state directory.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Board, Item, LogEvent } from "../../src/contracts.ts";
import { loadBoard } from "../../src/engine/board.ts";
import { readLog } from "../../src/engine/log.ts";
import { runNight } from "../../src/engine/loop.ts";
import { type StubEffect, createStubCrew, stubItem, stubItemId } from "../../src/engine/stubs.ts";

const freshStateDir = (): string => mkdtempSync(join(tmpdir(), "nj-"));

/** The stub effects file: one JSON line per step start and end, plus one per undo. */
const effectsOf = (path: string): StubEffect[] =>
  existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line) => JSON.parse(line) as StubEffect)
    : [];

const boardOf = (stateDir: string): Board => {
  const board = loadBoard(stateDir);
  assert.ok(board !== undefined, "the board must exist after a run");
  return board;
};

const itemOn = (board: Board, id: string): Item => {
  const item = board.items.find((candidate) => candidate.id === id);
  assert.ok(item !== undefined, `no item ${id} on the board`);
  return item;
};

const eventsOfKind = (events: LogEvent[], kind: string): LogEvent[] =>
  events.filter((event) => event.kind === kind);

test("a clean run merges every fix item with a commit and reports the report items", async () => {
  const stateDir = freshStateDir();
  const effectsFile = join(stateDir, "effects.jsonl");
  const fixIds = [stubItemId(1), stubItemId(2), stubItemId(3)];
  const reportIds = ["todo-note:stub/notes-1.py:1", "todo-note:stub/notes-2.py:2"];

  const result = await runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({ items: 3, reportItems: 2, effectsFile }),
    heartbeatMs: 60000
  });

  assert.equal(result.stoppedBy, "queue-empty");
  assert.equal(result.counts.merged, 3);
  assert.equal(result.counts.reported, 2);
  assert.equal(result.counts.queued, 0);

  const board = boardOf(stateDir);
  assert.equal(board.currentItemId, undefined, "no item is left in flight");
  for (const id of fixIds) {
    const item = itemOn(board, id);
    assert.equal(item.status, "merged", id);
    assert.match(item.commit ?? "", /^stub-[0-9a-f]{7}$/, `${id} carries its merge commit`);
  }
  for (const id of reportIds) {
    assert.equal(itemOn(board, id).status, "reported", id);
  }

  const events = readLog(stateDir);
  for (const id of fixIds) {
    assert.equal(
      events.filter((event) => event.kind === "item.merged" && event.itemId === id).length,
      1,
      `exactly one item.merged for ${id}`
    );
  }
  assert.equal(eventsOfKind(events, "run.finished").length, 1);

  assert.equal(existsSync(join(stateDir, "checkpoint.json")), false, "no checkpoint is left after a finished item");
});

test("a doubted item is skipped without a remove or an undo, and the rest still merge", async () => {
  const stateDir = freshStateDir();
  const effectsFile = join(stateDir, "effects.jsonl");
  const doubtedId = stubItemId(2);

  await runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({ items: 3, reportItems: 0, failAt: { [doubtedId]: "doubted" }, effectsFile }),
    heartbeatMs: 60000
  });

  const board = boardOf(stateDir);
  const doubted = itemOn(board, doubtedId);
  assert.equal(doubted.status, "skipped");
  assert.ok(typeof doubted.reason === "string" && doubted.reason.length > 0, "the skip records a reason");

  // The workflow stops at the first failed check: found, allowed, doubted, and nothing later.
  const effects = effectsOf(effectsFile).filter((effect) => effect.itemId === doubtedId);
  assert.deepEqual(
    effects.map((effect) => effect.step),
    ["found", "found", "allowed", "allowed", "doubted", "doubted"]
  );

  const events = readLog(stateDir);
  const skipped = eventsOfKind(events, "item.skipped").filter((event) => event.itemId === doubtedId);
  assert.equal(skipped.length, 1);
  assert.equal(skipped[0]?.data?.step, "doubted");

  for (const id of [stubItemId(1), stubItemId(3)]) {
    assert.equal(itemOn(board, id).status, "merged", id);
  }
});

test("a proven failure undoes the item once and the items after it still merge", async () => {
  const stateDir = freshStateDir();
  const effectsFile = join(stateDir, "effects.jsonl");
  const provenId = stubItemId(2);

  await runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({ items: 3, reportItems: 0, failAt: { [provenId]: "proven" }, effectsFile }),
    heartbeatMs: 60000
  });

  const board = boardOf(stateDir);
  const proven = itemOn(board, provenId);
  assert.equal(proven.status, "undone");
  assert.ok(typeof proven.reason === "string" && proven.reason.length > 0, "the undo records a reason");

  const undoEffects = effectsOf(effectsFile).filter(
    (effect) => effect.itemId === provenId && effect.step === "undo"
  );
  assert.equal(undoEffects.length, 1, "the target change is undone exactly once");

  const events = readLog(stateDir);
  const undone = eventsOfKind(events, "item.undone").filter((event) => event.itemId === provenId);
  assert.equal(undone.length, 1);
  assert.equal(undone[0]?.data?.step, "proven");

  for (const id of [stubItemId(1), stubItemId(3)]) {
    assert.equal(itemOn(board, id).status, "merged", id);
  }
});

test("a check that throws is treated as a failure and the item is skipped", async () => {
  const stateDir = freshStateDir();
  const effectsFile = join(stateDir, "effects.jsonl");
  const silentId = stubItemId(3);

  await runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({ items: 3, reportItems: 0, throwAt: { [silentId]: "found" }, effectsFile }),
    heartbeatMs: 60000
  });

  const silent = itemOn(boardOf(stateDir), silentId);
  assert.equal(silent.status, "skipped");
  assert.ok(silent.reason?.includes("check threw"), `reason was: ${silent.reason ?? "(none)"}`);
});

test("a merge that throws leaves the item undone without a commit", async () => {
  const stateDir = freshStateDir();
  const effectsFile = join(stateDir, "effects.jsonl");
  const mergeId = stubItemId(2);

  await runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({ items: 3, reportItems: 0, failAt: { [mergeId]: "merge" }, effectsFile }),
    heartbeatMs: 60000
  });

  const merged = itemOn(boardOf(stateDir), mergeId);
  assert.equal(merged.status, "undone");
  assert.equal(merged.commit, undefined, "a failed merge leaves no commit on the item");
});

test("a rescan queues a newly revealed item, which is then merged itself", async () => {
  const stateDir = freshStateDir();
  const effectsFile = join(stateDir, "effects.jsonl");
  const firstId = stubItemId(1);
  const revealed = stubItem(11);   // a new chore in the file the first merge touched

  await runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({
      items: 3,
      reportItems: 0,
      effectsFile,
      rescanItems: { "stub/file-1.py": [revealed] }
    }),
    heartbeatMs: 60000
  });

  const board = boardOf(stateDir);
  const item = itemOn(board, revealed.id);
  assert.equal(item.status, "merged", "the revealed item is fixed in the same run");
  assert.equal(item.spawnedBy, firstId);
  assert.match(item.commit ?? "", /^stub-[0-9a-f]{7}$/);

  const planChanged = eventsOfKind(readLog(stateDir), "plan.changed");
  assert.equal(planChanged.length, 1);
  assert.equal(planChanged[0]?.itemId, firstId);
  assert.deepEqual(planChanged[0]?.data?.added, [revealed.id]);
});

test("a planner is created once and its picks decide the order of the merges", async () => {
  const stateDir = freshStateDir();
  let created = 0;

  await runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({ items: 3, reportItems: 0 }),
    heartbeatMs: 60000,
    planner: () => {
      created += 1;
      return (board) => board.items.filter((item) => item.status === "queued").at(-1);
    }
  });

  assert.equal(created, 1);
  assert.deepEqual(
    eventsOfKind(readLog(stateDir), "item.merged").map((event) => event.itemId),
    [stubItemId(3), stubItemId(2), stubItemId(1)]
  );
});

test("a baseline is logged once, right after board.created, and not again on a resume", async () => {
  const stateDir = freshStateDir();
  let calls = 0;
  const crew = {
    ...createStubCrew({ items: 2, reportItems: 0 }),
    baseline: async () => {
      calls += 1;
      return { bugs: "0", ncloc: "1200" };
    }
  };

  await runNight({ stateDir, targetRoot: stateDir, crew, heartbeatMs: 60000, maxItems: 1 });
  await runNight({ stateDir, targetRoot: stateDir, crew, heartbeatMs: 60000 });

  assert.equal(calls, 1);
  const events = readLog(stateDir);
  const baselines = eventsOfKind(events, "run.baseline");
  assert.equal(baselines.length, 1);
  assert.deepEqual(baselines[0]?.data, { bugs: "0", ncloc: "1200" });
  const kinds = events.map((event) => event.kind);
  assert.equal(kinds.indexOf("run.baseline"), kinds.indexOf("board.created") + 1);
});

test("a baseline that throws is logged and every item still finishes", async () => {
  const stateDir = freshStateDir();
  const crew = {
    ...createStubCrew({ items: 2, reportItems: 0 }),
    baseline: async (): Promise<Record<string, string>> => {
      throw new Error("sonar is down");
    }
  };

  const result = await runNight({ stateDir, targetRoot: stateDir, crew, heartbeatMs: 60000 });

  assert.equal(result.stoppedBy, "queue-empty");
  assert.equal(result.counts.merged, 2);
  const events = readLog(stateDir);
  assert.equal(eventsOfKind(events, "run.baseline").length, 0);
  const failed = eventsOfKind(events, "baseline.failed");
  assert.equal(failed.length, 1);
  assert.deepEqual(failed[0]?.data, { error: "sonar is down" });
});

test("maxItems stops the run, and a second run on the same state directory finishes the rest", async () => {
  const stateDir = freshStateDir();
  const effectsFile = join(stateDir, "effects.jsonl");
  const allIds = [1, 2, 3, 4].map(stubItemId);

  const first = await runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({ items: 4, reportItems: 0, effectsFile }),
    heartbeatMs: 60000,
    maxItems: 2
  });
  assert.equal(first.stoppedBy, "max-items");
  assert.equal(first.counts.merged, 2);

  const afterFirst = boardOf(stateDir);
  assert.equal(afterFirst.items.filter((item) => item.status === "merged").length, 2);
  assert.equal(afterFirst.items.filter((item) => item.status === "queued").length, 2);
  assert.equal(afterFirst.currentItemId, undefined, "the stop leaves no item in flight");

  // A new process on the same state directory: the board is picked up, not re-scouted, so the
  // empty stub crew would expose a re-scout by wiping the remaining items.
  const second = await runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({ items: 0, reportItems: 0, effectsFile }),
    heartbeatMs: 60000
  });
  assert.equal(second.stoppedBy, "queue-empty");
  assert.equal(second.counts.merged, 4);

  const board = boardOf(stateDir);
  for (const id of allIds) {
    assert.equal(itemOn(board, id).status, "merged", id);
  }

  const events = readLog(stateDir);
  for (const id of allIds) {
    assert.equal(
      events.filter((event) => event.kind === "item.merged" && event.itemId === id).length,
      1,
      `exactly one item.merged for ${id} across both runs`
    );
  }
  const effects = effectsOf(effectsFile);
  for (const id of allIds) {
    assert.equal(
      effects.filter((effect) => effect.itemId === id && effect.step === "merge" && effect.phase === "end").length,
      1,
      `exactly one finished merge for ${id} across both runs`
    );
  }

  const starts = eventsOfKind(events, "process.started");
  assert.equal(starts.length, 2);
  assert.equal(starts[0]?.data?.resumed, false);
  assert.equal(starts[1]?.data?.resumed, true);
});
