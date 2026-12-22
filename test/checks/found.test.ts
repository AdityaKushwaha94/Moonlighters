import assert from "node:assert/strict";
import { test } from "node:test";
import { foundCheck } from "../../src/checks/found.ts";
import type { Item, RunContext, Scout } from "../../src/contracts.ts";

const ctx: RunContext = { targetRoot: "/target", stateDir: "/state", log: () => {} };
const item: Item = {
  id: "unused-code:mealie/a.py:5", chore: "unused-code", mode: "fix", file: "mealie/a.py", startLine: 5, endLine: 5,
  source: { tool: "vulture" }, status: "queued", attempts: 0, checks: [], updatedAt: "2026-12-22T00:00:00.000Z"
};
const fake = (...items: Item[]): Scout => ({ chore: "unused-code", find: async () => items });

test("passes when the same item is still reported", async () => {
  assert.equal((await foundCheck([fake(item)]).run(item, ctx)).pass, true);
});

test("fails when the lines have shifted", async () => {
  const shifted = { ...item, startLine: 4, endLine: 4 };

  assert.equal((await foundCheck([fake(shifted)]).run(item, ctx)).pass, false);
});

test("fails, without throwing, when the scout errors or is missing", async () => {
  const broken: Scout = { chore: "unused-code", find: async () => { throw new Error("boom"); } };

  assert.match((await foundCheck([broken]).run(item, ctx)).detail, /boom/);
  assert.equal((await foundCheck([]).run(item, ctx)).pass, false);
});
