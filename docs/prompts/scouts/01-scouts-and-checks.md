# Scouts 01: scouts, checks 1 and 2, name search

Read AGENTS.md. Work only in `src/scouts/`, `src/checks/found.ts`, `src/checks/allowed.ts`,
`test/scouts/` and `test/checks/`. Do not edit `test/fixtures/` or `src/contracts.ts`. No network
calls. No new dependencies.

Fixtures: `test/fixtures/ruff-era001.json` and `test/fixtures/vulture-min60.txt`. Both come from
mealie at commit `210623eec`.

1. `src/scouts/commented-code.ts`. Export a pure `parseRuffEra001(json, targetRoot): Item[]` and a
   `Scout` that runs `uv run ruff check --select ERA001 --output-format json .` in the target root.
   Exit codes 0 and 1 are success. Make `filename` relative to the target root. Merge hits on
   consecutive rows of one file into one Item. id `commented-code:${file}:${startLine}`, mode
   "fix", status "queued", attempts 0, checks [], source `{ tool: "ruff", rule: "ERA001", message }`.

2. `src/scouts/unused-code.ts`. Export a pure `parseVulture(text): Item[]` and a `Scout` that runs
   `uvx vulture@2.16 mealie tests --min-confidence 60` in the target root. Exit codes 0 and 3 are
   success. Line format: `<file>:<line>: unused <kind> '<name>' (<n>% confidence)`. Keep only the
   kinds function, method, class and property, and only files under `mealie/`. `symbol` is the
   name. `startLine` and `endLine` are the reported line. id `unused-code:${file}:${startLine}`,
   source `{ tool: "vulture", rule: kind, message }`. Read both commands and the source folder from
   one exported config object, so the target can change without code edits.

3. `src/checks/found.ts`. A `Check` named "found": run the item's scout again and pass only if an
   item with the same id, file, startLine and endLine is still reported. This rejects an item whose
   lines moved after an earlier merge in the same file. Inject the scouts so tests use fakes.

4. `src/checks/allowed.ts`. A `Check` named "allowed": pass only if `item.mode` is "fix",
   `item.chore` is "commented-code", "unused-code" or "sonar-finding", and `item.file` matches none
   of: auth, login, security, payment, migration, alembic, `.github`, `.semgrep`, a `dev/` or
   `tests/` path segment, `test_*.py`, `*_test.py`, `conftest.py`. Match case-insensitively. The
   detail names the rule that blocked it.

5. `src/scouts/name-search.ts`. `nameSearch(name, targetRoot): Promise<{ file, line, text }[]>` runs
   `git grep -nwF -- <name>` in the target root. Exit code 1 means no hits. Paths are relative to
   the target root.

6. `src/scouts/index.ts`. Export `scouts: Scout[]` and
   `rescan(file, targetRoot): Promise<Item[]>`, which runs both scouts and returns the
   commented-code items of that file plus all unused-code items. The engine keeps only the ids it
   does not know yet.

7. `src/scouts/run.ts`. `node src/scouts/run.ts <target>` prints a `Board` as JSON with the items
   of both scouts and an empty `importMap`.

Tests with `node --test`:

- The ruff fixture gives 36 items from 48 hits, and no item's file starts with `/target/`.
- The vulture fixture gives 418 items, and none comes from an "unused variable" or
  "unused attribute" line.
- "allowed": one path per rule, including `.semgrep/xss.py` and
  `mealie/services/migrations/cookn.py`, plus one path that passes.
- "found" with a fake scout: the same id passes, and a shifted line fails.
- `nameSearch` on a temporary git repository that the test creates.

Run `npm test` and `npm run typecheck` until both pass.
