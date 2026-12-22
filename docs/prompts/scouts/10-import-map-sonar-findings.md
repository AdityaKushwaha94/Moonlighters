# Scouts 10: two SonarQube findings in the import map

Read AGENTS.md. Do not read node_modules. Change only `src/scouts/import-map.ts` and
`test/scouts/import-map.test.ts`.

SonarQube fails the quality gate on two findings in `src/scouts/import-map.ts`:

- typescript:S8786 on the `FROM` regular expression: super-linear backtracking. Two neighbouring
  parts can match the same characters: `(\.*)` and `([\w.]*)` both match dots, and `[ \t]*` is
  followed by `[^\n;]+`, which also matches spaces and tabs.
- typescript:S2871 on `[...set].sort()`: sort needs a compare function.

1. Rewrite `FROM` and `IMPORT` so that no two neighbouring quantified parts can match the same
   character:
   - the module part must not start with a dot: `((?:[A-Za-z_]\w*)(?:\.[A-Za-z_]\w*)*)?`
   - the names part must start with a character that is not white space:
     `(\([^)]*\)|[^\s;(][^\n;]*)`
   - the same for the list after `import`: `([^\s;][^\n;]*)`
   Keep the behaviour: every existing test must pass unchanged.
2. Sort with `(a, b) => a.localeCompare(b)`.
3. Add one test: a 20,000-character line `from ` followed by dots and no `import` finishes in
   under one second and yields no importer.

Prove it with `node --test test/scouts/import-map.test.ts`, then `npm test` and
`npm run typecheck`.
