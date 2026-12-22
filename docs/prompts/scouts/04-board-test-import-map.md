# Scouts 04: the board test follows the import map

Read AGENTS.md. Do not read node_modules. Change only `test/scouts/scouts.test.ts`.

Task 03 made `buildBoard` in `src/scouts/run.ts` fill `board.importMap`. One test in
`test/scouts/scouts.test.ts` still asserts the old requirement, "an empty import map", which task 01
set only because the import map did not exist yet. The requirement changed, so the assertion must
state the new one. This is not a weakened test: the new assertion is stricter than the old one.

In the test named "buildBoard holds the items of both scouts and an empty import map":

- Rename it to "buildBoard holds the items of both scouts and the import map".
- Replace `assert.deepEqual(board.importMap, {})` with an assertion of the exact map for the
  Python files tracked in that test's temporary repository.

Keep every other assertion as it is.

Prove it with `node --test test/scouts/scouts.test.ts`, then `npm test` and `npm run typecheck`.
