# Scouts 11: the TODO-note scout (report only)

Read AGENTS.md. Do not read node_modules. Create `src/scouts/todo-notes.ts` and
`test/scouts/todo-notes.test.ts`. In `src/scouts/config.ts` add a `todoNotes` entry. In
`src/scouts/index.ts` add the scout to `scouts` and keep it out of `rescan`. Change nothing else.

The crew changes nothing for this chore. It lists TODO notes with their age, for the NEEDS YOU
section of the morning report.

1. `config.todoNotes = { pattern: "(TODO|FIXME|HACK|XXX)", paths: ["{source}/*.py"] }`. `exec`
   already replaces `{source}` with `config.sourceDir`.
2. Export a pure `parseTodoNotes(out: string, dateOf: (file: string, line: number) => string | undefined): Item[]`.
   `out` is the output of `git grep -nwE -z -I --no-color -e <pattern> -- <paths>`: one row per hit,
   as `<file>\0<line>\0<text>`. For each row: id `todo-note:${file}:${line}`; chore "todo-note";
   mode "report"; `startLine` and `endLine` are the line; source
   `{ tool: "git grep", rule: "todo-note", message }`, where message is `<date> <text, trimmed>`
   when `dateOf` returns a date and the trimmed text alone when it does not; status "queued";
   attempts 0; checks [].
3. Export `todoNotesScout: Scout` with chore "todo-note". `find` runs that command in the target
   root through `exec` (exit code 1 means no hits). For the date of each hit it runs
   `git blame --porcelain -L <line>,<line> -- <file>`, reads the `author-time <seconds>` row and
   formats it as `YYYY-MM-DD` in UTC. A failing blame gives no date; it never fails the scout.
4. Register it in `scouts`. `rescan` still runs only the commented-code and unused-code scouts.

If an existing test asserts the exact list of scouts, update that assertion to the new list. That
edit is approved by the owner of the scouts: the requirement changed.

Tests in `test/scouts/todo-notes.test.ts`: the parser on two rows, one with a date and one without;
no output gives no items; and the scout on a temporary git repository that the test creates, with
one committed `# TODO: remove this` line, where the message starts with a date of the form
`YYYY-MM-DD`. Give the test commit its own `user.name` and `user.email` with `git -c`.

Prove it with `node --test test/scouts/todo-notes.test.ts`, then `npm test` and
`npm run typecheck`.
