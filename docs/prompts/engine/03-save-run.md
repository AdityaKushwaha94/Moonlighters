# Engine task 03: keep the evidence of a run

`state/` is gitignored, and the six-hour run log has to be in the repo. Read `AGENTS.md` (section
"Board and log"), `src/engine/board.ts` and `src/engine/log.ts`. Do not read `node_modules`.

Write `src/engine/save-run.ts` and `test/engine/save-run.test.ts`, and add one script to
`package.json`: `"save-run": "node src/engine/save-run.ts"`. Change nothing else.

- `saveRun({ stateDir, runsDir }): { runId, dir, files }` reads the run id from the board in
  `stateDir` and copies, byte for byte, `run.log.jsonl`, `board.json` and, if it exists,
  `morning-report.md` into `<runsDir>/<runId>/`.
- It never changes the source files. It throws if there is no board, if there is no log, or if
  `<runsDir>/<runId>/` already exists (evidence is never overwritten).
- It also writes `<runsDir>/<runId>/SUMMARY.json` with: `runId`, the first and last event times
  in the log, the number of `heartbeat` events, the longest gap in seconds between two
  consecutive events, the number of `process.started` and `process.resumed` events, and the
  board's counts per status. Every number comes from the log or the board.
- Run as a command it uses `--state-dir` (default `state`) and `--runs-dir` (default `runs`),
  prints the folder and the summary, and exits 1 with the message on an error. Keep the argument
  parsing in an exported function and only run `main()` when the file is the entry point, the
  way `src/engine/night.ts` does.

Tests use `mkdtempSync` directories and a short stub night from `runNight` with `createStubCrew`
to produce a real log and board. Cover: the copies are byte-identical; `SUMMARY.json` numbers
match the log; a second call throws and leaves the first copy untouched; a missing board throws;
the optional report is copied when present.

## Done when

`node --test test/engine/save-run.test.ts` passes and `npm run typecheck` passes.
