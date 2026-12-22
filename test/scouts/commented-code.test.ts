import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Item } from "../../src/contracts.ts";
import { commentedCodeScout, dropMarkers } from "../../src/scouts/commented-code.ts";
import { config } from "../../src/scouts/config.ts";

const { markers } = config.commentedCode;

const item = (startLine: number, endLine = startLine): Item => ({
  id: `commented-code:a.py:${startLine}`, chore: "commented-code", mode: "fix", file: "a.py", startLine, endLine,
  source: { tool: "ruff", rule: "ERA001" }, status: "queued", attempts: 0, checks: [], updatedAt: new Date().toISOString()
});
const keeps = (lines: string[], patterns = markers) =>
  dropMarkers([item(1, lines.length)], (_file, line) => lines[line - 1] ?? "", patterns).length === 1;

test("an item on a code generator marker is dropped", () => {
  assert.equal(keeps(["# CODE_GEN_ID: X"]), false);
  assert.equal(keeps(["    # END: X"]), false);
});

test("an item on a semgrep annotation is dropped", () => {
  assert.equal(keeps(["# ruleid: some-rule"]), false);
  assert.equal(keeps(["# ok: some-rule"]), false);
});

test("an item on commented-out code is kept", () => {
  assert.equal(keeps(["# x = compute(y)"]), true);
});

test("a three-line item is dropped when only its middle line is a marker", () => {
  assert.equal(keeps(["# a = 1", "# fmt: off", "# b = 2"]), false);
});

test("an empty marker list keeps everything", () => {
  assert.equal(keeps(["# CODE_GEN_ID: X"], []), true);
});

test("find drops marker comments read from the target", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "commented-code-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "a.py"), "# CODE_GEN_ID: X\r\n\r\n# x = compute(y)\r\n");
  const hit = (row: number) => ({ filename: "a.py", message: "m", location: { row }, end_location: { row } });
  const command = config.commentedCode.command;
  after(() => { config.commentedCode.command = command; });
  config.commentedCode.command = [
    process.execPath, "-e", `process.stdout.write(${JSON.stringify(JSON.stringify([hit(1), hit(3)]))})`
  ];

  const items = await commentedCodeScout.find(root);

  assert.deepEqual(items.map((found) => found.startLine), [3]);
});
