# Scouts 15: let the lint chore through checks 2 and 3

Needs: task 14 (`config.lint.rules` in `src/scouts/config.ts`).

Read `AGENTS.md` ("The six checks"), `src/checks/allowed.ts`, `test/checks/allowed.test.ts`,
`src/skeptic/check.ts`, `test/skeptic/check.test.ts` and `src/scouts/config.ts`. Do not read
`node_modules`. Do not open `.env` or `.env.example`. Change only those four source and test
files. Imports of our files use the `.ts` extension, types with `import type`.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## `src/checks/allowed.ts`

Add "lint" to `FIX_CHORES`. Nothing else changes: the blocked paths apply to lint items too.

In `test/checks/allowed.test.ts`, the test that uses a `lint` item as the chore that is not on the
fix list must use `typecheck` instead, and a new assertion shows that a `lint` item in an allowed
path passes and one in a blocked path (for example `mealie/core/security/hasher.py`) does not.

## `src/skeptic/check.ts`

The Skeptic can only block, and it blocks every chore it has no rule for. Give it a plain-code
rule for `lint`, before the "not judged" return and with no file read, no name search and no
model call:

- If `item.chore` is "lint": pass when `item.source.tool` is "ruff" and `item.source.rule` is in
  `config.lint.rules` (import `config` from `../scouts/config.ts`). The detail is
  `rule lint: <rule> is on the safe list; the proof is its own re-check, the tests and SonarQube`.
- Any other lint item is blocked: `not judged: lint rule <rule or "unknown"> is not on the safe list`.

Every other chore behaves exactly as before.

In `test/skeptic/check.test.ts`, take "lint" out of the list of chores that block as not judged,
and add: a lint item with rule "RET505" from ruff passes with no search and no model call; a lint
item with rule "E501" blocks; a lint item with tool "other" blocks.

## Done when

`node --test test/checks/allowed.test.ts test/skeptic/check.test.ts`, `npm test` and
`npm run typecheck` pass.
