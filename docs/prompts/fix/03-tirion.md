# Fix task 03: call Tirion headless

Read `AGENTS.md` (hard rules, "Tirion at night") and `src/fix/exec.ts`. Do not read `node_modules`.
Write only `src/fix/tirion.ts` and `test/fix/tirion.test.ts`. Imports of our files use the `.ts`
extension, types with `import type`. No enums, no parameter properties, no new dependencies.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

At night the Remover hands one instruction file to Tirion. Tirion gets no GitHub or SonarQube
token and never the variable `ANTHROPIC_BASE_URL` (it breaks Tirion's provider profile).

```ts
export type TirionOutcome =
  | { kind: "completed"; exitCode: 0; result: unknown; seconds: number }
  | { kind: "refused"; exitCode: number | null; detail: string; seconds: number }
  | { kind: "connection-lost"; exitCode: 75; detail: string; seconds: number }
  | { kind: "timeout"; exitCode: number | null; detail: string; seconds: number };

export interface TirionOptions {
  bin: string;                    // "tirion" or a full path
  timeoutSeconds: number;
  maxModelRequests: number;
  envNames: string[];             // names of the only extra variables Tirion may see
  source?: Record<string, string | undefined>;   // where those values come from, default process.env
  graceMs?: number;               // added to the timeout before we kill, default 30000
  exec?: Exec;                    // from ./exec.ts, for tests
}

export function tirionArgs(instructionFile: string, workingCopy: string, options: TirionOptions): string[];
export function tirionEnv(options: TirionOptions): Record<string, string>;
export function runTirionOnce(instructionFile: string, workingCopy: string, options: TirionOptions): Promise<TirionOutcome>;
export function runTirion(instructionFile: string, workingCopy: string, options: TirionOptions): Promise<TirionOutcome>;
```

- `tirionArgs` returns exactly:
  `["--prompt", "@" + instructionFile, "-C", workingCopy, "--format", "result-json",
  "--prompt-permission-mode", "fail-on-ask", "--timeout", String(timeoutSeconds),
  "--max-model-requests", String(maxModelRequests), "--no-subagents"]`.
  Both paths must be absolute, otherwise throw.
- `tirionEnv` is `cleanEnv` from `./exec.ts` plus each name in `envNames` that is set in `source`.
  If `envNames` contains `ANTHROPIC_BASE_URL`, `SONAR_TOKEN` or `GITHUB_TOKEN`, throw.
- `runTirionOnce` runs `[bin, ...tirionArgs]` with `cwd: workingCopy`, that environment, and
  `timeoutMs: timeoutSeconds * 1000 + graceMs`. Map the result:
  exit 0 is `completed`, with `result` the parsed stdout, or `{ raw: <last 2000 characters> }` when
  stdout is not JSON; exit 75 is `connection-lost`; exit 143 or `timedOut` is `timeout`; anything
  else, exit 1 included, is `refused`. `detail` is the last 500 characters of stderr, or of stdout
  when stderr is empty. A process that cannot start is `refused` with the error message.
- `runTirion` calls `runTirionOnce`, and once more only when the first outcome is `connection-lost`.

## Tests

Use a fake executable: the test writes a small Node script to a temporary folder, starts it with
`#!/usr/bin/env node`, makes it executable, and passes its path as `bin`. The script reads the
variable `FAKE_MODE` (list it in `envNames`) to decide what to do.

- It prints `{"ok":true}` and exits 0: outcome `completed` with `result` equal to `{ ok: true }`.
- It prints its arguments and environment as JSON: the arguments equal `tirionArgs(...)`, and the
  environment has `FAKE_MODE` but not `SONAR_TOKEN`, `GITHUB_TOKEN` or `ANTHROPIC_BASE_URL`, although
  the test puts all three in `source`.
- Exit 1 is `refused`, exit 75 is `connection-lost`, exit 143 is `timeout`.
- It sleeps 60 seconds with `timeoutSeconds: 1` and `graceMs: 200`: `timeout` in under 10 seconds.
- A fake that exits 75 on its first call and 0 on its second (it keeps a counter file next to
  itself): `runTirion` gives `completed`, `runTirionOnce` gives `connection-lost`.
- `envNames: ["ANTHROPIC_BASE_URL"]` throws. A relative instruction path throws.

## Done when

`node --test test/fix/tirion.test.ts` and `npm run typecheck` pass.
