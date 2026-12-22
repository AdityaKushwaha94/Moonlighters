import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Board, CheckResult, Item } from "../../src/contracts.ts";
import {
  BoardStore,
  addItems,
  boardPath,
  counts,
  createBoard,
  isFinal,
  loadBoard,
  recordCheck,
  saveBoard,
  setCurrentItem,
  updateItem
} from "../../src/engine/board.ts";
import { stubItem, stubItemId } from "../../src/engine/stubs.ts";

const freshStateDir = (): string => mkdtempSync(join(tmpdir(), "nj-"));

const at = (iso: string) => () => new Date(iso);

const aBoard = (items: Item[] = [stubItem(1)]): Board => ({
  version: 1,
  runId: "run-board",
  target: { path: "/tmp/target", baseCommit: "base0001" },
  items,
  importMap: {}
});

const makeCheck = (name: CheckResult["check"], pass = true): CheckResult => ({
  check: name,
  pass,
  detail: `stub ${name}`,
  at: "2026-12-22T00:00:00.000Z"
});

test("saveBoard then loadBoard round-trips the board", () => {
  const stateDir = freshStateDir();
  const board = createBoard({
    runId: "run-roundtrip",
    targetPath: "/tmp/target",
    baseCommit: "abc1234",
    items: [stubItem(1), stubItem(2, { status: "merged", commit: "deadbee" })],
    importMap: { "stub/file-1.py": ["stub/other.py"] }
  });

  saveBoard(stateDir, board);
  const loaded = loadBoard(stateDir);

  assert.deepEqual(loaded, board);
});

test("loadBoard on an empty directory returns undefined", () => {
  const stateDir = freshStateDir();
  assert.equal(loadBoard(stateDir), undefined);
  assert.equal(existsSync(boardPath(stateDir)), false);
});

test("a leftover board.json.tmp containing garbage does not affect loadBoard", () => {
  const stateDir = freshStateDir();
  // A crash mid-write can leave a garbage temp file behind; the next save overwrites it.
  writeFileSync(`${boardPath(stateDir)}.tmp`, "not json at all {{{");
  const board = aBoard();

  saveBoard(stateDir, board);

  assert.deepEqual(loadBoard(stateDir), board);
  // And a garbage tmp with no board.json is still just "no board".
  const otherDir = freshStateDir();
  writeFileSync(`${boardPath(otherDir)}.tmp`, "\u0000garbage");
  assert.equal(loadBoard(otherDir), undefined);
});

test("a file that is not a version 1 board throws", () => {
  const stateDir = freshStateDir();
  const notVersion1: Record<string, unknown> = { ...aBoard(), version: 2 };
  writeFileSync(boardPath(stateDir), `${JSON.stringify(notVersion1)}\n`);

  assert.throws(() => loadBoard(stateDir), /is not a version 1 board/);

  const noItems: Record<string, unknown> = { version: 1, runId: "run-x" };
  const otherDir = freshStateDir();
  writeFileSync(boardPath(otherDir), `${JSON.stringify(noItems)}\n`);
  assert.throws(() => loadBoard(otherDir), /is not a version 1 board/);
});

test("a board file that is not JSON throws", () => {
  const stateDir = freshStateDir();
  writeFileSync(boardPath(stateDir), "{not json");

  assert.throws(() => loadBoard(stateDir), /is not valid JSON/);
});

test("updateItem returns a new board, does not mutate its input, and sets updatedAt from the clock", () => {
  const board = aBoard([stubItem(1), stubItem(2)]);
  const before = JSON.parse(JSON.stringify(board)) as Board;

  const next = updateItem(board, stubItemId(1), { status: "in_progress", attempts: 1 }, at("2026-12-22T01:02:03.000Z"));

  assert.notEqual(next, board);
  assert.deepEqual(board, before, "the input board is unchanged");
  const updated = next.items.find((item) => item.id === stubItemId(1));
  assert.equal(updated?.status, "in_progress");
  assert.equal(updated?.attempts, 1);
  assert.equal(updated?.updatedAt, "2026-12-22T01:02:03.000Z");
  // The other item is carried over untouched.
  assert.deepEqual(next.items.find((item) => item.id === stubItemId(2)), board.items[1]);
});

test("updateItem on an unknown id throws", () => {
  const board = aBoard();
  assert.throws(() => updateItem(board, "nope:file.py:1", { status: "skipped" }), /No item nope:file.py:1/);
});

test("recordCheck twice with the same check name keeps one result and keeps the other checks", () => {
  const board = aBoard();

  const first = recordCheck(board, stubItemId(1), makeCheck("found", true), at("2026-12-22T00:00:01.000Z"));
  const second = recordCheck(first, stubItemId(1), makeCheck("allowed", true), at("2026-12-22T00:00:02.000Z"));
  // A resumed step reruns "allowed": the earlier result is replaced, not duplicated.
  const third = recordCheck(second, stubItemId(1), makeCheck("allowed", false), at("2026-12-22T00:00:03.000Z"));

  const checks = third.items[0]?.checks ?? [];
  assert.equal(checks.length, 2);
  assert.deepEqual(
    checks.map((result) => result.check),
    ["found", "allowed"]
  );
  assert.equal(checks[1]?.pass, false, "the rerun result replaces the earlier one");
  assert.deepEqual(board.items[0]?.checks, [], "the input board is unchanged");
});

test("addItems skips ids already on the board and returns the same board object when nothing is new", () => {
  const board = aBoard([stubItem(1), stubItem(2)]);

  const same = addItems(board, [stubItem(2, { status: "merged" }), stubItem(1)]);
  assert.equal(same, board, "nothing new means the same board object back");

  const grown = addItems(board, [stubItem(2), stubItem(3), stubItem(3), stubItem(4)]);
  assert.deepEqual(
    grown.items.map((item) => item.id),
    [stubItemId(1), stubItemId(2), stubItemId(3), stubItemId(4)]
  );
  // The known item keeps its own status; the duplicate id is added only once.
  assert.equal(grown.items.find((item) => item.id === stubItemId(2))?.status, "queued");
  assert.deepEqual(board.items.map((item) => item.id), [stubItemId(1), stubItemId(2)], "input unchanged");
});

test("counts tallies every status", () => {
  const items = [
    stubItem(1, { status: "queued" }),
    stubItem(2, { status: "queued" }),
    stubItem(3, { status: "in_progress" }),
    stubItem(4, { status: "merged" }),
    stubItem(5, { status: "undone" }),
    stubItem(6, { status: "skipped" }),
    stubItem(7, { status: "reported" })
  ];
  assert.deepEqual(counts(aBoard(items)), {
    queued: 2,
    in_progress: 1,
    merged: 1,
    undone: 1,
    skipped: 1,
    reported: 1
  });
  assert.deepEqual(counts(aBoard([])), {
    queued: 0,
    in_progress: 0,
    merged: 0,
    undone: 0,
    skipped: 0,
    reported: 0
  });
});

test("isFinal separates final statuses from open ones", () => {
  for (const status of ["merged", "undone", "skipped", "reported"] as const) assert.equal(isFinal(status), true);
  for (const status of ["queued", "in_progress"] as const) assert.equal(isFinal(status), false);
});

test("setCurrentItem sets and removes currentItemId", () => {
  const board = aBoard();

  const set = setCurrentItem(board, stubItemId(1));
  assert.equal(set.currentItemId, stubItemId(1));
  assert.equal("currentItemId" in set, true);

  const removed = setCurrentItem(set, undefined);
  assert.equal(removed.currentItemId, undefined);
  assert.equal("currentItemId" in removed, false, "removing drops the key, not just the value");
});

test("BoardStore.update persists to disk before returning", () => {
  const stateDir = freshStateDir();
  const store = new BoardStore(stateDir, aBoard());
  assert.deepEqual(loadBoard(stateDir), store.board, "the constructor saves the initial board");

  let seenOnDiskInsideChange: Board | undefined;
  const next = store.update((board) => {
    seenOnDiskInsideChange = loadBoard(stateDir);
    return updateItem(board, stubItemId(1), { status: "in_progress" }, at("2026-12-22T00:00:09.000Z"));
  });

  // During the change the disk still holds the previous board...
  assert.deepEqual(seenOnDiskInsideChange?.items[0]?.status, "queued");
  // ...and by the time update returns, the new board is already on disk and in memory.
  const onDisk = JSON.parse(readFileSync(boardPath(stateDir), "utf8")) as Board;
  assert.deepEqual(onDisk, next);
  assert.equal(onDisk.items[0]?.status, "in_progress");
  assert.equal(store.board, next);
  assert.equal(store.item(stubItemId(1)).status, "in_progress");
});
