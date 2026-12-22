import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedCheck } from "../../src/checks/allowed.ts";
import type { Item, RunContext } from "../../src/contracts.ts";

const ctx: RunContext = { targetRoot: "/target", stateDir: "/state", log: () => {} };
const item = (file: string, over: Partial<Item> = {}): Item => ({
  id: `unused-code:${file}:1`, chore: "unused-code", mode: "fix", file, startLine: 1, endLine: 1,
  source: { tool: "vulture" }, status: "queued", attempts: 0, checks: [], updatedAt: "2026-12-22T00:00:00.000Z", ...over
});

const blocked: [string, string][] = [
  ["mealie/core/Auth/provider.py", "auth"],
  ["mealie/routes/login.py", "login"],
  ["mealie/core/security.py", "security"],
  ["mealie/services/payments.py", "payment"],
  ["mealie/services/migrations/cookn.py", "migration"],
  ["mealie/alembic/env.py", "alembic"],
  [".github/scripts/release.py", ".github"],
  [".semgrep/xss.py", ".semgrep"],
  ["dev/scripts/gen.py", "dev/"],
  ["tests/utils/helpers.py", "tests/"],
  ["mealie/test_thing.py", "test_*.py"],
  ["mealie/thing_test.py", "*_test.py"],
  ["mealie/conftest.py", "conftest.py"]
];

for (const [file, rule] of blocked) {
  test(`blocks ${file} by rule ${rule}`, async () => {
    const result = await allowedCheck.run(item(file), ctx);

    assert.equal(result.pass, false);
    assert.ok(result.detail.endsWith(`blocked rule ${rule}`), result.detail);
  });
}

test("passes an ordinary source file", async () => {
  assert.equal((await allowedCheck.run(item("mealie/services/devices/latest_tests.py"), ctx)).pass, true);
});

test("blocks report items and chores off the fix list", async () => {
  assert.equal((await allowedCheck.run(item("mealie/a.py", { mode: "report" }), ctx)).pass, false);
  assert.equal((await allowedCheck.run(item("mealie/a.py", { chore: "typecheck" }), ctx)).pass, false);
});

test("passes a lint item in an allowed path and blocks one in a blocked path", async () => {
  const lint = (file: string) => item(file, { chore: "lint", source: { tool: "ruff", rule: "RET505" } });
  assert.equal((await allowedCheck.run(lint("mealie/services/recipe.py"), ctx)).pass, true);
  const blockedResult = await allowedCheck.run(lint("mealie/core/security/hasher.py"), ctx);
  assert.equal(blockedResult.pass, false);
  assert.ok(blockedResult.detail.endsWith("blocked rule security"), blockedResult.detail);
});
