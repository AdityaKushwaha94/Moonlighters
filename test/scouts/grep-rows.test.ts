import assert from "node:assert/strict";
import { test } from "node:test";
import { parseGrepRows } from "../../src/scouts/grep-rows.ts";

test("parses two rows", () => {
  assert.deepEqual(parseGrepRows("a.py\x001\x00first\nb.py\x0020\x00second\n"), [
    { file: "a.py", line: 1, text: "first" },
    { file: "b.py", line: 20, text: "second" }
  ]);
});

test("keeps a colon in a path", () => {
  assert.deepEqual(parseGrepRows("a:b.py\x003\x00text\n"), [{ file: "a:b.py", line: 3, text: "text" }]);
});

test("keeps a colon in a text", () => {
  assert.deepEqual(parseGrepRows("a.py\x003\x00# TODO: later\n"), [{ file: "a.py", line: 3, text: "# TODO: later" }]);
});

test("returns nothing for empty output", () => {
  assert.deepEqual(parseGrepRows(""), []);
});

test("parses a last row with no final newline", () => {
  assert.deepEqual(parseGrepRows("a.py\x001\x00last"), [{ file: "a.py", line: 1, text: "last" }]);
});
