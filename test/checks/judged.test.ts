import { test } from "node:test";
import assert from "node:assert/strict";
import { commitMessage, judgedCheck, pullRequestText } from "../../src/checks/judged.ts";
import type { JudgedDeps } from "../../src/checks/judged.ts";
import type { Item, LogEvent, RunContext } from "../../src/contracts.ts";
import { branchFor } from "../../src/fix/git.ts";
import type { CheckRun, PullRequest } from "../../src/fix/github.ts";
import type { Gate, IssueList } from "../../src/fix/sonar.ts";

const FILE = "mealie/a.py";
const SHA = "0123456789abcdef0123456789abcdef01234567";
const OLD_SHA = "f".repeat(40);
const CHECK_NAME = "SonarCloud Code Analysis";
const FOOTER = "Opened by the Night Janitor inside our fork. It is never opened against the upstream project.";
const SUCCESS: CheckRun = { status: "completed", conclusion: "success" };
const RUNNING: CheckRun = { status: "in_progress", conclusion: null };

function makeItem(over: Partial<Item> = {}): Item {
  return {
    id: `commented-code:${FILE}:10`,
    chore: "commented-code",
    mode: "fix",
    file: FILE,
    startLine: 10,
    endLine: 12,
    source: { tool: "ruff", rule: "ERA001" },
    status: "in_progress",
    attempts: 1,
    checks: [],
    updatedAt: "2026-12-22T00:00:00.000Z",
    ...over
  };
}

function pullRequest(over: Partial<PullRequest> = {}): PullRequest {
  return { number: 7, state: "open", merged: false, headSha: SHA, url: "https://example.test/pull/7", ...over };
}

interface Answers {
  existing?: PullRequest;
  checkRuns?: (CheckRun | undefined)[];       // the last answer repeats
  analysed?: (string | undefined)[];          // the last answer repeats
  gate?: Gate;
  issues?: IssueList;
  pushError?: unknown;
}

function sequence<T>(answers: T[]): () => T {
  let index = 0;
  return () => {
    const answer = answers[Math.min(index, answers.length - 1)] as T;
    index += 1;
    return answer;
  };
}

function setup(answers: Answers = {}, over: Partial<JudgedDeps> = {}) {
  const calls: [string, ...unknown[]][] = [];
  const events: LogEvent[] = [];
  let clock = 5000;
  const nextCheckRun = sequence(answers.checkRuns ?? [SUCCESS]);
  const nextAnalysed = sequence(answers.analysed ?? [SHA]);
  const deps: JudgedDeps = {
    git: {
      commit: async (file, message) => {
        calls.push(["commit", file, message]);
        return SHA;
      },
      push: async (branch) => {
        calls.push(["push", branch]);
        if (answers.pushError !== undefined) throw answers.pushError;
      }
    },
    github: {
      findPullRequest: async (branch) => {
        calls.push(["findPullRequest", branch]);
        return answers.existing;
      },
      openPullRequest: async (input) => {
        calls.push(["openPullRequest", input]);
        return pullRequest();
      },
      checkRun: async (sha, name) => {
        calls.push(["checkRun", sha, name]);
        return nextCheckRun();
      }
    },
    sonar: {
      analysedCommit: async (number) => {
        calls.push(["analysedCommit", number]);
        return nextAnalysed();
      },
      pullRequestGate: async (number) => {
        calls.push(["pullRequestGate", number]);
        return answers.gate ?? { status: "OK", conditions: [] };
      },
      pullRequestIssues: async (number) => {
        calls.push(["pullRequestIssues", number]);
        return answers.issues ?? { total: 0, first: [] };
      }
    },
    defaultBranch: "mealie-next",
    checkName: CHECK_NAME,
    timeoutMs: 60000,
    pollMs: 10000,
    sleep: async (ms) => {
      calls.push(["sleep", ms]);
      clock += ms;
    },
    now: () => clock,
    ...over
  };
  const ctx: RunContext = { targetRoot: "/target", stateDir: "/state", log: (e) => events.push(e) };
  const count = (name: string): number => calls.filter((c) => c[0] === name).length;
  return { check: judgedCheck(deps), calls, events, ctx, count };
}

test("straight pass: commit, push, open against the default branch, verdict, gate, issues", async () => {
  const item = makeItem();
  const branch = branchFor(item);
  const { check, calls, events, ctx } = setup();
  const result = await check.run(item, ctx);
  assert.equal(check.name, "judged");
  assert.equal(result.check, "judged");
  assert.equal(result.pass, true);
  assert.equal(result.detail, "quality gate OK, 0 new issues, pull request #7");
  assert.deepEqual(calls, [
    ["commit", FILE, commitMessage(item)],
    ["push", branch],
    ["findPullRequest", branch],
    ["openPullRequest", { branch, base: "mealie-next", ...pullRequestText(item) }],
    ["checkRun", SHA, CHECK_NAME],
    ["analysedCommit", 7],
    ["pullRequestGate", 7],
    ["pullRequestIssues", 7]
  ]);
  assert.equal(events.length, 1);
  assert.equal(events[0]?.kind, "pull-request.ready");
  assert.equal(events[0]?.runId, "");
  assert.equal(events[0]?.itemId, item.id);
  assert.deepEqual(events[0]?.data, { number: 7, url: "https://example.test/pull/7", sha: SHA });
});

test("a check run in progress twice, then completed: pass after two sleeps", async () => {
  const { check, calls, ctx, count } = setup({ checkRuns: [RUNNING, RUNNING, SUCCESS] });
  assert.equal((await check.run(makeItem(), ctx)).pass, true);
  assert.equal(count("checkRun"), 3);
  assert.deepEqual(calls.filter((c) => c[0] === "sleep"), [["sleep", 10000], ["sleep", 10000]]);
});

test("a check run that does not exist yet is waited for", async () => {
  const { check, ctx, count } = setup({ checkRuns: [undefined, SUCCESS] });
  assert.equal((await check.run(makeItem(), ctx)).pass, true);
  assert.equal(count("sleep"), 1);
});

test("an open pull request is used, none is opened", async () => {
  const { check, events, ctx, count } = setup({ existing: pullRequest({ number: 4 }) });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, true);
  assert.match(result.detail, /#4$/);
  assert.equal(count("openPullRequest"), 0);
  assert.equal((events[0]?.data as { number: number }).number, 4);
});

test("a closed pull request that was not merged: a new one is opened", async () => {
  const { check, ctx, count } = setup({ existing: pullRequest({ number: 4, state: "closed" }) });
  const result = await check.run(makeItem(), ctx);
  assert.equal(count("openPullRequest"), 1);
  assert.match(result.detail, /#7$/);
});

test("a merged pull request passes without polling", async () => {
  const { check, ctx, count } = setup({ existing: pullRequest({ number: 4, state: "closed", merged: true }) });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, true);
  assert.equal(result.detail, "already merged as pull request #4");
  assert.equal(count("openPullRequest") + count("checkRun") + count("analysedCommit") + count("sleep"), 0);
});

test("a check run that never completes fails after the timeout", async () => {
  const { check, ctx, count } = setup({ checkRuns: [RUNNING] });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.equal(result.detail, "SonarQube gave no verdict on 0123456 within 60 s");
  assert.equal(count("sleep"), 6);
  assert.equal(count("pullRequestGate"), 0);
});

test("a conclusion other than success fails without asking for the gate", async () => {
  const { check, ctx, count } = setup({ checkRuns: [{ status: "completed", conclusion: "failure" }] });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.equal(result.detail, "SonarQube check failure on pull request #7");
  assert.equal(count("pullRequestGate"), 0);
});

test("a gate in ERROR fails, naming only the failed conditions", async () => {
  const gate: Gate = {
    status: "ERROR",
    conditions: [
      { metric: "new_coverage", status: "ERROR", actual: "40.0" },
      { metric: "new_bugs", status: "OK", actual: "0" },
      { metric: "new_violations", status: "ERROR" }
    ]
  };
  const { check, ctx } = setup({ gate });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.equal(result.detail, "quality gate ERROR: new_coverage (actual 40.0), new_violations");
});

test("a gate that was not computed fails too", async () => {
  const { check, ctx } = setup({ gate: { status: "NONE", conditions: [] } });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.equal(result.detail, "quality gate NONE");
});

test("new issues fail with the count and the first issue's rule, file and line", async () => {
  const issue = { rule: "python:S1481", message: "unused", file: FILE, line: 12 };
  const cases: [IssueList, string][] = [
    [{ total: 1, first: [issue] }, `1 new issue, first: python:S1481 at ${FILE}:12`],
    [{ total: 2, first: [{ rule: "python:S1", message: "x", file: FILE }] }, `2 new issues, first: python:S1 at ${FILE}`],
    [{ total: 3, first: [] }, "3 new issues"]
  ];
  for (const [issues, detail] of cases) {
    const { check, ctx } = setup({ issues });
    const result = await check.run(makeItem(), ctx);
    assert.equal(result.pass, false);
    assert.equal(result.detail, detail);
  }
});

test("an older analysed commit twice, then the right one: pass", async () => {
  const { check, ctx, count } = setup({ analysed: [OLD_SHA, OLD_SHA, SHA] });
  assert.equal((await check.run(makeItem(), ctx)).pass, true);
  assert.equal(count("analysedCommit"), 3);
  assert.equal(count("sleep"), 2);
});

test("the wait for the analysed commit shares the check run's deadline", async () => {
  const { check, ctx, count } = setup({ checkRuns: [RUNNING, RUNNING, SUCCESS], analysed: [OLD_SHA] });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.match(result.detail, /no verdict/);
  assert.equal(count("sleep"), 6);
  assert.equal(count("pullRequestGate"), 0);
});

test("a push that throws fails instead of rejecting", async () => {
  for (const pushError of [new Error("git push failed: denied"), "git push failed: denied"]) {
    const { check, ctx, count } = setup({ pushError });
    const result = await check.run(makeItem(), ctx);
    assert.equal(result.pass, false);
    assert.equal(result.detail, "git push failed: denied");
    assert.equal(count("findPullRequest"), 0);
  }
});

test("without a sleep and a clock it uses the real ones", async () => {
  const { check, ctx, count } = setup({ checkRuns: [RUNNING, SUCCESS] }, { pollMs: 1, sleep: undefined, now: undefined });
  assert.equal((await check.run(makeItem(), ctx)).pass, true);
  assert.equal(count("checkRun"), 2);
});

test("commitMessage names what was removed, the item and its finder", () => {
  assert.equal(
    commitMessage(makeItem()),
    `chore(janitor): remove commented-out code in ${FILE}\n\nItem: commented-code:${FILE}:10\nFound by: ruff ERA001`
  );
  const unused = makeItem({ id: "u1", chore: "unused-code", symbol: "helper", source: { tool: "vulture" } });
  assert.equal(
    commitMessage(unused),
    `chore(janitor): remove unused helper in ${FILE}\n\nItem: u1\nFound by: vulture`
  );
  assert.match(commitMessage(makeItem({ chore: "unused-code" })), /^chore\(janitor\): remove unused code in /);
  assert.match(commitMessage(makeItem({ chore: "lint" })), /^chore\(janitor\): remove lint in /);
});

test("pullRequestText lists the item, its finder and one line per check", () => {
  const at = "2026-12-22T00:00:00.000Z";
  const text = pullRequestText(makeItem({
    checks: [
      { check: "found", pass: true, detail: "ruff ERA001", at },
      { check: "doubted", pass: false, detail: "first line\nsecond line", at }
    ]
  }));
  assert.equal(text.title, `Night Janitor: remove commented-out code in ${FILE}:10`);
  assert.deepEqual(text.body.split("\n"), [
    `Item: commented-code:${FILE}:10`,
    "Found by: ruff ERA001",
    "",
    "- found: pass, ruff ERA001",
    "- doubted: fail, first line second line",
    "",
    FOOTER
  ]);

  const unused = pullRequestText(makeItem({ chore: "unused-code", symbol: "helper" }));
  assert.equal(unused.title, `Night Janitor: remove unused helper in ${FILE}:10`);
  assert.ok(unused.body.endsWith(FOOTER));
});
