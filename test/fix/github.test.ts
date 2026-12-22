import { test } from "node:test";
import assert from "node:assert/strict";
import { createGitHub } from "../../src/fix/github.ts";

const TOKEN = "ghp_secret_token_value";
const ROOT = "https://api.github.com/repos/me/mealie/";

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
  hasSignal: boolean;
}

type Answer = { status?: number; body?: unknown; text?: string };

function fakeFetch(answers: Answer[]): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const queue = [...answers];
  const fake = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      hasSignal: init?.signal instanceof AbortSignal,
    });
    const answer = queue.shift() ?? { status: 200, body: {} };
    const text = answer.text ?? JSON.stringify(answer.body ?? {});
    const status = answer.status ?? 200;
    return new Response(status === 204 ? null : text, { status });
  };
  return { fetch: fake as typeof fetch, calls };
}

function client(answers: Answer[]) {
  const fake = fakeFetch(answers);
  const github = createGitHub({ owner: "me", repo: "mealie", token: TOKEN, fetch: fake.fetch });
  return { github, calls: fake.calls };
}

function raw(number: number, state: string, mergedAt: string | null, sha = "abc") {
  return {
    number,
    state,
    merged_at: mergedAt,
    merge_commit_sha: "mergesha",
    html_url: `https://github.com/me/mealie/pull/${number}`,
    head: { sha },
  };
}

test("findPullRequest builds the URL and maps an open pull request", async () => {
  const { github, calls } = client([{ body: [raw(1, "open", null, "h1")] }]);
  const found = await github.findPullRequest("janitor/x-1");
  assert.equal(
    calls[0]?.url,
    `${ROOT}pulls?head=me:janitor%2Fx-1&state=all&sort=created&direction=desc&per_page=5`,
  );
  assert.equal(calls[0]?.method, "GET");
  assert.deepEqual(found, {
    number: 1,
    state: "open",
    merged: false,
    headSha: "h1",
    url: "https://github.com/me/mealie/pull/1",
  });
});

test("findPullRequest maps closed and merged pull requests", async () => {
  const closed = await client([{ body: [raw(2, "closed", null)] }]).github.findPullRequest("b");
  assert.equal(closed?.state, "closed");
  assert.equal(closed?.merged, false);
  assert.equal(closed?.mergeCommitSha, undefined);

  const merged = await client([{ body: [raw(3, "closed", "2026-12-22T00:00:00Z")] }]).github.findPullRequest("b");
  assert.equal(merged?.merged, true);
  assert.equal(merged?.mergeCommitSha, "mergesha");
});

test("findPullRequest takes the first entry and returns undefined for an empty list", async () => {
  const first = await client([{ body: [raw(9, "open", null), raw(8, "closed", null)] }]).github.findPullRequest("b");
  assert.equal(first?.number, 9);
  assert.equal(await client([{ body: [] }]).github.findPullRequest("b"), undefined);
});

test("every request carries the required headers and a timeout signal", async () => {
  const { github, calls } = client([{ body: [] }]);
  await github.findPullRequest("b");
  assert.equal(calls[0]?.headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(calls[0]?.headers.Accept, "application/vnd.github+json");
  assert.equal(calls[0]?.headers["X-GitHub-Api-Version"], "2022-11-28");
  assert.equal(calls[0]?.headers["User-Agent"], "night-janitor");
  assert.equal(calls[0]?.hasSignal, true);
});

test("openPullRequest posts the body and returns the mapped pull request", async () => {
  const { github, calls } = client([{ status: 201, body: raw(7, "open", null, "h7") }]);
  const opened = await github.openPullRequest({ branch: "janitor/x-1", base: "mealie-next", title: "T", body: "B" });
  assert.equal(calls[0]?.url, `${ROOT}pulls`);
  assert.equal(calls[0]?.method, "POST");
  assert.deepEqual(calls[0]?.body, {
    title: "T",
    body: "B",
    head: "janitor/x-1",
    base: "mealie-next",
    maintainer_can_modify: false,
  });
  assert.equal(opened.number, 7);
  assert.equal(opened.headSha, "h7");
});

test("checkRun returns the run with the latest started_at", async () => {
  const { github, calls } = client([
    {
      body: {
        check_runs: [
          { status: "completed", conclusion: "failure", started_at: "2026-12-22T01:00:00Z" },
          { status: "completed", conclusion: "success", started_at: "2026-12-22T02:00:00Z" },
          { status: "completed", conclusion: "neutral", started_at: null },
        ],
      },
    },
  ]);
  const run = await github.checkRun("sha1", "SonarCloud Code Analysis");
  assert.equal(
    calls[0]?.url,
    `${ROOT}commits/sha1/check-runs?check_name=SonarCloud%20Code%20Analysis&per_page=20`,
  );
  assert.deepEqual(run, { status: "completed", conclusion: "success" });
});

test("checkRun returns undefined when there is no run", async () => {
  assert.equal(await client([{ body: { check_runs: [] } }]).github.checkRun("s", "n"), undefined);
  assert.equal(await client([{ body: {} }]).github.checkRun("s", "n"), undefined);
});

test("mergePullRequest squashes with the sha and returns the response sha", async () => {
  const { github, calls } = client([{ body: { sha: "merged123", merged: true } }]);
  const result = await github.mergePullRequest(5, "head5");
  assert.equal(calls[0]?.url, `${ROOT}pulls/5/merge`);
  assert.equal(calls[0]?.method, "PUT");
  assert.deepEqual(calls[0]?.body, { merge_method: "squash", sha: "head5" });
  assert.deepEqual(result, { sha: "merged123" });
});

test("a 405 merge error holds the status and not the token", async () => {
  const { github } = client([{ status: 405, body: { message: `Not mergeable ${TOKEN}` } }]);
  await assert.rejects(
    () => github.mergePullRequest(5, "head5"),
    (error: Error) => {
      assert.match(error.message, /^GitHub PUT \/repos\/me\/mealie\/pulls\/5\/merge failed: 405 /);
      assert.match(error.message, /Not mergeable/);
      assert.equal(error.message.includes(TOKEN), false);
      return true;
    },
  );
});

test("an error body that is not JSON is used as the message, and an empty one falls back to the status text", async () => {
  await assert.rejects(
    () => client([{ status: 502, text: "bad gateway" }]).github.findPullRequest("b"),
    /failed: 502 bad gateway/,
  );
  await assert.rejects(
    () => client([{ status: 500, text: "" }]).github.findPullRequest("b"),
    /failed: 500/,
  );
});

test("closePullRequest patches the state to closed", async () => {
  const { github, calls } = client([{ body: {} }]);
  await github.closePullRequest(4);
  assert.equal(calls[0]?.url, `${ROOT}pulls/4`);
  assert.equal(calls[0]?.method, "PATCH");
  assert.deepEqual(calls[0]?.body, { state: "closed" });
});

test("deleteBranch keeps slashes in the path", async () => {
  const { github, calls } = client([{ status: 204, text: "" }]);
  await github.deleteBranch("janitor/x 1");
  assert.equal(calls[0]?.url, `${ROOT}git/refs/heads/janitor/x%201`);
  assert.equal(calls[0]?.method, "DELETE");
});

test("deleteBranch does not throw on 404 or 422, and throws on 500", async () => {
  await client([{ status: 404, body: { message: "Not Found" } }]).github.deleteBranch("b");
  await client([{ status: 422, body: { message: "Reference does not exist" } }]).github.deleteBranch("b");
  await assert.rejects(
    () => client([{ status: 500, body: { message: "boom" } }]).github.deleteBranch("b"),
    /failed: 500 boom/,
  );
});

test("every recorded URL starts with the fork's repo path", async () => {
  const { github, calls } = client([
    { body: [] },
    { status: 201, body: raw(1, "open", null) },
    { body: { check_runs: [] } },
    { body: { sha: "m" } },
    { body: {} },
    { status: 204, text: "" },
  ]);
  await github.findPullRequest("janitor/x-1");
  await github.openPullRequest({ branch: "janitor/x-1", base: "main", title: "t", body: "b" });
  await github.checkRun("sha", "name");
  await github.mergePullRequest(1, "sha");
  await github.closePullRequest(1);
  await github.deleteBranch("janitor/x-1");
  assert.equal(calls.length, 6);
  for (const call of calls) assert.ok(call.url.startsWith(ROOT), call.url);
});

test("apiUrl overrides the default and a trailing slash is dropped", async () => {
  const fake = fakeFetch([{ body: [] }]);
  const github = createGitHub({
    owner: "me",
    repo: "mealie",
    token: TOKEN,
    apiUrl: "http://localhost:9/",
    fetch: fake.fetch,
  });
  await github.findPullRequest("b");
  assert.ok(fake.calls[0]?.url.startsWith("http://localhost:9/repos/me/mealie/pulls?"));
});
