import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseSkippedTests, skippedTestsScout } from "../../src/scouts/skipped-tests.ts";

test("parseSkippedTests makes one report item per row", () => {
  const items = parseSkippedTests(
    'tests/test_a.py\x003\x00@pytest.mark.skip(reason="slow: later")\n' +
      'tests/test_b.py\x0012\x00    pytest.skip("no db")\n' +
      "tests/od:d/test_c.py\x007\x00@unittest.skip\n"
  );

  assert.deepEqual(items.map((item) => [item.id, item.file, item.startLine, item.endLine, item.source.message]), [
    ["skipped-test:tests/test_a.py:3", "tests/test_a.py", 3, 3, '@pytest.mark.skip(reason="slow: later")'],
    ["skipped-test:tests/test_b.py:12", "tests/test_b.py", 12, 12, 'pytest.skip("no db")'],
    ["skipped-test:tests/od:d/test_c.py:7", "tests/od:d/test_c.py", 7, 7, "@unittest.skip"]
  ]);
  for (const item of items) {
    assert.equal(item.chore, "skipped-test");
    assert.equal(item.mode, "report");
    assert.equal(item.source.tool, "git grep");
    assert.equal(item.source.rule, "pytest-skip");
    assert.equal(item.status, "queued");
    assert.equal(item.attempts, 0);
    assert.deepEqual(item.checks, []);
  }
});

test("parseSkippedTests gives no items for no output", () => {
  assert.deepEqual(parseSkippedTests(""), []);
});

test("the scout finds a skipped test in a git repository, and none is not an error", async (t) => {
  const repo = mkdtempSync(join(tmpdir(), "skipped-"));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo });
  git("init", "-q");

  assert.deepEqual(await skippedTestsScout.find(repo), []);

  writeFileSync(join(repo, "test_a.py"), "import pytest\n\n@pytest.mark.skip\ndef test_a():\n    pass\n");
  git("add", ".");

  assert.deepEqual((await skippedTestsScout.find(repo)).map((item) => item.id), ["skipped-test:test_a.py:3"]);
});
