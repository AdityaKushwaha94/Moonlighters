import assert from "node:assert/strict";
import { test } from "node:test";
import { parseVulture, withRanges } from "../../src/scouts/unused-code.ts";

const item = (line: number, symbol: string, kind = "function", file = "mealie/a.py") =>
  parseVulture(`${file}:${line}: unused ${kind} '${symbol}' (60% confidence)\n`);

const range = (name: string, first: number, def: number, end: number) => ({ name, first, def, end });

const lines = (items: ReturnType<typeof parseVulture>) => items.map((found) => [found.id, found.startLine, found.endLine]);

test("a decorated function reported at its first decorator line ends at the end of the function", () => {
  const found = withRanges(item(3, "f"), { "mealie/a.py": [range("f", 3, 5, 9)] });

  assert.deepEqual(lines(found), [["unused-code:mealie/a.py:3", 3, 9]]);
});

test("a decorated function reported at its def line starts at the first decorator", () => {
  const found = withRanges(item(5, "f"), { "mealie/a.py": [range("f", 3, 5, 9)] });

  assert.deepEqual(lines(found), [["unused-code:mealie/a.py:5", 3, 9]]);
});

test("an undecorated function reported at its def line", () => {
  const found = withRanges(item(2, "f"), { "mealie/a.py": [range("f", 2, 2, 4)] });

  assert.deepEqual(lines(found), [["unused-code:mealie/a.py:2", 2, 4]]);
});

test("a method inside a class gets its own range", () => {
  const found = withRanges(item(2, "m", "method"), { "mealie/a.py": [range("C", 1, 1, 8), range("m", 2, 2, 3)] });

  assert.deepEqual(lines(found), [["unused-code:mealie/a.py:2", 2, 3]]);
});

test("two functions with the same name in one file are matched by line", () => {
  const ranges = { "mealie/a.py": [range("f", 1, 1, 2), range("f", 6, 7, 9)] };

  const found = withRanges([...item(6, "f"), ...item(1, "f")], ranges);

  assert.deepEqual(lines(found), [["unused-code:mealie/a.py:6", 6, 9], ["unused-code:mealie/a.py:1", 1, 2]]);
});

test("an item with no matching range is dropped", () => {
  const ranges = { "mealie/a.py": [range("g", 3, 3, 4), range("f", 10, 10, 11)] };

  assert.deepEqual(withRanges(item(3, "f"), ranges), []);
});

test("an item whose file is missing from the ranges is dropped", () => {
  assert.deepEqual(withRanges(item(3, "f"), { "mealie/b.py": [range("f", 3, 3, 4)] }), []);
});
