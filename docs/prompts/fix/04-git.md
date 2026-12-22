# Fix task 04: git steps in the target working copy

Read `AGENTS.md` (hard rules 5, 6 and 7), `src/contracts.ts` and `src/fix/exec.ts`. Do not read
`node_modules`. Write only `src/fix/git.ts` and `test/fix/git.test.ts`. Imports of our files use
the `.ts` extension, types with `import type`. No enums, no parameter properties, no new dependencies.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

Each item gets its own branch in the target. Every function leaves the working copy in a known
state and is safe to call twice, because a step that was running when the process died runs again.

```ts
export function branchFor(item: Pick<Item, "id" | "chore">): string;

export interface TargetGit {
  reset(): Promise<void>;
  startBranch(branch: string): Promise<void>;
  changes(): Promise<{ status: string; diff: string }>;
  commit(file: string, message: string): Promise<string>;
  head(): Promise<string>;
  push(branch: string): Promise<void>;
  syncDefault(): Promise<string>;
  dropBranch(branch: string): Promise<void>;
}

export interface TargetGitOptions {
  root: string;                   // the target working copy
  defaultBranch: string;          // "mealie-next" for our fork
  token?: string;                 // GitHub token for push and fetch
  remote?: string;                // default "origin"
  exec?: Exec;                    // from ./exec.ts
}
export function createTargetGit(options: TargetGitOptions): TargetGit;
```

- `branchFor`: `janitor/<chore>-<first 12 hex characters of the sha1 of item.id>`.
- Every git call runs through `exec` with `cwd: root`. A non-zero exit throws
  `git <subcommand> failed: <last 300 characters of stderr>`, unless stated otherwise below.
- `reset`: `git checkout -f <defaultBranch>`, `git reset --hard`, `git clean -fd`. Never `-x`:
  ignored files such as `.venv` must survive.
- `startBranch`: `reset()`, then `git switch -C <branch>`.
- `changes`: `status` is the output of `git status --porcelain=v1 --untracked-files=all`, `diff`
  is the output of `git diff --no-color -U0 HEAD`.
- `commit`: `git add -- <file>`. If `git diff --cached --quiet` exits 1 there is something staged:
  `git commit -m <message>`. If it exits 0, commit nothing. Return `head()` either way.
- `head`: `git rev-parse HEAD`, trimmed.
- `push`: `git push --force <remote> <branch>:<branch>`.
- `syncDefault`: `git fetch <remote> <defaultBranch>`, `git checkout -f <defaultBranch>`,
  `git reset --hard <remote>/<defaultBranch>`, `git clean -fd`. Return the new head.
- `dropBranch`: `reset()`, then `git branch -D <branch>`; a branch that does not exist is fine.
- The token never appears in a command line. For `push` and `fetch`, when `token` is set, pass it
  through the environment: `cleanEnv({ GIT_CONFIG_COUNT: "1",
  GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
  GIT_CONFIG_VALUE_0: "Authorization: Basic " + base64("x-access-token:" + token) })`.

## Tests

Each test builds a throwaway setup under `mkdtempSync`: a bare repository as the remote, and a
clone of it with one commit on a branch named `mealie-next` holding `app.py` (five lines) and a
`.gitignore` that ignores `.venv/`. Set `user.name` and `user.email` in the clone's local config.

- `branchFor` is stable, starts with `janitor/commented-code-`, and differs for two ids.
- `startBranch` after a stray edit, an untracked file and a file inside `.venv/`: the edit and the
  untracked file are gone, the `.venv` file is still there, the current branch is the new one.
  Calling it twice gives the same result.
- `changes` after deleting one line of `app.py` and creating `new.txt`: the status names both
  paths and the diff has one line starting with `-`.
- `commit` returns a new head; a second `commit` with nothing changed returns the same head.
- `push` then `syncDefault`: the bare repository has the branch; after a commit is added to
  `mealie-next` through a second clone, `syncDefault` returns that commit.
- `dropBranch` twice does not throw, leaves the clone on `mealie-next` and clean.
- With a `token` and a fake `exec` that records its calls: no argument contains the token, and the
  `push` call's environment has `GIT_CONFIG_VALUE_0`.

## Done when

`node --test test/fix/git.test.ts` and `npm run typecheck` pass.
