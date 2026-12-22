// Tests for the fixed candidate order in src/engine/order.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { queuedInFixedOrder, nextInFixedOrder } from "../../src/engine/order.ts";
import type { Board, Item } from "../../src/contracts.ts";

const makeItem = (overrides: Partial<Item> & Pick<Item, "id" | "chore" | "file" | "startLine">): Item => ({
  mode: "fix",
  endLine: overrides.startLine,
  source: { tool: "test" },
  status: "queued",
  attempts: 0,
  checks: [],
  updatedAt: "2026-12-01T00:00:00.000Z",
  ...overrides,
});

const makeBoard = (items: Item[], importMap: Board["importMap"] = {}): Board => ({
  version: 1,
  runId: "run-test",
  target: { path: "/tmp/target", baseCommit: "0".repeat(40) },
  items,
  importMap,
});

test("chore priority: commented-code before unused-code before sonar-finding", () => {
  const board = makeBoard([
    makeItem({ id: "sonar-finding:a.py:10", chore: "sonar-finding", file: "a.py", startLine: 10 }),
    makeItem({ id: "unused-code:a.py:10", chore: "unused-code", file: "a.py", startLine: 10 }),
    makeItem({ id: "commented-code:a.py:10", chore: "commented-code", file: "a.py", startLine: 10 }),
  ]);
  assert.deepEqual(queuedInFixedOrder(board).map((i) => i.chore), [
    "commented-code",
    "unused-code",
    "sonar-finding",
  ]);
});

test("fewer importers in board.importMap come first within a chore", () => {
  const board = makeBoard(
    [
      makeItem({ id: "unused-code:many.py:1", chore: "unused-code", file: "many.py", startLine: 1 }),
      makeItem({ id: "unused-code:none.py:1", chore: "unused-code", file: "none.py", startLine: 1 }),
      makeItem({ id: "unused-code:few.py:1", chore: "unused-code", file: "few.py", startLine: 1 }),
    ],
    { "many.py": ["a.py", "b.py", "c.py"], "few.py": ["a.py"] }
  );
  assert.deepEqual(queuedInFixedOrder(board).map((i) => i.file), ["none.py", "few.py", "many.py"]);
});

test("ties break by file name, then start line", () => {
  const board = makeBoard(
    [
      makeItem({ id: "unused-code:b.py:5", chore: "unused-code", file: "b.py", startLine: 5 }),
      makeItem({ id: "unused-code:a.py:40", chore: "unused-code", file: "a.py", startLine: 40 }),
      makeItem({ id: "unused-code:a.py:10", chore: "unused-code", file: "a.py", startLine: 10 }),
    ],
    { "a.py": ["x.py"], "b.py": ["x.py"] }
  );
  assert.deepEqual(
    queuedInFixedOrder(board).map((i) => `${i.file}:${i.startLine}`),
    ["a.py:10", "a.py:40", "b.py:5"]
  );
});

test("report-mode items are never returned", () => {
  const board = makeBoard([
    makeItem({ id: "todo-note:a.py:1", chore: "todo-note", file: "a.py", startLine: 1, mode: "report" }),
    makeItem({ id: "unused-code:a.py:2", chore: "unused-code", file: "a.py", startLine: 2 }),
  ]);
  const result = queuedInFixedOrder(board);
  assert.equal(result.length, 1);
  assert.equal(result[0]?.id, "unused-code:a.py:2");
  assert.equal(nextInFixedOrder(board)?.id, "unused-code:a.py:2");
});

test("items that are not queued are never returned", () => {
  const statuses = ["in_progress", "merged", "undone", "skipped", "reported"] as const;
  const board = makeBoard([
    ...statuses.map((status, i) =>
      makeItem({ id: `unused-code:f${i}.py:1`, chore: "unused-code", file: `f${i}.py`, startLine: 1, status })
    ),
  ]);
  assert.deepEqual(queuedInFixedOrder(board), []);
});

test("nextInFixedOrder returns undefined for a board with nothing queued", () => {
  const board = makeBoard([]);
  assert.equal(nextInFixedOrder(board), undefined);
});
