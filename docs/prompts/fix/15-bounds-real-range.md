# Fix task 15: the in-bounds check uses the real range of unused code

Read `src/checks/bounds.ts` and `test/checks/bounds.test.ts`. Do not read `node_modules`. Do not
open `.env` or `.env.example`. Change only those two files.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

When this check was written, the scout knew only where an unused symbol starts, so the allowed
range for `unused-code` ran from `item.startLine` to `item.startLine + maxDeletedLines - 1`. The
scout now gives every unused-code item the real range of its definition, decorators included
(`item.startLine` to `item.endLine`). The loose bound lets a deletion of the flagged definition
plus its neighbours pass.

So the allowed range for `unused-code` becomes `item.startLine` to `item.endLine`, the same as for
`commented-code`. Everything else stays: blank lines may be removed up to 3 lines outside the
range, `commented-code` lines must be comments, `maxDeletedLines` still caps the total.

## Tests

Update the unused-code tests in `test/checks/bounds.test.ts`:

- An item at lines 30 to 33: removing 30 to 33 passes.
- Removing 30 to 36 fails, and the detail names line 34.
- Removing only line 40 fails.
- An item whose `endLine` equals its `startLine` allows that one line, plus blank lines in the margin.
- Keep a test that more removed lines than `maxDeletedLines` fails.

## Done when

`node --test test/checks/bounds.test.ts` and `npm run typecheck` pass.
