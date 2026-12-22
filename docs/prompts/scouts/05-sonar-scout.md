# Scouts 05: the SonarQube scout

Read AGENTS.md. Do not read node_modules. Create `src/scouts/sonar.ts` and
`test/scouts/sonar.test.ts`. In `src/scouts/config.ts` add a `sonar` entry. In
`src/scouts/index.ts` add the scout to `scouts` and keep it out of `rescan`. Change nothing else.
Do not edit `test/fixtures/`.

Fixture: `test/fixtures/sonar-issues.json`, one page of `GET /api/issues/search` from SonarQube
Cloud with 8 issues.

1. `config.sonar = { host: "https://sonarcloud.io", pageSize: 500, fixRules: [] as string[] }`.
   `fixRules` holds the rule keys the crew may fix overnight. While it is empty, every finding is
   reported and none is changed.

2. Export a pure `parseSonarIssues(json: string, fixRules: string[]): Item[]`. For each issue:
   id is the issue `key`; chore "sonar-finding"; mode "fix" when `rule` is in `fixRules`, else
   "report"; `file` is `component` after the first ":"; `startLine` and `endLine` come from
   `textRange` (fall back to `line`, then to 1); source
   `{ tool: "sonarqube", rule, message: "<severity>: <message>" }`; status "queued"; attempts 0;
   checks [].

3. Export `sonarScout(fetchFn = fetch): Scout` with chore "sonar-finding". `find` reads
   `SONAR_TOKEN` and `SONAR_PROJECT_KEY_TARGET` from `process.env` and throws an error that names
   the variable when one is missing. It requests
   `<host>/api/issues/search?componentKeys=<key>&resolved=false&ps=<pageSize>&p=<page>` with the
   header `Authorization: Bearer <token>` and `AbortSignal.timeout(20000)`, page after page, until
   it holds `paging.total` issues. A response that is not ok throws an error with the status code.
   The token never appears in an error message.

4. In `src/scouts/index.ts`, `scouts` gains `sonarScout()`. `rescan` runs only the commented-code
   and unused-code scouts: SonarQube has not analysed a merge when the re-scan runs, and a
   SonarQube outage must not lose the other results.

Tests in `test/scouts/sonar.test.ts`, with a fake `fetchFn` and no network call:

- The fixture gives 8 items, all with mode "report" when `fixRules` is empty.
- With `fixRules` `["python:S7502"]`, exactly one item has mode "fix".
- The item for rule `python:S7502` has file `mealie/routes/recipe/recipe_crud_routes.py` and
  startLine 353.
- Two pages: a fake that returns 2 issues per page with `paging.total` 3 is called twice and gives
  3 items.
- A missing `SONAR_TOKEN` rejects with a message that names `SONAR_TOKEN`.
- A 401 response rejects, and the message contains "401" and not the token.
- `rescan` does not call the SonarQube scout.

Restore `process.env` after each test that changes it.

Prove it with `node --test test/scouts/sonar.test.ts`, then `npm test` and `npm run typecheck`.
