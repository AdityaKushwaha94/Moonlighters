# Fix task 18: say what a lint item fixes, in the commit and the pull request

Read `src/checks/judged.ts` and `test/checks/judged.test.ts`. Do not read `node_modules`. Do not
open `.env` or `.env.example`. Change only those two files.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

For a `lint` item the commit message and the pull request title read "remove lint in <file>".
Nothing is removed, and the reader cannot see which rule was fixed.

- The verb is "remove" for `commented-code` and `unused-code`, and "fix" for every other chore.
- For `lint`, the thing named is the rule: `item.source.rule`, or "a lint finding" when there is none.
- So for a lint item with rule RET505 in `mealie/a.py` at line 12:
  - commit first line: `chore(janitor): fix RET505 in mealie/a.py`
  - pull request title: `Night Janitor: fix RET505 in mealie/a.py:12`
- For a `lint` item, both the commit message and the pull request body gain one line after
  `Found by: ...`: `Finding: <item.source.message>`, left out when there is no message.
- `commented-code` and `unused-code` items read exactly as they do now.

## Tests

Add to `test/checks/judged.test.ts`: `commitMessage` and `pullRequestText` for a lint item with
rule "RET505" and message "Unnecessary `else` after `return` statement" give the lines above;
a lint item with no rule reads "fix a lint finding"; the existing wording tests for
`commented-code` and `unused-code` still pass unchanged.

## Done when

`node --test test/checks/judged.test.ts` and `npm run typecheck` pass.
