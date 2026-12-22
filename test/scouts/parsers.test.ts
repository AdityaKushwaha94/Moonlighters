import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseRuffEra001 } from "../../src/scouts/commented-code.ts";
import { parseVulture } from "../../src/scouts/unused-code.ts";

const fixture = (name: string) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8");

test("the ruff fixture's 48 hits merge into 36 items with relative paths", () => {
  const json = fixture("ruff-era001.json");
  assert.equal((JSON.parse(json) as unknown[]).length, 48);

  const items = parseRuffEra001(json, "/target");

  assert.equal(items.length, 36);
  assert.equal(new Set(items.map((item) => item.id)).size, 36);
  assert.ok(items.every((item) => !item.file.startsWith("/")));
  assert.ok(items.every((item) => item.id === `commented-code:${item.file}:${item.startLine}`));
});

test("only consecutive rows of the same file merge", () => {
  const hit = (file: string, row: number) => ({
    filename: `/t/${file}`, message: "m", location: { row }, end_location: { row }
  });
  const items = parseRuffEra001(JSON.stringify([hit("a.py", 2), hit("a.py", 1), hit("a.py", 4), hit("b.py", 5)]), "/t");

  assert.deepEqual(items.map((item) => [item.file, item.startLine, item.endLine]), [
    ["a.py", 1, 2], ["a.py", 4, 4], ["b.py", 5, 5]
  ]);
});

test("the vulture fixture gives 418 items and no variables or attributes", () => {
  const items = parseVulture(fixture("vulture-min60.txt"));

  assert.equal(items.length, 418);
  assert.equal(new Set(items.map((item) => item.id)).size, 418);
  assert.ok(items.every((item) => ["function", "method", "class", "property"].includes(item.source.rule ?? "")));
  assert.ok(items.every((item) => !/unused (variable|attribute)/.test(item.source.message ?? "")));
  assert.ok(items.every((item) => item.symbol && item.startLine === item.endLine));
});

test("vulture items outside the source folder are dropped", () => {
  assert.deepEqual(parseVulture("tests/a.py:1: unused function 'f' (60% confidence)\n"), []);
});
