import { test } from "node:test";
import assert from "node:assert/strict";
import { commitMessage, judgedCheck, pullRequestText } from "../../src/checks/judged.ts";
import type { JudgedDeps } from "../../src/checks/judged.ts";
import type { Item, LogEvent, RunContext } from "../../src/contracts.ts";
import { branchFor } from "../../src/fix/git.ts";
import type { CheckRun, PullRequest } from "../../src/fix/github.ts";
import type { Gate, IssueList } from "../../src/fix/sonar.ts";

const FILE = "mealie/a.py";
const SHA = "abcdef0123456789abcdef0123456789abcdef01";
const OLD_SHA = "1111111111111111111111111111111111111111";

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
    checks: [
      { check: "found", pass: true, detail: "ruff ERA001", at: "2026-12-22T00:00:00.000Z" },
      { check: "proven", pass: true, detail: "tests pass", at: "2026-12-22T00:01:00.000Z" }
    ],
    updatedAt: "2026-12-22T00:00:00.000Z",
    ...over
  };
}

const OPEN_PR: PullRequest = { number: 7, state: "open", merged: false, headSha: SHA, url: "https://example.test/pull/7" };
const DONE: CheckRun = { status: "completed", conclusion: "success" };
const GATE_OK: Gate = { status: "OK", conditions: [{ metric: "new_bugs", status: "OK", actual: "0" }] };
const NO_ISSUES: IssueList = { total: 0, first: [] };

interface Script {
  found?: PullRequest | undefined;
  opened?: PullRequest;
  runs?: (CheckRun | undefined)[];       // answers in order, the last one repeats
  analysed?: (string | undefined)[];     // answers in order, the last one repeats
  gate?: Gate;
  issues?: IssueList;
  pushError?: Error;
  timeoutMs?: number;
}

function last<T>(answers: T[], index: number): T {
  return answers[Math.min(index, answers.length - 1)] as T;
}

function setup(script: Script = {}) {
  const calls: string[] = [];
  const opened: { branch: string; base: string; title: string; body: string }[] = [];
  const sleeps: number[] = [];
  const events: LogEvent[] = [];
  let clock = 0;
  let runIndex = 0;
  let analysedIndex = 0;
  const runs = script.runs ?? [DONE];
  const analysed = script.analysed ?? [SHA];

  const deps: JudgedDeps = {
    git: {
      commit: async (file, message) => {
        calls.push(`commit ${file} ${message.split("\n")[0]}`);
        return SHA;
      },
      push: async (branch) => {
        calls.push(`push ${branch}`);
        if (script.pushError) throw script.pushError;
      }
    },
    github: {
      findPullRequest: async () => {
        calls.push("findPullRequest");
        return "found" in script ? script.found : undefined;
      },
      openPullRequest: async (input) => {
        calls.push("openPullRequest");
        opened.push(input);
        return script.opened ?? OPEN_PR;
      },
      checkRun: async (sha, name) => {
        calls.push(`checkRun ${sha} ${name}`);
        return last(runs, runIndex++);
      }
    },
    sonar: {
      analysedCommit: async () => {
        calls.push("analysedCommit");
        return last(analysed, analysedIndex++);
      },
      pullRequestGate: async () => {
        calls.push("pullRequestGate");
        return script.gate ?? GATE_OK;
      },
      pullRequestIssues: async () => {
        calls.push("pullRequestIssues");
        return script.issues ?? NO_ISSUES;
      }
    },
    defaultBranch: "mealie-next",
    checkName: "SonarCloud Code Analysis",
    timeoutMs: script.timeoutMs ?? 600000,
    pollMs: 10000,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    now: () => clock
  };
  const ctx: RunContext = { targetRoot: "/target", stateDir: "/state", log: (e) => events.push(e) };
  return { check: judgedCheck(deps), calls, opened, sleeps, events, ctx };
}

test("straight pass: commit, push, one pull request against mealie-next, gate OK", async () => {
  const { check, calls, opened, sleeps, events, ctx } = setup();
  const item = makeItem();
  const result = await check.run(item, ctx);
  assert.equal(check.name, "judged");
  assert.equal(result.check, "judged");
  assert.equal(result.pass, true, result.detail);
  assert.equal(result.detail, "quality gate OK, 0 new issues, pull request #7");
  const branch = branchFor(item);
  assert.deepEqual(calls.slice(0, 4), [
    `commit ${FILE} chore(janitor): remove commented-out code in ${FILE}`,
    `push ${branch}`,
    "findPullRequest",
    "openPullRequest"
  ]);
  assert.equal(opened.length, 1);
  assert.equal(opened[0]?.branch, branch);
  assert.equal(opened[0]?.base, "mealie-next");
  assert.deepEqual({ title: opened[0]?.title, body: opened[0]?.body }, pullRequestText(item));
  assert.deepEqual(sleeps, []);
  assert.equal(events.length, 1);
  assert.equal(events[0]?.kind, "pull-request.ready");
  assert.equal(events[0]?.itemId, item.id);
  assert.equal(events[0]?.runId, "");
  assert.deepEqual(events[0]?.data, { number: 7, url: OPEN_PR.url, sha: SHA });
});

test("check run in progress twice, then completed: pass after two sleeps", async () => {
  const inProgress: CheckRun = { status: "in_progress", conclusion: null };
  const { check, sleeps, ctx } = setup({ runs: [undefined, inProgress, DONE] });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, true, result.detail);
  assert.deepEqual(sleeps, [10000, 10000]);
});

test("an open pull request is reused", async () => {
  const { check, calls, opened, ctx } = setup({ found: OPEN_PR });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, true, result.detail);
  assert.equal(opened.length, 0);
  assert.ok(!calls.includes("openPullRequest"));
});

test("a closed pull request is replaced by a new one", async () => {
  const closed: PullRequest = { ...OPEN_PR, number: 3, state: "closed" };
  const { check, opened, ctx } = setup({ found: closed, opened: { ...OPEN_PR, number: 9 } });
  const result = await check.run(makeItem(), ctx);
  assert.equal(opened.length, 1);
  assert.equal(result.detail, "quality gate OK, 0 new issues, pull request #9");
});

test("a merged pull request passes without polling", async () => {
  const merged: PullRequest = { ...OPEN_PR, number: 5, state: "closed", merged: true };
  const { check, calls, events, ctx } = setup({ found: merged });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, true);
  assert.equal(result.detail, "already merged as pull request #5");
  assert.ok(!calls.some((c) => c.startsWith("checkRun")));
  assert.ok(!calls.includes("openPullRequest"));
  assert.equal(events.length, 0);
});

test("a merged pull request with another head is not trusted: a new one is opened and judged", async () => {
  const merged: PullRequest = { ...OPEN_PR, number: 5, state: "closed", merged: true, headSha: OLD_SHA };
  const { check, calls, opened, ctx } = setup({ found: merged, opened: { ...OPEN_PR, number: 12 } });
  const result = await check.run(makeItem(), ctx);
  assert.equal(opened.length, 1);
  assert.ok(calls.includes(`checkRun ${SHA} SonarCloud Code Analysis`));
  assert.equal(result.pass, true, result.detail);
  assert.equal(result.detail, "quality gate OK, 0 new issues, pull request #12");
});

test("a merged pull request with the same head passes as already merged", async () => {
  const merged: PullRequest = { ...OPEN_PR, number: 5, state: "closed", merged: true, headSha: SHA };
  const { check, calls, opened, ctx } = setup({ found: merged });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, true);
  assert.equal(result.detail, "already merged as pull request #5");
  assert.equal(opened.length, 0);
  assert.ok(!calls.some((c) => c.startsWith("checkRun")));
});

test("a closed, unmerged pull request with the same head still gets a new one", async () => {
  const closed: PullRequest = { ...OPEN_PR, number: 4, state: "closed", merged: false, headSha: SHA };
  const { check, opened, ctx } = setup({ found: closed, opened: { ...OPEN_PR, number: 13 } });
  const result = await check.run(makeItem(), ctx);
  assert.equal(opened.length, 1);
  assert.equal(result.detail, "quality gate OK, 0 new issues, pull request #13");
});

test("an open pull request is reused whatever its head", async () => {
  const open: PullRequest = { ...OPEN_PR, number: 8, headSha: OLD_SHA };
  const { check, opened, ctx } = setup({ found: open });
  const result = await check.run(makeItem(), ctx);
  assert.equal(opened.length, 0);
  assert.equal(result.detail, "quality gate OK, 0 new issues, pull request #8");
});

test("a check run that never completes fails after the timeout with no verdict", async () => {
  const inProgress: CheckRun = { status: "queued", conclusion: null };
  const { check, sleeps, ctx } = setup({ runs: [inProgress], timeoutMs: 60000 });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.equal(result.detail, "SonarQube gave no verdict on abcdef0 within 60 s");
  assert.equal(sleeps.length, 6);
});

test("conclusion failure fails the check", async () => {
  const { check, ctx } = setup({ runs: [{ status: "completed", conclusion: "failure" }] });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.equal(result.detail, "SonarQube check failure on pull request #7");
});

test("gate ERROR fails and names the failed condition only", async () => {
  const gate: Gate = {
    status: "ERROR",
    conditions: [
      { metric: "new_coverage", status: "OK" },
      { metric: "new_reliability_rating", status: "ERROR", actual: "3" }
    ]
  };
  const { check, calls, ctx } = setup({ gate });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.match(result.detail, /quality gate ERROR/);
  assert.match(result.detail, /new_reliability_rating ERROR/);
  assert.doesNotMatch(result.detail, /new_coverage/);
  assert.ok(!calls.includes("pullRequestIssues"));
});

test("one new issue fails and names its rule, file and line", async () => {
  const issues: IssueList = {
    total: 1,
    first: [{ rule: "typescript:S2871", message: "sort", file: "src/a.ts", line: 12 }]
  };
  const { check, ctx } = setup({ issues });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.match(result.detail, /1 new issues/);
  assert.match(result.detail, /typescript:S2871 at src\/a\.ts:12/);
});

test("an issue without a line, or with no listed issue, still fails", async () => {
  const noLine = setup({ issues: { total: 2, first: [{ rule: "r:S1", message: "m", file: "f.py" }] } });
  const first = await noLine.check.run(makeItem(), noLine.ctx);
  assert.equal(first.pass, false);
  assert.match(first.detail, /2 new issues .*r:S1 at f\.py$/);
  const empty = setup({ issues: { total: 3, first: [] } });
  const second = await empty.check.run(makeItem(), empty.ctx);
  assert.equal(second.pass, false);
  assert.match(second.detail, /3 new issues/);
});

test("an older analysed commit twice, then the right one: pass", async () => {
  const { check, sleeps, ctx } = setup({ analysed: [OLD_SHA, undefined, SHA] });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, true, result.detail);
  assert.equal(sleeps.length, 2);
});

test("an analysed commit that never matches fails with no verdict", async () => {
  const { check, ctx } = setup({ analysed: [OLD_SHA], timeoutMs: 30000 });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.match(result.detail, /no verdict/);
});

test("a throwing push gives pass false, not a rejection", async () => {
  const { check, calls, ctx } = setup({ pushError: new Error("push refused") });
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.match(result.detail, /push refused/);
  assert.ok(!calls.includes("findPullRequest"));
});

test("a non-Error throw is reported as text", async () => {
  const { check, ctx } = setup();
  const failing = judgedCheck({
    git: { commit: async () => Promise.reject("boom"), push: async () => {} },
    github: { findPullRequest: async () => undefined, openPullRequest: async () => OPEN_PR, checkRun: async () => DONE },
    sonar: { analysedCommit: async () => SHA, pullRequestGate: async () => GATE_OK, pullRequestIssues: async () => NO_ISSUES },
    defaultBranch: "mealie-next",
    checkName: "x",
    timeoutMs: 1,
    pollMs: 1
  });
  const result = await failing.run(makeItem(), ctx);
  assert.equal(result.pass, false);
  assert.match(result.detail, /boom/);
  assert.equal(check.name, "judged");
});

test("the default sleep and clock poll with a real timer", async () => {
  const inProgress: CheckRun = { status: "in_progress", conclusion: null };
  const answers = [inProgress, DONE];
  let index = 0;
  const check = judgedCheck({
    git: { commit: async () => SHA, push: async () => {} },
    github: {
      findPullRequest: async () => OPEN_PR,
      openPullRequest: async () => OPEN_PR,
      checkRun: async () => last(answers, index++)
    },
    sonar: { analysedCommit: async () => SHA, pullRequestGate: async () => GATE_OK, pullRequestIssues: async () => NO_ISSUES },
    defaultBranch: "mealie-next",
    checkName: "x",
    timeoutMs: 5000,
    pollMs: 1
  });
  const ctx: RunContext = { targetRoot: "/t", stateDir: "/s", log: () => {} };
  const result = await check.run(makeItem(), ctx);
  assert.equal(result.pass, true, result.detail);
});

test("commitMessage for a commented-code item", () => {
  assert.equal(
    commitMessage(makeItem()),
    [
      `chore(janitor): remove commented-out code in ${FILE}`,
      "",
      `Item: commented-code:${FILE}:10`,
      "Found by: ruff ERA001"
    ].join("\n")
  );
});

test("commitMessage for an unused-code item, with and without a symbol or rule", () => {
  const item = makeItem({
    id: `unused-code:${FILE}:4`,
    chore: "unused-code",
    symbol: "helper",
    source: { tool: "vulture", rule: "unused-function" }
  });
  assert.equal(commitMessage(item).split("\n")[0], `chore(janitor): remove unused helper in ${FILE}`);
  const bare = makeItem({ chore: "unused-code", source: { tool: "vulture" } });
  assert.equal(commitMessage(bare).split("\n")[0], `chore(janitor): remove unused code in ${FILE}`);
  assert.equal(commitMessage(bare).split("\n")[3], "Found by: vulture");
});

const LINT_MESSAGE = "Unnecessary `else` after `return` statement";

function makeLint(source: Item["source"]): Item {
  return makeItem({ id: `lint:${FILE}:12`, chore: "lint", startLine: 12, source });
}

test("commitMessage for a lint item names the rule and the finding", () => {
  const item = makeLint({ tool: "ruff", rule: "RET505", message: LINT_MESSAGE });
  assert.equal(
    commitMessage(item),
    [
      `chore(janitor): fix RET505 in ${FILE}`,
      "",
      `Item: lint:${FILE}:12`,
      "Found by: ruff RET505",
      `Finding: ${LINT_MESSAGE}`
    ].join("\n")
  );
});

test("pullRequestText for a lint item names the rule and the finding", () => {
  const text = pullRequestText(makeLint({ tool: "ruff", rule: "RET505", message: LINT_MESSAGE }));
  assert.equal(text.title, `Night Janitor: fix RET505 in ${FILE}:12`);
  const lines = text.body.split("\n");
  assert.equal(lines[1], "Found by: ruff RET505");
  assert.equal(lines[2], `Finding: ${LINT_MESSAGE}`);
});

test("a lint item with no rule reads a lint finding, with no Finding line without a message", () => {
  const item = makeLint({ tool: "ruff" });
  assert.equal(commitMessage(item).split("\n")[0], `chore(janitor): fix a lint finding in ${FILE}`);
  assert.ok(!commitMessage(item).includes("Finding:"));
  const text = pullRequestText(item);
  assert.equal(text.title, `Night Janitor: fix a lint finding in ${FILE}:12`);
  assert.ok(!text.body.includes("Finding:"));
});

test("other chores use fix, keep their chore name and get no Finding line", () => {
  const item = makeItem({ chore: "typecheck", source: { tool: "mypy", rule: "x", message: "m" } });
  assert.equal(commitMessage(item).split("\n")[0], `chore(janitor): fix typecheck in ${FILE}`);
  assert.ok(!commitMessage(item).includes("Finding:"));
  assert.equal(pullRequestText(item).title, `Night Janitor: fix typecheck in ${FILE}:10`);
});

test("pullRequestText for commented-code and unused-code items", () => {
  const commented = pullRequestText(makeItem());
  assert.equal(commented.title, `Night Janitor: remove commented-out code in ${FILE}:10`);
  const lines = commented.body.split("\n");
  assert.ok(lines.includes(`Item: commented-code:${FILE}:10`));
  assert.ok(lines.some((l) => l.includes("ruff") && l.includes("ERA001")));
  assert.ok(lines.includes("found: pass, ruff ERA001"));
  assert.ok(lines.includes("proven: pass, tests pass"));
  assert.equal(
    lines[lines.length - 1],
    "Opened by the Night Janitor inside our fork. It is never opened against the upstream project."
  );

  const unused = pullRequestText(
    makeItem({
      id: `unused-code:${FILE}:4`,
      chore: "unused-code",
      symbol: "helper",
      startLine: 4,
      checks: [{ check: "doubted", pass: false, detail: "re-exported", at: "2026-12-22T00:00:00.000Z" }]
    })
  );
  assert.equal(unused.title, `Night Janitor: remove unused helper in ${FILE}:4`);
  assert.ok(unused.body.split("\n").includes("doubted: fail, re-exported"));
});
