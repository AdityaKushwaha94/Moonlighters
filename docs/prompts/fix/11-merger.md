# Fix task 11: merge or undo

Read `AGENTS.md` (hard rules 5 and 7, "The six checks"), `src/contracts.ts`,
`src/engine/crew.ts`, `src/fix/git.ts` and `src/fix/github.ts`. Do not read `node_modules`.
Write only `src/fix/merger.ts` and `test/fix/merger.test.ts`. Imports of our files use the `.ts`
extension, types with `import type`. No enums, no parameter properties, no new dependencies.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

The last step of an item. `merge` lands the pull request in our fork, and only if SonarQube has
passed that exact commit. `undo` puts everything back. Both are safe to call twice, and `undo` is
also called for an item that never changed anything.

```ts
export interface MergerDeps {
  git: Pick<TargetGit, "syncDefault" | "dropBranch">;
  github: Pick<GitHub, "findPullRequest" | "checkRun" | "mergePullRequest" | "closePullRequest" | "deleteBranch">;
  checkName: string;              // "SonarCloud Code Analysis"
}
export function createMerger(deps: MergerDeps): Merger;        // Merger is in ../engine/crew.ts
```

`merge(item, ctx)`, with `branch = branchFor(item)`:

1. `found = await github.findPullRequest(branch)`. None: throw `no pull request for <branch>`.
2. Already merged: go to step 5 with `commit = found.mergeCommitSha ?? found.headSha`.
3. Closed and not merged: throw `pull request #<n> is closed`.
4. Open: `run = await github.checkRun(found.headSha, checkName)`. Unless `run.status` is
   `completed` and `run.conclusion` is `success`, throw
   `SonarQube has not passed <short sha>: nothing merges without it`. Then
   `commit = (await github.mergePullRequest(found.number, found.headSha)).sha`.
5. `github.deleteBranch(branch)`; an error here is logged, not thrown. Then `git.syncDefault()`
   and `git.dropBranch(branch)`. Log `{ kind: "merge.finished", itemId, data: { number, commit } }`
   through `ctx.log` (with `at` and `runId: ""`). Return `{ commit }`.

`undo(item, ctx)`:

1. `found = await github.findPullRequest(branch)`. If this call throws, remember the error and
   carry on with step 3: the local working copy must be put back even when GitHub is unreachable.
2. Open: `closePullRequest(found.number)` then `deleteBranch(branch)`. Closed and not merged:
   `deleteBranch(branch)`. Merged: leave the remote alone and call `git.syncDefault()`, because the
   change is in the fork and the local copy must match it. None: nothing to do remotely.
3. `git.dropBranch(branch)`.
4. If step 1 or 2 threw, throw that error now, after the local cleanup.

## Tests

Fakes for `git` and `github` record their calls in one shared list, so order can be asserted.

- `merge` with an open pull request and a successful check run: mergePullRequest with the head
  sha, then deleteBranch, syncDefault, dropBranch; returns the merge sha.
- `merge` when the check run is missing, `in_progress`, or `failure`: throws, and
  mergePullRequest was not called.
- `merge` on an already merged pull request: no second merge, returns its `mergeCommitSha`.
- `merge` with no pull request throws. `merge` where deleteBranch throws still returns the commit.
- `undo` with an open pull request: close, deleteBranch, dropBranch.
- `undo` with no pull request: only dropBranch. Called twice: no error.
- `undo` on a merged pull request: no close, no deleteBranch; syncDefault and dropBranch.
- `undo` when findPullRequest throws: dropBranch still ran, then the error is thrown.

## Done when

`node --test test/fix/merger.test.ts` and `npm run typecheck` pass.
