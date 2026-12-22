# Scouts 06: the board builder survives a failing scout

Read AGENTS.md. Do not read node_modules. Change only `src/scouts/run.ts` and
`test/scouts/scouts.test.ts`.

Task 05 added the SonarQube scout to `scouts`. It throws when `SONAR_TOKEN` is not set, and
`buildBoard` in `src/scouts/run.ts` then fails as a whole. The engine's loop already logs a failed
scout and carries on. The board builder must do the same.

1. `buildBoard(targetRoot, scoutList = scouts)`. A scout that throws is reported on stderr as
   `scout <chore> failed: <message>` and skipped. The items of the other scouts are kept.

2. In `test/scouts/scouts.test.ts`, the test "buildBoard holds the items of both scouts and the
   import map" passes the two local scouts explicitly:
   `buildBoard(repo, [commentedCodeScout, unusedCodeScout])`. Its assertions stay exactly as they
   are. This edit is approved by the owner of the scouts: the subject of that test is the two local
   scouts, and it must never call SonarQube, also on a machine where `SONAR_TOKEN` is set.

3. Add one test: a scout list with one scout that throws and one scout that returns one item gives
   a board with that one item.

Prove it with `node --test test/scouts/scouts.test.ts`, then `npm test` and `npm run typecheck`.
