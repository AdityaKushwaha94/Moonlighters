# Engine task 06: the real crew for `npm run night`

Needs `src/fix/index.ts` (fix task 12, `createFixParts`) on this branch. If it is missing, stop
and say so.

Read `AGENTS.md`, `src/contracts.ts`, `src/engine/crew.ts`, `src/engine/night.ts`,
`src/engine/loop.ts`, `src/engine/stubs.ts`, `src/fix/index.ts`, `src/scouts/index.ts`,
`src/scouts/name-search.ts`, `src/checks/found.ts`, `src/checks/allowed.ts` and
`src/skeptic/check.ts`. Do not read `node_modules`.

Write `src/engine/crew-real.ts` and `test/engine/crew-real.test.ts`, and change
`src/engine/crew.ts`, `src/engine/night.ts`, `src/engine/loop.ts`, `test/engine/night.test.ts`
and `test/engine/loop.test.ts` only as described here. Imports of our files use the `.ts`
extension. No enums, no parameter properties, no new dependencies.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## 1. `src/engine/crew.ts`

Add one optional member to `Crew`:

```ts
/** Numbers taken before the run starts, for the morning report's "before". */
baseline?(): Promise<Record<string, string>>;
```

## 2. `src/engine/crew-real.ts`

```ts
export interface RealCrewOverrides { fix?: FixOverrides; providers?: SkepticCheckOptions["providers"] }
export function createRealCrew(env: Record<string, string | undefined>, targetRoot: string, overrides?: RealCrewOverrides): Crew;
```

It joins the parts the other owners built. It adds no behaviour of its own.

- `fix = createFixParts(env, targetRoot, overrides?.fix)`.
- The model for the Skeptic is `env.OMEGA_MODEL`, trimmed. Missing or empty throws an error that
  names the variable: the real crew never runs without its Skeptic.
- `name: "real"`.
- `scouts`: `overrides?.fix?.scouts ?? scouts` from `../scouts/index.ts`.
- `checks`:
  - `found`: `foundCheck(<the same scouts>)`
  - `allowed`: `allowedCheck`
  - `doubted`: `createSkepticCheck({ model, searchName: nameSearch, providers })`
  - `"in-bounds"`, `proven`, `judged`: from `fix.checks`
- `remover: fix.remover`, `merger: fix.merger`, `baseCommit: fix.baseCommit`,
  `baseline: fix.baseline`, and `importMap` and `rescan` from `../scouts/index.ts`.

## 3. `src/engine/loop.ts`

When a new board is created (not on a resume) and the crew has `baseline`, call it and log
`{ kind: "run.baseline", data: <its result> }` right after `board.created`. If it throws, log
`{ kind: "baseline.failed", data: { error } }` and carry on: a missing "before" must not stop
the night.

## 4. `src/engine/night.ts`

`crewFor(args, env)` takes the environment as a second argument. For `--crew real` it returns
`createRealCrew(env, args.target)`; for `stub` nothing changes. `main` passes `process.env`.
A `--crew real` run without `--planner agent` is allowed.

## Tests

No network, no real git, no model key.

- `crew-real.test.ts`: build the crew with a complete fake environment, a fake `exec` and a fake
  `fetch` passed through `overrides.fix`, and a target folder made with `mkdtempSync` inside the
  current folder (removed afterwards). Assert: the name is `real`; all six checks exist and carry
  their own names; `remover`, `merger`, `baseCommit`, `baseline`, `importMap` and `rescan` are
  present; a missing `OMEGA_MODEL` throws and names it; a missing `GITHUB_TOKEN` throws.
- `night.test.ts`: `crewFor` with `crew: "real"` and a complete fake environment returns a crew
  named `real`; with an empty environment it throws. Update the existing "crew real throws" test.
- `loop.test.ts`: a stub crew with a `baseline` logs `run.baseline` once on a fresh run and not on
  a second `runNight` over the same state folder; a `baseline` that throws logs `baseline.failed`
  and every item still finishes.

## Done when

`npm test` and `npm run typecheck` pass, the pull-the-plug test included.
