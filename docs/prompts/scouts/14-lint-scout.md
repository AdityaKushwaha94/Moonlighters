# Scouts 14: a lint scout, so the night has enough real work

Read `AGENTS.md` (hard rules, Contracts), `src/contracts.ts`, `src/scouts/config.ts`,
`src/scouts/commented-code.ts`, `src/scouts/exec.ts`, `src/scouts/index.ts` and
`test/scouts/scouts.test.ts`. Do not read `node_modules`. Do not open `.env` or `.env.example`.

Write `src/scouts/lint.ts` and `test/scouts/lint.test.ts`. Change `src/scouts/config.ts` and
`src/scouts/index.ts` only as described below, and `test/scouts/scouts.test.ts` only where it
lists or counts the scouts. Change no other file. Imports of our files use the `.ts` extension,
types with `import type`. No enums, no parameter properties, no new dependencies.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Why

Measured on the target: only 19 of 357 fix items get past the plain-code checks, about an hour of
work. ruff reports about 135 small, behaviour-preserving cleanups in `mealie/` that the target's
own rule set does not ask for. The `lint` chore is already in `ChoreId` and in the fixed order.

## `src/scouts/config.ts`

Add one entry to `config`, after `unusedCode`:

```ts
  // Behaviour-preserving ruff rules beyond the target's own rule set. One finding is one item.
  // "{rules}" in the command is replaced with the rules, joined by commas.
  lint: {
    rules: [
      "RET501", "RET502", "RET504", "RET505", "RET506", "RET507", "PIE790", "PIE804", "PIE810",
      "SIM102", "SIM103", "SIM108", "SIM300", "SIM910", "FURB110", "FURB188", "RUF100"
    ],
    command: ["uv", "run", "ruff", "check", "{source}", "--select", "{rules}", "--output-format", "json", "--no-fix"]
  },
```

## `src/scouts/lint.ts`

- `parseRuffLint(json: string, targetRoot: string): Item[]`, pure. The JSON is a list of hits
  `{ code: string | null, filename: string, message: string, location: { row }, end_location: { row } }`.
  - Drop hits whose `code` is null (ruff reports a syntax error that way) or not in `config.lint.rules`.
  - `file` is `filename` relative to `targetRoot`, the way `parseRuffEra001` does it.
  - Order by file, then row, then code, each with an explicit compare.
  - One item per file and row: when several hits share a row, keep the first and drop the rest.
  - Item: id `lint:${file}:${row}`, chore "lint", mode "fix", `startLine` the row, `endLine` the
    larger of the row and `end_location.row`, source `{ tool: "ruff", rule: code, message }`,
    status "queued", attempts 0, checks [], `updatedAt` now.
- `lintScout: Scout` with chore "lint". `find(targetRoot)` resolves the root with `realpath` as
  the commented-code scout does, replaces `{rules}` in `config.lint.command` with
  `config.lint.rules.join(",")`, runs it through `exec` with exit codes 0 and 1 as success, and
  returns `parseRuffLint(output, root)`.

## `src/scouts/index.ts`

- Add `lintScout` to `scouts`, right after `unusedCodeScout`.
- In `rescan`, treat "lint" like "commented-code": keep only the items of the file that changed.
  Update the comment above `rescan` to say so.

## Tests, `test/scouts/lint.test.ts`

Build the ruff JSON as a string in the test, with absolute file names under a made-up root:

- Two hits in different files give two items with relative paths, ids `lint:<file>:<row>`, chore
  "lint", mode "fix", and the rule and message in `source`.
- Two hits on the same row of one file give one item, the one whose code sorts first.
- A hit with `code: null` and a hit whose code is not in `config.lint.rules` are dropped.
- `endLine` is never smaller than `startLine`.
- Items come out ordered by file, then row.
- `config.lint.command` holds `{rules}` and `{source}`, and every rule in `config.lint.rules`
  is a non-empty string.

## Done when

`node --test test/scouts/lint.test.ts test/scouts/scouts.test.ts`, `npm test` and
`npm run typecheck` pass.
