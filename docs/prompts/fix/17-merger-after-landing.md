# Fix task 17: once a pull request has landed, the merge step must not fail

Read `src/fix/merger.ts` and `test/fix/merger.test.ts`. Do not read `node_modules`. Do not open
`.env` or `.env.example`. Change only those two files.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

In `merge`, after the pull request has landed, `git.syncDefault()` and `git.dropBranch(branch)`
put the local working copy in step with the fork. If either throws, for example on a short network
failure, the step fails, the engine runs `undo` and records the item as undone, although its
commit is in the fork.

After `commit` is known, nothing may fail the step:

- Run `git.syncDefault()`. If it throws, run it once more. If it throws again, log
  `sync.failed` with `data: { step: "syncDefault", error: <message> }` through the same `log`
  helper and carry on.
- Then the same for `git.dropBranch(branch)`, with `step: "dropBranch"`.
- Log `merge.finished` and return `{ commit }` in every one of these cases.

`undo` and everything before the landing stay as they are: a failed check run, a closed pull
request or a refused merge still throw.

## Tests

Add to `test/fix/merger.test.ts`:

- `syncDefault` throws once, then works: `merge` returns the commit and logs no `sync.failed`.
- `syncDefault` throws twice: `merge` returns the commit and logs `sync.failed` with step
  `syncDefault`; `dropBranch` still runs.
- `dropBranch` throws twice: `merge` returns the commit and logs `sync.failed` with step `dropBranch`.
- A refused merge (`mergePullRequest` throws) still throws, and neither sync call runs.

## Done when

`node --test test/fix/merger.test.ts` and `npm run typecheck` pass.
