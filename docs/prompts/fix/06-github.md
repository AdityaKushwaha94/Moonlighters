# Fix task 06: GitHub calls for our fork

Read `AGENTS.md` (hard rules 4 and 5). Do not read `node_modules`.
Write only `src/fix/github.ts` and `test/fix/github.test.ts`. Imports of our files use the `.ts`
extension, types with `import type`. No enums, no parameter properties, no new dependencies:
use the built-in `fetch`.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

Our own code opens, checks, merges and closes pull requests in our fork. Every path starts with
`/repos/<owner>/<repo>` of the fork, so nothing can reach the upstream repository.

```ts
export interface PullRequest { number: number; state: "open" | "closed"; merged: boolean; headSha: string; mergeCommitSha?: string; url: string }
export interface CheckRun { status: string; conclusion: string | null }

export interface GitHub {
  findPullRequest(branch: string): Promise<PullRequest | undefined>;
  openPullRequest(input: { branch: string; base: string; title: string; body: string }): Promise<PullRequest>;
  checkRun(sha: string, name: string): Promise<CheckRun | undefined>;
  mergePullRequest(number: number, sha: string): Promise<{ sha: string }>;
  closePullRequest(number: number): Promise<void>;
  deleteBranch(branch: string): Promise<void>;
}
export interface GitHubOptions { owner: string; repo: string; token: string; apiUrl?: string; fetch?: typeof fetch }
export function createGitHub(options: GitHubOptions): GitHub;
```

Every request sends `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`,
`X-GitHub-Api-Version: 2022-11-28`, `User-Agent: night-janitor`, and
`signal: AbortSignal.timeout(30000)`. `apiUrl` defaults to `https://api.github.com`.
A response that is not ok throws `GitHub <METHOD> <path> failed: <status> <message from the body>`.
The token never appears in an error.

- `findPullRequest`: `GET /repos/{owner}/{repo}/pulls?head={owner}:{branch}&state=all&sort=created&direction=desc&per_page=5`.
  Take the first entry, or return undefined. `merged` is true when `merged_at` is not null.
  `headSha` is `head.sha`, `mergeCommitSha` is `merge_commit_sha` when merged, `url` is `html_url`.
- `openPullRequest`: `POST /repos/{owner}/{repo}/pulls` with
  `{ title, body, head: branch, base, maintainer_can_modify: false }`.
- `checkRun`: `GET /repos/{owner}/{repo}/commits/{sha}/check-runs?check_name={name}&per_page=20`.
  Return the run with the latest `started_at`, or undefined when there is none.
- `mergePullRequest`: `PUT /repos/{owner}/{repo}/pulls/{number}/merge` with
  `{ merge_method: "squash", sha }`. Return `{ sha }` from the response.
- `closePullRequest`: `PATCH /repos/{owner}/{repo}/pulls/{number}` with `{ state: "closed" }`.
- `deleteBranch`: `DELETE /repos/{owner}/{repo}/git/refs/heads/{branch}`. Status 404 and 422 mean
  it is already gone: do not throw.
- Encode the branch with `encodeURIComponent` in query strings, and keep its slashes in the
  `git/refs/heads/` path.

## Tests

Pass a fake `fetch` that records each call and answers from a table. No network.

- `findPullRequest` builds the URL above for owner `me`, repo `mealie`, branch `janitor/x-1`, and
  maps an open, a closed and a merged entry. An empty list gives undefined.
- `openPullRequest` posts the body above and returns the mapped pull request.
- `checkRun` returns the later of two runs, and undefined for none.
- `mergePullRequest` sends `merge_method` "squash" and the sha, and returns the response's sha.
  A 405 answer throws an error that holds `405` and not the token.
- `deleteBranch` does not throw on 404 or 422, and throws on 500.
- Every recorded URL starts with `https://api.github.com/repos/me/mealie/`.

## Done when

`node --test test/fix/github.test.ts` and `npm run typecheck` pass.
