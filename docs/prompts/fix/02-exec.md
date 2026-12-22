# Fix task 02: run a command with a clean environment

Read `AGENTS.md` (hard rules). Do not read `node_modules`.
Write only `src/fix/exec.ts` and `test/fix/exec.test.ts`. Imports of our files use the `.ts`
extension, types with `import type`. No enums, no parameter properties, no new dependencies.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

Every command our fix code runs in the target (git, uv, pytest, Tirion) goes through this file.
Children never inherit our environment: the night process holds the SonarQube and GitHub tokens.

```ts
export interface ExecResult { code: number | null; signal: string | null; stdout: string; stderr: string; timedOut: boolean; seconds: number }
export interface ExecOptions { cwd: string; env?: Record<string, string>; timeoutMs?: number }
export type Exec = (command: string[], options: ExecOptions) => Promise<ExecResult>;

/** PATH, HOME, USER and LANG from `source`, plus UV_FROZEN=1 and GIT_TERMINAL_PROMPT=0, plus `extra`. */
export function cleanEnv(extra?: Record<string, string | undefined>, source?: Record<string, string | undefined>): Record<string, string>;
export const exec: Exec;
```

- `cleanEnv`: `source` defaults to `process.env`. Copy only `PATH`, `HOME`, `USER`, `LANG` when
  set. Always add `UV_FROZEN=1` (stops `uv run` rewriting the target's `uv.lock`) and
  `GIT_TERMINAL_PROMPT=0` (git must never wait for a person). Then add `extra`, dropping undefined.
- `exec`: `spawn` with no shell, `stdio` `["ignore", "pipe", "pipe"]`, `detached: true`, the given
  `env` or `cleanEnv()`. Collect stdout and stderr as UTF-8. Resolve when the process closes.
  A non-zero exit code resolves; it does not reject. Reject only when the process cannot start.
- Timeout: default 300000 ms. When it passes, kill the whole process group with
  `process.kill(-child.pid, "SIGKILL")` (fall back to `child.kill("SIGKILL")` if that throws) and
  resolve with `timedOut: true`.
- An empty command throws.

## Tests

Run real `node` children (`process.execPath`):

- stdout and exit code 0 are returned; exit code 3 resolves with `code: 3`.
- A child that prints `JSON.stringify(process.env)` sees `UV_FROZEN` and `GIT_TERMINAL_PROMPT`, and
  does not see a variable the test sets on `process.env` first, such as `SONAR_TOKEN`.
- `cleanEnv({ A: "1", B: undefined }, { PATH: "/bin", SECRET: "x" })` equals
  `{ PATH: "/bin", UV_FROZEN: "1", GIT_TERMINAL_PROMPT: "0", A: "1" }`.
- A child that sleeps 60 seconds with `timeoutMs: 200` resolves with `timedOut: true` in under 5 seconds.
- A command that does not exist rejects.

## Done when

`node --test test/fix/exec.test.ts` and `npm run typecheck` pass.
