# Fix task 16: the judged check must not trust a pull request from an earlier run

Read `src/checks/judged.ts` and `test/checks/judged.test.ts`. Do not read `node_modules`. Do not
open `.env` or `.env.example`. Change only those two files.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

Branch names derive from the item id, `<chore>:<file>:<line>`. A later run with a fresh state
folder can give the same id to different code, for example after an earlier merge moved another
unused function up to that line. `findPullRequest(branch)` then returns the pull request the
earlier run merged on that branch name. Today the check takes it as "already merged": the item is
reported merged and its change is thrown away.

In `pullRequestFor`, with `sha` the commit this run just pushed:

- An open pull request is reused, as now: GitHub keeps one open pull request per branch, and our
  push has moved its head.
- A merged pull request is accepted as "already merged" only when `found.headSha === sha`.
- In every other case (none, closed, or merged with another head) open a new pull request.

`pullRequestFor` needs the `sha`, so pass it in. Nothing else changes.

## Tests

Add to `test/checks/judged.test.ts`:

- A merged pull request with a different `headSha`: a new pull request is opened, the check run of
  the new commit is awaited, and the result names the new number.
- A merged pull request with the same `headSha`: pass, `already merged`, no polling, none opened.
- A closed, unmerged pull request: a new one is opened.
- An open pull request is reused whatever its `headSha`.

Keep the existing tests green; adjust a fake only where it must now carry the same sha.

## Done when

`node --test test/checks/judged.test.ts` and `npm run typecheck` pass.
