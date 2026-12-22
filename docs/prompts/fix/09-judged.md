# Fix task 09: check 6, judged

Read `AGENTS.md` ("The six checks", hard rules 4, 5 and 7), `src/contracts.ts`, `src/fix/git.ts`,
`src/fix/github.ts` and `src/fix/sonar.ts`. Do not read `node_modules`. Write only
`src/checks/judged.ts` and `test/checks/judged.test.ts`. Imports of our files use the `.ts`
extension, types with `import type`. No enums, no parameter properties, no new dependencies.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

The change has passed its proof. This check commits it, pushes the item's branch to our fork,
opens a pull request against the fork's default branch, waits for SonarQube Cloud's verdict on
that exact commit, and passes only if the quality gate is OK and there is no new issue.
Measured on 22 Dec: SonarQube's verdict arrives about 90 seconds after the pull request opens,
as a GitHub check run named `SonarCloud Code Analysis`.

```ts
export interface JudgedDeps {
  git: Pick<TargetGit, "commit" | "push">;
  github: Pick<GitHub, "findPullRequest" | "openPullRequest" | "checkRun">;
  sonar: Pick<Sonar, "pullRequestGate" | "pullRequestIssues" | "analysedCommit">;
  defaultBranch: string;
  checkName: string;
  timeoutMs: number;
  pollMs: number;
  sleep?: (ms: number) => Promise<void>;     // default: a real timer
  now?: () => number;                        // default: Date.now
}
export function commitMessage(item: Item): string;
export function pullRequestText(item: Item): { title: string; body: string };
export function judgedCheck(deps: JudgedDeps): Check;      // name "judged"
```

`run(item, ctx)` never throws: an error becomes `pass: false` with the message. Steps:

1. `branch = branchFor(item)` from `../fix/git.ts`. `sha = await git.commit(item.file, commitMessage(item))`,
   then `git.push(branch)`. Both are safe to repeat.
2. `found = await github.findPullRequest(branch)`. If it is merged: pass, `already merged as pull request #<n>`.
   If it is open, use it. Otherwise (none, or closed) open one with `base: defaultBranch` and
   `pullRequestText(item)`. Log `{ kind: "pull-request.ready", itemId, data: { number, url, sha } }`
   through `ctx.log` (with `at` and `runId: ""`).
3. Poll: `github.checkRun(sha, checkName)`. While it is undefined or its `status` is not
   `completed`, `sleep(pollMs)` and ask again. When `now()` has advanced `timeoutMs` since the
   poll began: fail, `SonarQube gave no verdict on <short sha> within <seconds> s`.
4. `conclusion` other than `success`: fail, `SonarQube check <conclusion> on pull request #<n>`.
5. `sonar.analysedCommit(number)` must equal `sha`. If it does not yet, keep polling under the
   same deadline.
6. `sonar.pullRequestGate(number)`: `status` must be `OK`, else fail and name the conditions whose
   status is not `OK`.
7. `sonar.pullRequestIssues(number)`: `total` must be 0, else fail with the count and the first
   issue's rule, file and line.
8. Pass: `quality gate OK, 0 new issues, pull request #<n>`.

- `commitMessage`: first line `chore(janitor): remove <what> in <file>`, where `<what>` is
  "commented-out code" for `commented-code`, "unused <symbol or 'code'>" for `unused-code`, and
  the chore id otherwise. Then a blank line and `Item: <id>` and `Found by: <tool> <rule or ''>`.
- `pullRequestText`: title `Night Janitor: remove <what> in <file>:<startLine>`. The body lists
  the item id, the tool and rule that found it, one line per entry of `item.checks`
  (`<check>: pass|fail, <detail>`), and ends with
  `Opened by the Night Janitor inside our fork. It is never opened against the upstream project.`

## Tests

All dependencies are fakes that record their calls. `sleep` resolves at once and advances a fake
clock by the number of milliseconds asked for.

- Straight pass: commit, push, no pull request found, one opened against `mealie-next`, check run
  `completed` and `success`, analysed commit equal to the sha, gate `OK`, 0 issues.
- The check run is `in_progress` twice, then `completed`: pass after two sleeps.
- An open pull request already exists: none is opened. A merged one: pass without polling.
- The check run never completes: fail after `timeoutMs`, and the detail holds "no verdict".
- Conclusion `failure`: fail. Gate `ERROR`: fail, naming the failed condition. One new issue:
  fail, naming its rule.
- The analysed commit is an older sha twice, then the right one: pass.
- `git.push` throws: `pass: false`, not a rejection.
- `commitMessage` and `pullRequestText` for a `commented-code` and an `unused-code` item.

## Done when

`node --test test/checks/judged.test.ts` and `npm run typecheck` pass.
