# Scouts 12: one parser for `git grep -z` rows

Read AGENTS.md. Do not read node_modules. Create `src/scouts/grep-rows.ts` and
`test/scouts/grep-rows.test.ts`. Change `src/scouts/name-search.ts`,
`src/scouts/skipped-tests.ts` and `src/scouts/todo-notes.ts` to use it. Change nothing else.

SonarQube reports typescript:S8786 (super-linear backtracking) on the `ROW` regular expression in
`src/scouts/skipped-tests.ts` and in `src/scouts/todo-notes.ts`. The same rows are already parsed
without a regular expression in `src/scouts/name-search.ts`. Three copies of one parser is two too
many.

1. `src/scouts/grep-rows.ts` exports
   `parseGrepRows(out: string): { file: string; line: number; text: string }[]`. `out` is the
   output of `git grep -n -z`: rows end with a newline, and each row is `<file>\0<line>\0<text>`.
   Split on newlines, skip empty rows, split each row on NUL. Text that holds a NUL keeps it. No
   regular expression.
2. `nameSearch`, `parseSkippedTests` and `parseTodoNotes` use `parseGrepRows`. Delete both `ROW`
   expressions. Behaviour stays the same: every existing test must pass unchanged.

Tests in `test/scouts/grep-rows.test.ts`: two rows; a path that holds a colon; a text that holds a
colon; empty output; output with no final newline.

Prove it with `node --test test/scouts/grep-rows.test.ts`, then `npm test` and
`npm run typecheck`.
