import { test } from "node:test";
import assert from "node:assert/strict";
import type { Item, LogEvent, RunContext } from "../../src/contracts.ts";
import { branchFor } from "../../src/fix/git.ts";
import type { CheckRun, PullRequest } from "../../src/fix/github.ts";
import { createMerger } from "../../src/fix/merger.ts";

const CHECK = "SonarCloud Code Analysis";
const HEAD = "aaaaaaabbbbbbbccccccc";
const MERGE = "merge-sha";
const PASSED: CheckRun = { status: "completed", conclusion: "success" };

const item: Item = {
  id: "commented-code:mealie/app.py:41",
  chore: "commented-code",
  mode: "fix",
  file: "mealie/app.py",
  startLine: 41,
  endLine: 47,
  source: { tool: "ruff", rule: "ERA001" },
  status: "in_progress",
  attempts: 1,
  checks: [],
  updatedAt: "2026-12-22T00:00:00.000Z",
};
const BRANCH = branchFor(item);

const OPEN: PullRequest = { number: 7, state: "open", merged: false, headSha: HEAD, url: "https://example.test/7" };
const CLOSED: PullRequest = { ...OPEN, state: "closed" };
const MERGED: PullRequest = { ...CLOSED, merged: true, mergeCommitSha: MERGE };

type Method =
  | "findPullRequest" | "checkRun" | "mergePullRequest" | "closePullRequest" | "deleteBranch"
  | "syncDefault" | "dropBranch";

interface Setup {
  pull?: PullRequest;
  run?: CheckRun;
  fail?: Method[]; // these calls are recorded, then throw "<method> broke"
  failFirst?: Partial<Record<Method, number>>; // these calls throw only for their first n calls
}

/** Fakes that share one call list and change state the way GitHub does. */
function setup({ pull, run, fail = [], failFirst = {} }: Setup = {}) {
  let current = pull;
  const seen: Partial<Record<Method, number>> = {};
  const calls: unknown[][] = [];
  const events: LogEvent[] = [];
  const record = (method: Method, ...args: unknown[]): void => {
    calls.push([method, ...args]);
    seen[method] = (seen[method] ?? 0) + 1;
    if (fail.includes(method) || seen[method] <= (failFirst[method] ?? 0)) throw new Error(`${method} broke`);
  };
  const merger = createMerger({
    checkName: CHECK,
    git: {
      async syncDefault() {
        record("syncDefault");
        return MERGE;
      },
      async dropBranch(branch) {
        record("dropBranch", branch);
      },
    },
    github: {
      async findPullRequest(branch) {
        record("findPullRequest", branch);
        return current;
      },
      async checkRun(sha, name) {
        record("checkRun", sha, name);
        return run;
      },
      async mergePullRequest(number, sha) {
        record("mergePullRequest", number, sha);
        current = MERGED;
        return { sha: MERGE };
      },
      async closePullRequest(number) {
        record("closePullRequest", number);
        current = CLOSED;
      },
      async deleteBranch(branch) {
        record("deleteBranch", branch);
      },
    },
  });
  const ctx: RunContext = { targetRoot: "/target", stateDir: "/state", log: (event) => events.push(event) };
  return { merger, ctx, calls, events };
}

const FIND = ["findPullRequest", BRANCH];
const DELETE = ["deleteBranch", BRANCH];
const SYNC = ["syncDefault"];
const DROP = ["dropBranch", BRANCH];

test("merge lands an open pull request that SonarQube passed, then cleans up", async () => {
  const s = setup({ pull: OPEN, run: PASSED });
  assert.deepEqual(await s.merger.merge(item, s.ctx), { commit: MERGE });
  assert.deepEqual(s.calls, [
    FIND, ["checkRun", HEAD, CHECK], ["mergePullRequest", 7, HEAD], DELETE, SYNC, DROP,
  ]);

  assert.equal(s.events.length, 1);
  const { at, ...event } = s.events[0] as LogEvent;
  assert.ok(!Number.isNaN(Date.parse(at)));
  assert.deepEqual(event, {
    runId: "",
    kind: "merge.finished",
    itemId: item.id,
    data: { number: 7, commit: MERGE },
  });
});

const notPassed: [string, CheckRun | undefined][] = [
  ["missing", undefined],
  ["in_progress", { status: "in_progress", conclusion: null }],
  ["failure", { status: "completed", conclusion: "failure" }],
  ["neutral", { status: "completed", conclusion: "neutral" }],
];
for (const [name, run] of notPassed) {
  test(`merge refuses when the check run is ${name}`, async () => {
    const s = setup(run === undefined ? { pull: OPEN } : { pull: OPEN, run });
    await assert.rejects(s.merger.merge(item, s.ctx), {
      message: "SonarQube has not passed aaaaaaa: nothing merges without it",
    });
    assert.deepEqual(s.calls, [FIND, ["checkRun", HEAD, CHECK]]);
    assert.deepEqual(s.events, []);
  });
}

test("merge on an already merged pull request does not merge again", async () => {
  const s = setup({ pull: MERGED });
  assert.deepEqual(await s.merger.merge(item, s.ctx), { commit: MERGE });
  assert.deepEqual(s.calls, [FIND, DELETE, SYNC, DROP]);
});

test("merge falls back to the head sha when GitHub gives no merge commit", async () => {
  const s = setup({ pull: { ...CLOSED, merged: true } });
  assert.deepEqual(await s.merger.merge(item, s.ctx), { commit: HEAD });
});

test("merge called twice merges once and returns the same commit", async () => {
  const s = setup({ pull: OPEN, run: PASSED });
  const first = await s.merger.merge(item, s.ctx);
  assert.deepEqual(await s.merger.merge(item, s.ctx), first);
  assert.equal(s.calls.filter(([method]) => method === "mergePullRequest").length, 1);
});

test("merge with no pull request throws", async () => {
  const s = setup();
  await assert.rejects(s.merger.merge(item, s.ctx), { message: `no pull request for ${BRANCH}` });
  assert.deepEqual(s.calls, [FIND]);
});

test("merge on a closed pull request throws", async () => {
  const s = setup({ pull: CLOSED, run: PASSED });
  await assert.rejects(s.merger.merge(item, s.ctx), { message: "pull request #7 is closed" });
  assert.deepEqual(s.calls, [FIND]);
});

test("merge logs a failed branch deletion and still returns the commit", async () => {
  const s = setup({ pull: OPEN, run: PASSED, fail: ["deleteBranch"] });
  assert.deepEqual(await s.merger.merge(item, s.ctx), { commit: MERGE });
  assert.deepEqual(s.calls.slice(-3), [DELETE, SYNC, DROP]);
  assert.deepEqual(s.events.map((event) => event.kind), ["branch.delete.failed", "merge.finished"]);
  assert.deepEqual(s.events[0]?.data, { branch: BRANCH, error: "deleteBranch broke" });
});

test("merge retries a failed syncDefault once and logs nothing when the retry works", async () => {
  const s = setup({ pull: OPEN, run: PASSED, failFirst: { syncDefault: 1 } });
  assert.deepEqual(await s.merger.merge(item, s.ctx), { commit: MERGE });
  assert.deepEqual(s.calls.slice(-3), [SYNC, SYNC, DROP]);
  assert.deepEqual(s.events.map((event) => event.kind), ["merge.finished"]);
});

test("merge logs sync.failed when syncDefault throws twice, still drops the branch and returns the commit", async () => {
  const s = setup({ pull: OPEN, run: PASSED, fail: ["syncDefault"] });
  assert.deepEqual(await s.merger.merge(item, s.ctx), { commit: MERGE });
  assert.deepEqual(s.calls.slice(-3), [SYNC, SYNC, DROP]);
  assert.deepEqual(s.events.map((event) => event.kind), ["sync.failed", "merge.finished"]);
  assert.deepEqual(s.events[0]?.data, { step: "syncDefault", error: "syncDefault broke" });
});

test("merge logs sync.failed when dropBranch throws twice and returns the commit", async () => {
  const s = setup({ pull: OPEN, run: PASSED, fail: ["dropBranch"] });
  assert.deepEqual(await s.merger.merge(item, s.ctx), { commit: MERGE });
  assert.deepEqual(s.calls.slice(-3), [SYNC, DROP, DROP]);
  assert.deepEqual(s.events.map((event) => event.kind), ["sync.failed", "merge.finished"]);
  assert.deepEqual(s.events[0]?.data, { step: "dropBranch", error: "dropBranch broke" });
});

test("merge still throws when the merge is refused, and neither sync call runs", async () => {
  const s = setup({ pull: OPEN, run: PASSED, fail: ["mergePullRequest"] });
  await assert.rejects(s.merger.merge(item, s.ctx), { message: "mergePullRequest broke" });
  assert.deepEqual(s.calls, [FIND, ["checkRun", HEAD, CHECK], ["mergePullRequest", 7, HEAD]]);
  assert.deepEqual(s.events, []);
});

test("undo closes an open pull request, deletes its branch, then drops the local one", async () => {
  const s = setup({ pull: OPEN });
  await s.merger.undo(item, s.ctx);
  assert.deepEqual(s.calls, [FIND, ["closePullRequest", 7], DELETE, DROP]);
});

test("undo on a closed pull request only deletes the branches", async () => {
  const s = setup({ pull: CLOSED });
  await s.merger.undo(item, s.ctx);
  assert.deepEqual(s.calls, [FIND, DELETE, DROP]);
});

test("undo with no pull request only drops the local branch, also when called twice", async () => {
  const s = setup();
  await s.merger.undo(item, s.ctx);
  await s.merger.undo(item, s.ctx);
  assert.deepEqual(s.calls, [FIND, DROP, FIND, DROP]);
});

test("undo called twice on an open pull request closes it once", async () => {
  const s = setup({ pull: OPEN });
  await s.merger.undo(item, s.ctx);
  await s.merger.undo(item, s.ctx);
  assert.equal(s.calls.filter(([method]) => method === "closePullRequest").length, 1);
});

test("undo on a merged pull request leaves the remote alone and syncs the local copy", async () => {
  const s = setup({ pull: MERGED });
  await s.merger.undo(item, s.ctx);
  assert.deepEqual(s.calls, [FIND, SYNC, DROP]);
});

const remoteFailures: [Method, PullRequest][] = [
  ["findPullRequest", OPEN],
  ["closePullRequest", OPEN],
  ["deleteBranch", OPEN],
  ["syncDefault", MERGED],
];
for (const [method, pull] of remoteFailures) {
  test(`undo still drops the local branch when ${method} throws, then throws that error`, async () => {
    const s = setup({ pull, fail: [method] });
    await assert.rejects(s.merger.undo(item, s.ctx), { message: `${method} broke` });
    assert.deepEqual(s.calls.at(-1), DROP);
  });
}
