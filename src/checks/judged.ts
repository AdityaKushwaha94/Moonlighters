import type { Check, CheckResult, Item, RunContext } from "../contracts.ts";
import { branchFor } from "../fix/git.ts";
import type { TargetGit } from "../fix/git.ts";
import type { GitHub, PullRequest } from "../fix/github.ts";
import type { Sonar } from "../fix/sonar.ts";

export interface JudgedDeps {
  git: Pick<TargetGit, "commit" | "push">;
  github: Pick<GitHub, "findPullRequest" | "openPullRequest" | "checkRun">;
  sonar: Pick<Sonar, "pullRequestGate" | "pullRequestIssues" | "analysedCommit">;
  defaultBranch: string;
  checkName: string;
  timeoutMs: number;
  pollMs: number;
  sleep?: (ms: number) => Promise<void>;     // default: a real timer
  now?: () => number;                        // default: Date.now
}

type Verdict = { pass: boolean; detail: string };

const SHORT_SHA = 7;
const UPSTREAM_NOTE = "Opened by the Night Janitor inside our fork. It is never opened against the upstream project.";

const failed = (detail: string): Verdict => ({ pass: false, detail });

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function what(item: Item): string {
  if (item.chore === "commented-code") return "commented-out code";
  if (item.chore === "unused-code") return `unused ${item.symbol ?? "code"}`;
  if (item.chore === "lint") return item.source.rule ?? "a lint finding";
  return item.chore;
}

function verb(item: Item): string {
  return item.chore === "commented-code" || item.chore === "unused-code" ? "remove" : "fix";
}

function finding(item: Item): string[] {
  const message = item.source.message;
  return item.chore === "lint" && message !== undefined && message !== "" ? [`Finding: ${message}`] : [];
}

function foundBy(item: Item): string {
  return `${item.source.tool} ${item.source.rule ?? ""}`.trimEnd();
}

export function commitMessage(item: Item): string {
  return [
    `chore(janitor): ${verb(item)} ${what(item)} in ${item.file}`,
    "",
    `Item: ${item.id}`,
    `Found by: ${foundBy(item)}`,
    ...finding(item)
  ].join("\n");
}

export function pullRequestText(item: Item): { title: string; body: string } {
  const lines = [
    `Item: ${item.id}`,
    `Found by: ${foundBy(item)}`,
    ...finding(item),
    "",
    ...item.checks.map((c) => `${c.check}: ${c.pass ? "pass" : "fail"}, ${c.detail}`),
    "",
    UPSTREAM_NOTE
  ];
  return {
    title: `Night Janitor: ${verb(item)} ${what(item)} in ${item.file}:${item.startLine}`,
    body: lines.join("\n")
  };
}

export function judgedCheck(deps: JudgedDeps): Check {
  const sleep = deps.sleep ?? defaultSleep;
  const now = deps.now ?? Date.now;

  async function pullRequestFor(item: Item, branch: string, sha: string): Promise<PullRequest> {
    const found = await deps.github.findPullRequest(branch);
    if (found !== undefined && (found.state === "open" || (found.merged && found.headSha === sha))) return found;
    const text = pullRequestText(item);
    return deps.github.openPullRequest({ branch, base: deps.defaultBranch, title: text.title, body: text.body });
  }

  /** Polls until SonarQube's check run for `sha` is done and its analysis is of `sha`. */
  async function awaitVerdict(sha: string, number: number): Promise<Verdict | undefined> {
    const started = now();
    for (;;) {
      const run = await deps.github.checkRun(sha, deps.checkName);
      if (run !== undefined && run.status === "completed") {
        if (run.conclusion !== "success") {
          return failed(`SonarQube check ${run.conclusion ?? "unknown"} on pull request #${number}`);
        }
        if ((await deps.sonar.analysedCommit(number)) === sha) return undefined;
      }
      if (now() - started >= deps.timeoutMs) {
        const seconds = Math.round(deps.timeoutMs / 1000);
        return failed(`SonarQube gave no verdict on ${sha.slice(0, SHORT_SHA)} within ${seconds} s`);
      }
      await sleep(deps.pollMs);
    }
  }

  async function judge(item: Item, ctx: RunContext): Promise<Verdict> {
    const branch = branchFor(item);
    const sha = await deps.git.commit(item.file, commitMessage(item));
    await deps.git.push(branch);

    const pullRequest = await pullRequestFor(item, branch, sha);
    const number = pullRequest.number;
    if (pullRequest.merged) return { pass: true, detail: `already merged as pull request #${number}` };
    ctx.log({
      at: new Date().toISOString(),
      runId: "",
      kind: "pull-request.ready",
      itemId: item.id,
      data: { number, url: pullRequest.url, sha }
    });

    const early = await awaitVerdict(sha, number);
    if (early !== undefined) return early;

    const gate = await deps.sonar.pullRequestGate(number);
    if (gate.status !== "OK") {
      const bad = gate.conditions.filter((c) => c.status !== "OK").map((c) => `${c.metric} ${c.status}`);
      const named = bad.length > 0 ? `: ${bad.join(", ")}` : "";
      return failed(`quality gate ${gate.status} on pull request #${number}${named}`);
    }

    const issues = await deps.sonar.pullRequestIssues(number);
    if (issues.total !== 0) {
      const first = issues.first[0];
      const where = first === undefined
        ? ""
        : `, first: ${first.rule} at ${first.file}${first.line === undefined ? "" : `:${first.line}`}`;
      return failed(`${issues.total} new issues on pull request #${number}${where}`);
    }

    return { pass: true, detail: `quality gate OK, 0 new issues, pull request #${number}` };
  }

  return {
    name: "judged",
    async run(item: Item, ctx: RunContext): Promise<CheckResult> {
      let verdict: Verdict;
      try {
        verdict = await judge(item, ctx);
      } catch (error) {
        verdict = failed(`judged error: ${message(error)}`);
      }
      return { check: "judged", pass: verdict.pass, detail: verdict.detail, at: new Date().toISOString() };
    }
  };
}
