import assert from "node:assert/strict";
import { test } from "node:test";
import { config } from "../../src/scouts/config.ts";
import { parseRuffLint } from "../../src/scouts/lint.ts";

const root = "/made/up/root";
const hit = (code: string | null, file: string, row: number, endRow = row) => ({
  code, filename: `${root}/${file}`, message: `msg ${code}`, location: { row }, end_location: { row: endRow }
});

test("hits in different files become relative lint items", () => {
  const items = parseRuffLint(JSON.stringify([hit("SIM102", "mealie/b.py", 7, 9), hit("RET504", "mealie/a.py", 3)]), root);

  assert.deepEqual(items.map((item) => [item.id, item.file, item.chore, item.mode]), [
    ["lint:mealie/a.py:3", "mealie/a.py", "lint", "fix"],
    ["lint:mealie/b.py:7", "mealie/b.py", "lint", "fix"]
  ]);
  assert.deepEqual(items[1]?.source, { tool: "ruff", rule: "SIM102", message: "msg SIM102" });
  assert.deepEqual([items[1]?.startLine, items[1]?.endLine, items[1]?.status, items[1]?.attempts], [7, 9, "queued", 0]);
});

test("two hits on one row give one item, the code that sorts first", () => {
  const items = parseRuffLint(JSON.stringify([hit("SIM108", "a.py", 4), hit("RET504", "a.py", 4)]), root);

  assert.equal(items.length, 1);
  assert.equal(items[0]?.source.rule, "RET504");
});

test("a null code and a code outside the rules are dropped", () => {
  const items = parseRuffLint(JSON.stringify([hit(null, "a.py", 1), hit("E501", "a.py", 2), hit("PIE790", "a.py", 3)]), root);

  assert.deepEqual(items.map((item) => item.id), ["lint:a.py:3"]);
});

test("endLine is never smaller than startLine", () => {
  const items = parseRuffLint(JSON.stringify([hit("RET505", "a.py", 10, 8)]), root);

  assert.equal(items[0]?.startLine, 10);
  assert.equal(items[0]?.endLine, 10);
});

test("items are ordered by file, then row", () => {
  const items = parseRuffLint(
    JSON.stringify([hit("RET505", "b.py", 1), hit("RET505", "a.py", 20), hit("RET505", "a.py", 3)]), root
  );

  assert.deepEqual(items.map((item) => item.id), ["lint:a.py:3", "lint:a.py:20", "lint:b.py:1"]);
});

test("the command takes {rules} and {source}, and every rule is a non-empty string", () => {
  assert.ok(config.lint.command.includes("{rules}"));
  assert.ok(config.lint.command.includes("{source}"));
  assert.ok(config.lint.rules.length > 0);
  for (const rule of config.lint.rules) assert.ok(typeof rule === "string" && rule.length > 0);
});
