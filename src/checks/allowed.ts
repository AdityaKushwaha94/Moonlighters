import type { Check, ChoreId, Item } from "../contracts.ts";

const FIX_CHORES: ChoreId[] = ["commented-code", "unused-code", "sonar-finding", "lint"];

// Words block anywhere in the path: over-blocking ("author") is the safe mistake.
const BLOCKED: [rule: string, pattern: RegExp][] = [
  ...["auth", "login", "security", "payment", "migration", "alembic"].map(
    (word): [string, RegExp] => [word, new RegExp(word, "i")]
  ),
  [".github", /(^|\/)\.github(\/|$)/i],
  [".semgrep", /(^|\/)\.semgrep(\/|$)/i],
  ["dev/", /(^|\/)dev\//i],
  ["tests/", /(^|\/)tests\//i],
  ["test_*.py", /(^|\/)test_[^/]*\.py$/i],
  ["*_test.py", /_test\.py$/i],
  ["conftest.py", /(^|\/)conftest\.py$/i]
];

function blockedBy(item: Item): string | undefined {
  if (item.mode !== "fix") return `mode is ${item.mode}, not fix`;
  if (!FIX_CHORES.includes(item.chore)) return `chore ${item.chore} is not on the fix list`;
  const hit = BLOCKED.find(([, pattern]) => pattern.test(item.file));
  return hit && `${item.file} matches blocked rule ${hit[0]}`;
}

/** Check 2: the chore is on the fix list and the file is not off limits. */
export const allowedCheck: Check = {
  name: "allowed",
  async run(item) {
    const reason = blockedBy(item);
    return {
      check: "allowed",
      pass: !reason,
      detail: reason ?? `${item.chore} in ${item.file} is allowed`,
      at: new Date().toISOString()
    };
  }
};
