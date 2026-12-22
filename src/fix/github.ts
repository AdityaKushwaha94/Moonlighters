export interface PullRequest {
  number: number;
  state: "open" | "closed";
  merged: boolean;
  headSha: string;
  mergeCommitSha?: string;
  url: string;
}

export interface CheckRun {
  status: string;
  conclusion: string | null;
}

export interface GitHub {
  findPullRequest(branch: string): Promise<PullRequest | undefined>;
  openPullRequest(input: { branch: string; base: string; title: string; body: string }): Promise<PullRequest>;
  checkRun(sha: string, name: string): Promise<CheckRun | undefined>;
  mergePullRequest(number: number, sha: string): Promise<{ sha: string }>;
  closePullRequest(number: number): Promise<void>;
  deleteBranch(branch: string): Promise<void>;
}

export interface GitHubOptions {
  owner: string;
  repo: string;
  token: string;
  apiUrl?: string;
  fetch?: typeof fetch;
}

interface RawPullRequest {
  number: number;
  state: string;
  merged_at?: string | null;
  merge_commit_sha?: string | null;
  html_url: string;
  head: { sha: string };
}

interface RawCheckRun {
  status: string;
  conclusion: string | null;
  started_at?: string | null;
}

const DEFAULT_API_URL = "https://api.github.com";
const TIMEOUT_MS = 30000;

function toPullRequest(raw: RawPullRequest): PullRequest {
  const merged = raw.merged_at !== null && raw.merged_at !== undefined;
  const pullRequest: PullRequest = {
    number: raw.number,
    state: raw.state === "open" ? "open" : "closed",
    merged,
    headSha: raw.head.sha,
    url: raw.html_url,
  };
  if (merged && raw.merge_commit_sha) pullRequest.mergeCommitSha = raw.merge_commit_sha;
  return pullRequest;
}

function startedAt(run: RawCheckRun): number {
  const time = run.started_at ? Date.parse(run.started_at) : Number.NaN;
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
}

async function errorMessage(response: Response): Promise<string> {
  let text = "";
  try {
    text = await response.text();
  } catch {
    return response.statusText;
  }
  try {
    const parsed = JSON.parse(text) as { message?: unknown };
    if (typeof parsed.message === "string" && parsed.message !== "") return parsed.message;
  } catch {
    // not JSON: fall through to the raw text
  }
  return text === "" ? response.statusText : text;
}

function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === "/") end -= 1;
  return url.slice(0, end);
}

/** GitHub calls for our fork only: every path starts with `/repos/<owner>/<repo>`. */
export function createGitHub(options: GitHubOptions): GitHub {
  const { owner, repo, token } = options;
  const apiUrl = withoutTrailingSlashes(options.apiUrl ?? DEFAULT_API_URL);
  const doFetch = options.fetch ?? fetch;
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  async function request(
    method: string,
    path: string,
    body?: unknown,
    tolerate: number[] = [],
  ): Promise<Response> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "night-janitor",
    };
    const init: RequestInit = { method, headers, signal: AbortSignal.timeout(TIMEOUT_MS) };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }
    const response = await doFetch(`${apiUrl}${path}`, init);
    if (response.ok || tolerate.includes(response.status)) return response;
    const message = (await errorMessage(response)).split(token).join("***");
    throw new Error(`GitHub ${method} ${path} failed: ${response.status} ${message}`);
  }

  return {
    async findPullRequest(branch) {
      const head = `${encodeURIComponent(owner)}:${encodeURIComponent(branch)}`;
      const response = await request(
        "GET",
        `${base}/pulls?head=${head}&state=all&sort=created&direction=desc&per_page=5`,
      );
      const list = (await response.json()) as RawPullRequest[];
      const first = list[0];
      return first === undefined ? undefined : toPullRequest(first);
    },

    async openPullRequest(input) {
      const response = await request("POST", `${base}/pulls`, {
        title: input.title,
        body: input.body,
        head: input.branch,
        base: input.base,
        maintainer_can_modify: false,
      });
      return toPullRequest((await response.json()) as RawPullRequest);
    },

    async checkRun(sha, name) {
      const response = await request(
        "GET",
        `${base}/commits/${encodeURIComponent(sha)}/check-runs?check_name=${encodeURIComponent(name)}&per_page=20`,
      );
      const data = (await response.json()) as { check_runs?: RawCheckRun[] };
      let latest: RawCheckRun | undefined;
      for (const run of data.check_runs ?? []) {
        if (latest === undefined || startedAt(run) > startedAt(latest)) latest = run;
      }
      return latest === undefined ? undefined : { status: latest.status, conclusion: latest.conclusion };
    },

    async mergePullRequest(number, sha) {
      const response = await request("PUT", `${base}/pulls/${number}/merge`, {
        merge_method: "squash",
        sha,
      });
      const data = (await response.json()) as { sha: string };
      return { sha: data.sha };
    },

    async closePullRequest(number) {
      await request("PATCH", `${base}/pulls/${number}`, { state: "closed" });
    },

    async deleteBranch(branch) {
      const path = branch.split("/").map(encodeURIComponent).join("/");
      await request("DELETE", `${base}/git/refs/heads/${path}`, undefined, [404, 422]);
    },
  };
}
