import assert from "node:assert/strict";
import { test } from "node:test";
import type { Board, Item } from "../src/contracts.ts";

test("a board built against the contracts round-trips through JSON", () => {
  const item: Item = {
    id: "commented-code:mealie/app.py:12",
    chore: "commented-code",
    mode: "fix",
    file: "mealie/app.py",
    startLine: 12,
    endLine: 14,
    source: { tool: "ruff", rule: "ERA001" },
    status: "queued",
    attempts: 0,
    checks: [],
    updatedAt: "2026-12-22T00:00:00.000Z"
  };
  const board: Board = {
    version: 1,
    runId: "run-test",
    target: { path: "/tmp/target", baseCommit: "abc1234" },
    items: [item],
    importMap: { "mealie/app.py": [] }
  };

  const copy = JSON.parse(JSON.stringify(board)) as Board;

  assert.deepEqual(copy, board);
  assert.equal(copy.items[0]?.status, "queued");
});
