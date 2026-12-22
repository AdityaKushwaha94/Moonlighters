# Report task 02: `npm run report`

Read `AGENTS.md`, `src/report/render.ts`, `src/engine/log.ts`, `src/engine/board.ts` and
`src/engine/save-run.ts` (only to see its argument style and the `morning-report.md` name).
Do not read `node_modules`.

Write `src/report/cli.ts` and `test/report/cli.test.ts`. Do not change any other file.
`package.json` already has `"report": "node src/report/cli.ts"`.

## Behaviour

`npm run report -- [--state-dir <path>]` (default `state`, resolved like `save-run` does).

1. Load the board with `loadBoard(stateDir)` and the log with `readLogDetailed(stateDir)`.
   No board, no log, or a log with no readable events: print what is missing to stderr, exit 1.
2. `renderReport(...)`, then write it to `<stateDir>/morning-report.md` with `writeFileAtomic`
   from `src/engine/board.ts`, so `npm run save-run` copies it into `runs/<runId>/`.
3. Print the report to stdout and exit 0.
4. Unknown argument: print the usage line and exit 2.

Export `writeReport(stateDir: string): string` (steps 1 and 2, returns the report, throws on a
missing board or log) and keep the argument parsing and exit codes in the `main` block, the
same way `save-run.ts` does.

## Tests

In a `mkdtempSync` folder: write a small `board.json` and `run.log.jsonl`, call `writeReport`,
and check that `morning-report.md` exists and contains the run id. Also: a missing board throws,
and an empty log throws.

## Done when

`node --test test/report/cli.test.ts`, `npm test` and `npm run typecheck` pass, and this works on
the rehearsal trace:

```sh
mkdir -p /tmp/rehearsal && cp docs/rehearsals/2026-12-22-real-crew/{board.json,run.log.jsonl} /tmp/rehearsal/
npm run report -- --state-dir /tmp/rehearsal
```

It must show 1 merged (`tail_log`, pull request #5, once), 2 Skeptic saves by the model, 2 resumes,
and the SonarQube baseline. Paste the output at the end of the session.
