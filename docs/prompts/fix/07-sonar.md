# Fix task 07: SonarQube Cloud calls

Read `AGENTS.md` (hard rule 4). Do not read `node_modules`.
Write only `src/fix/sonar.ts` and `test/fix/sonar.test.ts`. Imports of our files use the `.ts`
extension, types with `import type`. No enums, no parameter properties, no new dependencies:
use the built-in `fetch`.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

SonarQube Cloud analyses every pull request in our fork by itself. This file only reads the result.
The four calls below were made by hand against our fork on 22 Dec and returned these shapes.

```ts
export interface Gate { status: string; conditions: { metric: string; status: string; actual?: string }[] }
export interface IssueList { total: number; first: { rule: string; message: string; file: string; line?: number }[] }

export interface Sonar {
  pullRequestGate(pullRequest: number): Promise<Gate>;
  pullRequestIssues(pullRequest: number): Promise<IssueList>;
  analysedCommit(pullRequest: number): Promise<string | undefined>;
  baseline(): Promise<Record<string, string>>;
}
export interface SonarOptions { organization: string; projectKey: string; token: string; baseUrl?: string; fetch?: typeof fetch }
export function createSonar(options: SonarOptions): Sonar;
```

Every request is a GET with `Authorization: Bearer <token>` and
`signal: AbortSignal.timeout(30000)`. `baseUrl` defaults to `https://sonarcloud.io`. Build query
strings with `URLSearchParams`. A response that is not ok throws
`SonarQube GET <path> failed: <status>`; the token never appears in an error.

- `pullRequestGate`: `/api/qualitygates/project_status?projectKey=<key>&pullRequest=<n>`.
  The body is `{ projectStatus: { status: "OK" | "ERROR" | "NONE", conditions: [{ metricKey, status, actualValue }] } }`.
  Map `metricKey` to `metric` and `actualValue` to `actual`.
- `pullRequestIssues`: `/api/issues/search?organization=<org>&componentKeys=<key>&pullRequest=<n>&resolved=false&ps=10`.
  The body is `{ total, issues: [{ rule, message, component, line }] }`. `file` is the part of
  `component` after the first `:`.
- `analysedCommit`: `/api/project_pull_requests/list?project=<key>`. The body is
  `{ pullRequests: [{ key: "1", analysisDate, commit: { sha } }] }`. Return the sha of the entry
  whose `key` equals the number as a string, or undefined when there is none or it has no
  `analysisDate`.
- `baseline`: `/api/measures/component?component=<key>&metricKeys=ncloc,bugs,vulnerabilities,code_smells,security_hotspots,coverage,duplicated_lines_density`.
  The body is `{ component: { measures: [{ metric, value }] } }`. Return them as one object.

## Tests

Pass a fake `fetch` that records each URL and headers and answers with the bodies above. No network.

- Each function calls the URL above and maps the body as described.
- `pullRequestIssues` turns `me_mealie:mealie/a.py` into `mealie/a.py`.
- `analysedCommit` returns undefined for an unknown pull request and for one without `analysisDate`.
- A 401 answer throws an error that holds `401` and not the token.

## Done when

`node --test test/fix/sonar.test.ts` and `npm run typecheck` pass.
