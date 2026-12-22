# Fix task 01: configuration from the environment

Read `AGENTS.md` (hard rules, Stack). Do not read `node_modules`. Do not open `.env` or
`.env.example`: every variable you need is in the table below.
Write only `src/fix/config.ts` and `test/fix/config.test.ts`. Imports of our files use the `.ts`
extension, types with `import type`. No enums, no parameter properties, no new dependencies.
`noUncheckedIndexedAccess` is on.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

`loadFixConfig(env)` turns environment variables into one typed object. Nothing else in
`src/fix/` or `src/checks/` reads `process.env`.

```ts
export interface FixConfig {
  target: { owner: string; repo: string; defaultBranch: string; upstream: string };
  github: { token: string; apiUrl: string };
  sonar: { baseUrl: string; organization: string; projectKey: string; token: string; checkName: string };
  tirion: { bin: string; timeoutSeconds: number; maxModelRequests: number; envNames: string[] };
  commands: { format: string[]; formatCheck: string[]; lint: string[]; test: string[] };
  limits: { maxDeletedLines: number; testTimeoutMs: number; judgeTimeoutMs: number; judgePollMs: number };
  knownFailures: string[];
}
export function loadFixConfig(env: Record<string, string | undefined>): FixConfig;
export function safeRoot(path: string, base?: string): string;
```

| Field | Variable | Default |
|---|---|---|
| `target.owner`, `target.repo` | `JANITOR_TARGET_REMOTE` | required |
| `target.defaultBranch` | `JANITOR_TARGET_BRANCH` | `mealie-next` |
| `target.upstream` | `JANITOR_TARGET_UPSTREAM` | `mealie-recipes/mealie` |
| `github.token` | `GITHUB_TOKEN` | required |
| `github.apiUrl` | `GITHUB_API_URL` | `https://api.github.com` |
| `sonar.baseUrl` | `SONAR_HOST_URL` | `https://sonarcloud.io` |
| `sonar.organization` | `SONAR_ORGANIZATION` | required |
| `sonar.projectKey` | `SONAR_PROJECT_KEY_TARGET` | required |
| `sonar.token` | `SONAR_TOKEN` | required |
| `sonar.checkName` | `JANITOR_SONAR_CHECK_NAME` | `SonarCloud Code Analysis` |
| `tirion.bin` | `JANITOR_TIRION_BIN` | `tirion` |
| `tirion.timeoutSeconds` | `JANITOR_TIRION_TIMEOUT_SECONDS` | `300` |
| `tirion.maxModelRequests` | `JANITOR_TIRION_MAX_REQUESTS` | `30` |
| `tirion.envNames` | `JANITOR_TIRION_ENV` (comma separated names) | `ANTHROPIC_AUTH_TOKEN` |
| `limits.maxDeletedLines` | `JANITOR_MAX_DELETED_LINES` | `200` |
| `limits.testTimeoutMs` | `JANITOR_TEST_TIMEOUT_MS` | `900000` |
| `limits.judgeTimeoutMs` | `JANITOR_JUDGE_TIMEOUT_MS` | `600000` |
| `limits.judgePollMs` | `JANITOR_JUDGE_POLL_MS` | `10000` |
| `knownFailures` | `JANITOR_KNOWN_FAILURES` (comma separated test ids) | empty |

`commands` are constants, "{file}" is replaced by the caller:

- `format`: `["uv", "run", "ruff", "format", "{file}"]`
- `formatCheck`: `["uv", "run", "ruff", "format", "--check", "{file}"]`
- `lint`: `["uv", "run", "ruff", "check", "{file}"]`
- `test`: `["uv", "run", "pytest", "-n", "auto", "--dist", "loadfile", "-q"]`

Rules:

- `JANITOR_TARGET_REMOTE` is `https://github.com/<owner>/<repo>.git`, the same without `.git`, or
  `git@github.com:<owner>/<repo>.git`. Anything else throws.
- A value that is missing or only spaces counts as missing. If any required variable is missing,
  throw one error that lists every missing name. Never put a value in an error message.
- If `<owner>/<repo>` equals `target.upstream`, ignoring case, throw: hard rule 5, nothing is ever
  opened against the upstream.
- A number that is not a whole number above zero throws, naming the variable.
- Lists drop empty entries and trim spaces.
- `safeRoot(path, base = process.cwd())`: `realpathSync` both. Return the resolved path if it
  equals the resolved base or starts with the resolved base plus `path.sep`. Otherwise throw
  `<path> is outside <base>`. A path that does not exist throws. SonarQube rule S8707 flags a
  path from the command line that reaches a process or file call without this check, so the
  target working copy must sit inside the folder the night is started from (`target-work/`).

## Tests

A complete environment gives the object above. Each of the three remote forms parses. Two missing
variables are both named in one error and no value appears in it. The upstream as target throws.
`JANITOR_TIRION_ENV="A, B,,"` gives `["A", "B"]`. A bad number throws.
`safeRoot` on temporary folders: the base itself and a folder inside it are returned resolved; a
sibling folder, a `..` path that leaves the base, and a missing folder each throw.

## Done when

`node --test test/fix/config.test.ts` and `npm run typecheck` pass.
