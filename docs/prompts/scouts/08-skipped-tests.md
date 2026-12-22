# Scouts 08: the skipped-test scout (report only)

Read AGENTS.md. Do not read node_modules. Create `src/scouts/skipped-tests.ts` and
`test/scouts/skipped-tests.test.ts`. In `src/scouts/config.ts` add a `skippedTests` entry. In
`src/scouts/index.ts` add the scout to `scouts` and keep it out of `rescan`. Change nothing else.

The crew changes nothing for this chore. It lists the tests that are switched off, for the
NEEDS YOU section of the morning report.

1. `config.skippedTests = { pattern: "pytest\\.mark\\.(skip|skipif|xfail)|pytest\\.skip\\(|unittest\\.skip", paths: ["*.py"] }`.
2. Export a pure `parseSkippedTests(out: string): Item[]`. `out` is the output of
   `git grep -nE -z -I --no-color -e <pattern> -- <paths>`: one row per hit, as
   `<file>\0<line>\0<text>`. For each row: id `skipped-test:${file}:${line}`; chore "skipped-test";
   mode "report"; `startLine` and `endLine` are the line;
   source `{ tool: "git grep", rule: "pytest-skip", message: <text, trimmed> }`; status "queued";
   attempts 0; checks [].
3. Export `skippedTestsScout: Scout` with chore "skipped-test". `find` runs that command in the
   target root through `exec` from `src/scouts/exec.ts`. Exit code 1 means no hits.
4. Register it in `scouts`. `rescan` still runs only the commented-code and unused-code scouts.

If an existing test asserts the exact list of scouts, update that assertion to the new list. That
edit is approved by the owner of the scouts: the requirement changed.

Tests in `test/scouts/skipped-tests.test.ts`: the parser on three rows (a `@pytest.mark.skip(...)`
decorator, a `pytest.skip(` call, and a path that holds a colon); no output gives no items; and the
scout on a temporary git repository that the test creates, with one skipped test in it.

Prove it with `node --test test/scouts/skipped-tests.test.ts`, then `npm test` and
`npm run typecheck`.
