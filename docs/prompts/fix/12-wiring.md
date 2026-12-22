# Fix task 12: wire the fix parts together

Needs: tasks 01 to 11, and the scouts (`src/scouts/index.ts`) on `main`.

Read `AGENTS.md`, `src/contracts.ts`, `src/engine/crew.ts`, and every file in `src/fix/` plus
`src/checks/bounds.ts`, `src/checks/proven.ts` and `src/checks/judged.ts`. Do not read
`node_modules`. Write only `src/fix/index.ts` and `test/fix/index.test.ts`. Imports of our files
use the `.ts` extension, types with `import type`. No enums, no parameter properties, no new
dependencies.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

One function builds everything the engine needs from this area, from the environment alone.

```ts
export interface FixParts {
  config: FixConfig;
  remover: Remover;
  merger: Merger;
  checks: { "in-bounds": Check; proven: Check; judged: Check };
  baseCommit(targetRoot: string): Promise<string>;
  baseline(): Promise<Record<string, string>>;
}
export interface FixOverrides { exec?: Exec; fetch?: typeof fetch; scouts?: Scout[] }
export function createFixParts(env: Record<string, string | undefined>, targetRoot: string, overrides?: FixOverrides): FixParts;
```

- `config = loadFixConfig(env)`. `root = safeRoot(targetRoot)`: every part below gets `root`,
  never the unchecked `targetRoot`.
- One `TargetGit` for `root` with `config.target.defaultBranch` and `config.github.token`.
- One `GitHub` for `config.target.owner` and `config.target.repo`; one `Sonar` from `config.sonar`.
- `remover`: `createRemover` with that git, a `runTirion` bound to `config.tirion` (with
  `source: env`), `exec`, and `config.commands.format`.
- `checks["in-bounds"]`: `boundsCheck` with `changes: () => git.changes()` and
  `{ maxDeletedLines: config.limits.maxDeletedLines }`.
- `checks.proven`: `provenCheck` with `overrides.scouts ?? scouts` from `../scouts/index.ts`,
  `exec`, `config.commands`, `config.limits.testTimeoutMs` and `config.knownFailures`.
- `checks.judged`: `judgedCheck` with git, github, sonar, the default branch,
  `config.sonar.checkName`, `config.limits.judgeTimeoutMs` and `config.limits.judgePollMs`.
- `merger`: `createMerger` with git, github and `config.sonar.checkName`.
- `baseCommit`: `git.syncDefault()`, so the night starts from the fork's current default branch.
- `baseline`: `sonar.baseline()`.

## Tests

A complete fake environment, a fake `exec` and a fake `fetch`. No network, no real git. The
target root is a `mkdtempSync` folder created inside the current folder and removed afterwards.

- `createFixParts` returns all parts, and the three checks carry the names `in-bounds`, `proven`
  and `judged`.
- An environment without `GITHUB_TOKEN` throws and names the variable.
- An environment whose remote is the upstream throws.
- A `targetRoot` outside the current folder throws.
- `baseCommit` runs a `git fetch` through the fake `exec`, and no recorded command line holds the
  GitHub token.

## Done when

`node --test test/fix/index.test.ts`, `npm test` and `npm run typecheck` pass.
