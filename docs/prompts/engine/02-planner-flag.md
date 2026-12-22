# Engine task 02: use the Planner from `npm run night`

Read `src/engine/night.ts`, `src/engine/loop.ts`, `src/engine/planner.ts` and
`test/engine/night.test.ts`. Do not read `node_modules`.

Change only `src/engine/loop.ts`, `src/engine/night.ts`, `test/engine/night.test.ts` and
`test/engine/loop.test.ts`.

1. `loop.ts`: add an optional `planner?: (logger: Logger) => NonNullable<NightOptions["pickNext"]>`
   to `NightOptions`. When it is set, `runNight` calls it once with its logger and uses the result
   to pick items; otherwise it keeps using `pickNext`, then the fixed order. Nothing else changes.
2. `night.ts`: add the flag `--planner <fixed|agent>` (default `fixed`) to `parseNightArgs`.
   With `agent`, the model comes from the `OMEGA_MODEL` environment variable; if it is missing,
   `parseNightArgs` throws an error that names the variable. `main` passes
   `planner: (logger) => createPlanner({ model, logger })` to `runNight`.
3. Tests: `night.test.ts` covers the new flag (default, `agent` with and without `OMEGA_MODEL`, a
   wrong value). `loop.test.ts` gets one test where `planner` returns a function that always
   picks the last queued item, and asserts the items were merged in that reverse order.

## Done when

`npm test` and `npm run typecheck` pass, and the pull-the-plug test still passes.
