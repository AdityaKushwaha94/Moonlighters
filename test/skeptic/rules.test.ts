import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "../../src/contracts.ts";
import { stubItem } from "../../src/engine/stubs.ts";
import { blockReason, definitionLines, type Evidence, type TextHit } from "../../src/skeptic/rules.ts";

const FILE = "mealie/services/helpers.py";

const item = (symbol: string | undefined, startLine: number, endLine: number, over: Partial<Item> = {}): Item =>
  stubItem(1, { chore: "unused-code", symbol, file: FILE, startLine, endLine, ...over });

// By default the name search found the definition itself, as a working search always does.
const ownHit = (it: Item): TextHit => ({ file: it.file, line: it.startLine, text: it.symbol ?? "" });

const evidence = (it: Item, source: string, hits: TextHit[] = [ownHit(it)]): Evidence => ({
  item: it, fileLines: source.split("\n"), hits
});

const selfHit = (line: number, symbol: string): TextHit => ({ file: FILE, line, text: `def ${symbol}():` });

const helper = [
  "import os",
  "",
  "",
  "def unused_helper():",
  "    return os.getcwd()",
  "",
  "",
  "def used():",
  "    return 1"
].join("\n");

test("a plain unused helper with only its own definition hit is not blocked", () => {
  assert.equal(blockReason(evidence(item("unused_helper", 4, 5), helper, [selfHit(4, "unused_helper")])), undefined);
});

test("rule 1 blocks a missing symbol", () => {
  assert.equal(blockReason(evidence(item(undefined, 4, 5), helper)), "missing evidence: symbol");
  assert.equal(blockReason(evidence(item("", 4, 5), helper)), "missing evidence: symbol");
});

test("rule 1 blocks empty file lines", () => {
  const reason = blockReason({ item: item("unused_helper", 4, 5), fileLines: [], hits: [] });
  assert.equal(reason, "missing evidence: file lines");
});

const invalidRanges: [number, number][] = [[0, 2], [5, 4], [4, 10], [1.5, 3]];
for (const [startLine, endLine] of invalidRanges) {
  test(`rule 1 blocks the invalid range ${startLine}..${endLine}`, () => {
    const reason = blockReason(evidence(item("unused_helper", startLine, endLine), helper));
    assert.match(reason ?? "", /^missing evidence: /);
  });
}

const searchFailed = "missing evidence: the name search did not find the definition";

test("rule 1 blocks empty hits: the name search failed", () => {
  assert.equal(blockReason(evidence(item("unused_helper", 4, 5), helper, [])), searchFailed);
});

test("rule 1 blocks hits only in other files, before rule 5", () => {
  const hits = [{ file: "mealie/routes/a.py", line: 12, text: "unused_helper()" }, { file: FILE, line: 9, text: "unused_helper()" }];
  assert.equal(blockReason(evidence(item("unused_helper", 4, 5), helper, hits)), searchFailed);
});

test("never throws on malformed evidence", () => {
  const it = item("unused_helper", 4, 5);
  const broken = { item: it, fileLines: [1, 2, 3, 4, 5] as unknown as string[], hits: [ownHit(it)] };
  assert.match(blockReason(broken) ?? "", /^missing evidence: /);
});

test("rule 2 blocks a dunder", () => {
  const source = "class A:\n    def __repr__(self):\n        return 'A'";
  assert.equal(blockReason(evidence(item("__repr__", 2, 3), source)), "rule dunder: __repr__ is a special method");
});

test("rule 2 does not treat a bare double underscore as a dunder", () => {
  const source = "def ____():\n    pass";
  assert.equal(blockReason(evidence(item("____", 1, 2), source)), undefined);
});

test("rule order: a dunder that is also referenced reports dunder", () => {
  const source = "class A:\n    def __eq__(self, other):\n        return True";
  const it = item("__eq__", 2, 3);
  const hits = [ownHit(it), { file: "mealie/other.py", line: 7, text: "a.__eq__(b)" }];
  assert.match(blockReason(evidence(it, source, hits)) ?? "", /^rule dunder: /);
});

test("rule 3 blocks anything in an __init__.py", () => {
  const it = item("unused_helper", 4, 5, { file: "mealie/services/__init__.py" });
  assert.equal(blockReason(evidence(it, helper)), "rule export: unused_helper is exported from mealie/services/__init__.py");
});

test("rule 3 blocks a symbol named in __all__", () => {
  for (const quote of ['"', "'"]) {
    const source = `__all__ = [${quote}unused_helper${quote}]\n${helper}`;
    assert.match(blockReason(evidence(item("unused_helper", 5, 6), source)) ?? "", /^rule export: /);
  }
});

test("rule 3 does not block when __all__ does not name the symbol", () => {
  const source = `__all__ = ["used"]\n${helper}`;
  assert.equal(blockReason(evidence(item("unused_helper", 5, 6), source)), undefined);
});

test("rule 4 blocks a decorator inside the range", () => {
  const source = "@app.task\ndef job():\n    pass";
  assert.equal(blockReason(evidence(item("job", 1, 3), source)), "rule decorator: job is registered by @app.task");
});

test("rule 4 blocks a decorator just above the range, past blank lines", () => {
  const source = "    @validator('name')\n\n    def check(cls, v):\n        return v";
  assert.equal(blockReason(evidence(item("check", 3, 4), source)), "rule decorator: check is registered by @validator('name')");
});

test("rule 4 blocks a decorator call spread over several lines", () => {
  const source = [
    "router = APIRouter()",
    "",
    "@router.get(",
    "    \"/x\",",
    ")",
    "def get_x():",
    "    return 1"
  ].join("\n");
  assert.equal(blockReason(evidence(item("get_x", 6, 7), source)), "rule decorator: get_x is registered by @router.get(");
});

test("rule 4 does not look past an earlier definition", () => {
  const source = [
    "@cache",
    "def first():",
    "    return call(1,",
    "                2)",
    "def second():",
    "    return 2"
  ].join("\n");
  assert.equal(blockReason(evidence(item("second", 5, 6), source)), undefined);
});

test("rule 5 blocks the first hit outside the definition", () => {
  const hits = [selfHit(4, "unused_helper"), { file: "mealie/routes/a.py", line: 12, text: "unused_helper()" }];
  assert.equal(
    blockReason(evidence(item("unused_helper", 4, 5), helper, hits)),
    "rule reference: unused_helper appears at mealie/routes/a.py:12"
  );
});

test("rule 5 counts a hit in the same file but outside the range", () => {
  const hits = [selfHit(4, "unused_helper"), { file: FILE, line: 9, text: "unused_helper()" }];
  assert.equal(blockReason(evidence(item("unused_helper", 4, 5), helper, hits)), `rule reference: unused_helper appears at ${FILE}:9`);
});

test("rule 5 ignores hits inside the definition, also on its last line", () => {
  const hits = [selfHit(4, "unused_helper"), { file: FILE, line: 5, text: "unused_helper" }];
  assert.equal(blockReason(evidence(item("unused_helper", 4, 5), helper, hits)), undefined);
});

test("every reason is cut to 300 characters", () => {
  const symbol = `f${"x".repeat(400)}`;
  const source = `def ${symbol}():\n    pass`;
  const it = item(symbol, 1, 2);
  const hits = [ownHit(it), { file: "other.py", line: 1, text: symbol }];
  assert.equal(blockReason(evidence(it, source, hits))?.length, 300);
});

test("definitionLines returns the definition's own lines", () => {
  assert.deepEqual(definitionLines(evidence(item("unused_helper", 4, 5), helper)), ["def unused_helper():", "    return os.getcwd()"]);
});

test("definitionLines returns [] for an invalid range", () => {
  assert.deepEqual(definitionLines(evidence(item("unused_helper", 0, 5), helper)), []);
  assert.deepEqual(definitionLines(evidence(item("unused_helper", 6, 5), helper)), []);
  assert.deepEqual(definitionLines(evidence(item("unused_helper", 4, 99), helper)), []);
});
