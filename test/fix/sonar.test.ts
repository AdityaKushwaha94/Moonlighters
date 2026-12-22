import { test } from "node:test";
import assert from "node:assert/strict";
import { createSonar } from "../../src/fix/sonar.ts";

const TOKEN = "sqp_secret_token_value";

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  hasSignal: boolean;
}

type Answer = { status?: number; body?: unknown };

function client(answers: Answer[], baseUrl?: string) {
  const calls: Call[] = [];
  const queue = [...answers];
  const fake = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: (init?.headers ?? {}) as Record<string, string>,
      hasSignal: init?.signal instanceof AbortSignal,
    });
    const answer = queue.shift() ?? { status: 200, body: {} };
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 });
  };
  const options = { organization: "me", projectKey: "me_mealie", token: TOKEN, fetch: fake as typeof fetch };
  const sonar = createSonar(baseUrl === undefined ? options : { ...options, baseUrl });
  return { sonar, calls };
}

function query(call: Call): { path: string; params: URLSearchParams } {
  const url = new URL(call.url);
  return { path: url.pathname, params: url.searchParams };
}

test("pullRequestGate calls project_status and maps conditions", async () => {
  const { sonar, calls } = client([
    {
      body: {
        projectStatus: {
          status: "ERROR",
          conditions: [
            { metricKey: "new_bugs", status: "ERROR", actualValue: "2" },
            { metricKey: "new_coverage", status: "OK" },
          ],
        },
      },
    },
  ]);
  const gate = await sonar.pullRequestGate(7);
  assert.deepEqual(gate, {
    status: "ERROR",
    conditions: [
      { metric: "new_bugs", status: "ERROR", actual: "2" },
      { metric: "new_coverage", status: "OK" },
    ],
  });
  const call = calls[0]!;
  assert.ok(call.url.startsWith("https://sonarcloud.io/api/qualitygates/project_status?"));
  assert.equal(query(call).params.get("projectKey"), "me_mealie");
  assert.equal(query(call).params.get("pullRequest"), "7");
  assert.equal(call.method, "GET");
  assert.equal(call.headers.Authorization, `Bearer ${TOKEN}`);
  assert.ok(call.hasSignal);
});

test("pullRequestGate tolerates a status with no conditions", async () => {
  const { sonar } = client([{ body: { projectStatus: { status: "NONE" } } }]);
  assert.deepEqual(await sonar.pullRequestGate(1), { status: "NONE", conditions: [] });
});

test("pullRequestIssues calls issues/search and strips the project key", async () => {
  const { sonar, calls } = client([
    {
      body: {
        total: 12,
        issues: [
          { rule: "python:S1481", message: "Remove unused", component: "me_mealie:mealie/a.py", line: 4 },
          { rule: "python:S1", message: "No line", component: "me_mealie:b:c.py" },
        ],
      },
    },
  ]);
  const list = await sonar.pullRequestIssues(3);
  assert.deepEqual(list, {
    total: 12,
    first: [
      { rule: "python:S1481", message: "Remove unused", file: "mealie/a.py", line: 4 },
      { rule: "python:S1", message: "No line", file: "b:c.py" },
    ],
  });
  const { path, params } = query(calls[0]!);
  assert.equal(path, "/api/issues/search");
  assert.equal(params.get("organization"), "me");
  assert.equal(params.get("componentKeys"), "me_mealie");
  assert.equal(params.get("pullRequest"), "3");
  assert.equal(params.get("resolved"), "false");
  assert.equal(params.get("ps"), "10");
});

test("pullRequestIssues keeps a component without a colon and handles no issues", async () => {
  const { sonar } = client([
    { body: { total: 1, issues: [{ rule: "r", message: "m", component: "plain.py" }] } },
    { body: { total: 0 } },
  ]);
  assert.equal((await sonar.pullRequestIssues(1)).first[0]!.file, "plain.py");
  assert.deepEqual(await sonar.pullRequestIssues(1), { total: 0, first: [] });
});

test("analysedCommit returns the sha of the matching analysed pull request", async () => {
  const { sonar, calls } = client([
    {
      body: {
        pullRequests: [
          { key: "1", analysisDate: "2026-12-22T10:00:00+0000", commit: { sha: "aaa" } },
          { key: "12", analysisDate: "2026-12-22T11:00:00+0000", commit: { sha: "bbb" } },
        ],
      },
    },
  ]);
  assert.equal(await sonar.analysedCommit(12), "bbb");
  const { path, params } = query(calls[0]!);
  assert.equal(path, "/api/project_pull_requests/list");
  assert.equal(params.get("project"), "me_mealie");
});

test("analysedCommit is undefined for an unknown or unanalysed pull request", async () => {
  const body = { pullRequests: [{ key: "1", commit: { sha: "aaa" } }] };
  const { sonar } = client([{ body }, { body }, { body: {} }]);
  assert.equal(await sonar.analysedCommit(9), undefined);
  assert.equal(await sonar.analysedCommit(1), undefined);
  assert.equal(await sonar.analysedCommit(1), undefined);
});

test("analysedCommit is undefined when the entry has no commit", async () => {
  const { sonar } = client([{ body: { pullRequests: [{ key: "1", analysisDate: "2026-12-22" }] } }]);
  assert.equal(await sonar.analysedCommit(1), undefined);
});

test("baseline returns the measures as one object", async () => {
  const { sonar, calls } = client([
    {
      body: {
        component: {
          measures: [
            { metric: "ncloc", value: "1000" },
            { metric: "bugs", value: "0" },
          ],
        },
      },
    },
    { body: { component: {} } },
  ]);
  assert.deepEqual(await sonar.baseline(), { ncloc: "1000", bugs: "0" });
  const { path, params } = query(calls[0]!);
  assert.equal(path, "/api/measures/component");
  assert.equal(params.get("component"), "me_mealie");
  assert.equal(
    params.get("metricKeys"),
    "ncloc,bugs,vulnerabilities,code_smells,security_hotspots,coverage,duplicated_lines_density",
  );
  assert.deepEqual(await sonar.baseline(), {});
});

test("a custom baseUrl is used and a trailing slash is dropped", async () => {
  const { sonar, calls } = client([{ body: { component: { measures: [] } } }], "https://sonar.example/");
  await sonar.baseline();
  assert.ok(calls[0]!.url.startsWith("https://sonar.example/api/measures/component?"));
});

test("a 401 answer throws an error with the status and without the token", async () => {
  const { sonar } = client([{ status: 401, body: { errors: [{ msg: "bad" }] } }]);
  await assert.rejects(sonar.pullRequestGate(1), (error: Error) => {
    assert.match(error.message, /^SonarQube GET \/api\/qualitygates\/project_status\?.* failed: 401$/);
    assert.ok(!error.message.includes(TOKEN));
    return true;
  });
});
