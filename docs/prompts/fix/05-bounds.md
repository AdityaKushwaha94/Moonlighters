# Fix task 05: check 4, in-bounds

Read `AGENTS.md` ("The six checks", "The target, learned the hard way") and `src/contracts.ts`.
Do not read `node_modules`. Write only `src/checks/bounds.ts` and `test/checks/bounds.test.ts`.
Imports of our files use the `.ts` extension, types with `import type`. No enums, no parameter
properties, no new dependencies. `noUncheckedIndexedAccess` is on.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

After Tirion has edited the target, this check reads what actually changed and passes only if the
change stayed inside the item's limits. It trusts nothing Tirion said.

```ts
export interface BoundsInput { item: Item; status: string; diff: string }
export interface BoundsLimits { maxDeletedLines: number }
export function checkBounds(input: BoundsInput, limits: BoundsLimits): { pass: boolean; detail: string };

export interface BoundsDeps { changes(): Promise<{ status: string; diff: string }>; limits: BoundsLimits }
export function boundsCheck(deps: BoundsDeps): Check;      // name "in-bounds"
```

`status` is the output of `git status --porcelain=v1 --untracked-files=all`. `diff` is the output
of `git diff --no-color -U0 HEAD`. `checkBounds` is pure. The first rule that fails decides, and
`detail` says which one and where.

1. `status` is empty: fail, "nothing changed".
2. `status` must name exactly one path, equal to `item.file`, as modified (the two status
   characters are ` M`, `M ` or `MM`). Any other path, an untracked file (`??`), an added, deleted
   or renamed file: fail, naming the path.
3. `item.file` is a test file: fail. Test files match `(^|/)tests?/`, `(^|/)test_[^/]*\.py$`,
   `_test\.py$` or `(^|/)conftest\.py$`.
4. Read the hunks. A header is `@@ -<oldStart>[,<oldCount>] +<newStart>[,<newCount>] @@`; a
   missing count is 1. Lines starting with `-` (not `---`) are removed lines, numbered from
   `oldStart` upward. Lines starting with `+` (not `+++`) are added lines.
5. For the chores `commented-code` and `unused-code`, which only delete:
   - any added line: fail, "a line was added".
   - the allowed range is `item.startLine` to `item.endLine` for `commented-code`, and
     `item.startLine` to `item.startLine + maxDeletedLines - 1` for `unused-code` (the scout knows
     where an unused symbol starts, not where it ends).
   - a removed line that is blank (only spaces) may sit up to 3 lines outside the range: the
     formatter trims blank lines around a deleted block.
   - every other removed line must be inside the range, else fail with its line number.
   - for `commented-code`, every removed line that is not blank must start with `#` after
     trimming, else fail: "line <n> is not a comment".
   - no removed line that is not blank: fail, "nothing was removed inside the flagged lines".
   - more than `maxDeletedLines` removed lines: fail.
6. For every other chore: fail if added plus removed lines exceed `maxDeletedLines`.
7. Otherwise pass. `detail`: `removed <n> lines in <file>:<first>-<last>`.

`boundsCheck(deps).run(item)` calls `deps.changes()` (already bound to the target) and returns a
`CheckResult` with `check: "in-bounds"`, the result of `checkBounds`, and `at` as an ISO time.

## Tests

Build the diffs as strings in the test. Item: `commented-code`, `mealie/a.py`, lines 10 to 12.

- Removing lines 10 to 12, all comments: pass.
- The same plus a removed blank line 13: pass. A removed blank line 20: fail.
- A removed line 14 holding code: fail. A removed line 11 that is not a comment: fail.
- One added line: fail. An untracked file in `status`: fail. A second modified file: fail.
- Empty `status`: fail. `item.file` equal to `tests/test_a.py`: fail.
- `unused-code` at line 30 with `maxDeletedLines: 5`: removing lines 30 to 33 passes, removing 30
  to 36 fails, removing only line 40 fails.
- A hunk header without counts (`@@ -10 +9,0 @@`) is read as one line.
- `boundsCheck` with a fake `changes` returns `check: "in-bounds"` and the same verdict.

## Done when

`node --test test/checks/bounds.test.ts` and `npm run typecheck` pass.
