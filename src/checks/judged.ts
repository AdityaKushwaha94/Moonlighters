import { setTimeout as delay } from "node:timers/promises";
import type { Check, CheckResult, Item, RunContext } from "../contracts.ts";
import { branchFor } from "../fix/git.ts";
import type { TargetGit } from "../fix/git.ts";
import type { GitHub } from "../fix/github.ts";
import type { Gate, IssueList, Sonar } from "../fix/sonar.ts";

export interface JudgedDeps {
  git: Pick<TargetGit, "commit" | "push">;
  github: Pick<GitHub, "findPullRequest" | "openPullRequest" | "checkRun">;
  sonar: Pick<Sonar, "pullRequestGate" | "pullRequestIssues" | "analysedCommit">;
  defaultBranch: string;                      // the fork's default branch, the base of every pull request
  checkName: string;                          // the GitHub check run SonarQube Cloud reports as
  timeoutMs: number;
  pollMs: number;
  sleep?: (ms: number) => Promise<void>;      // default: a real timer
  now?: () => number;                         // default: Date.now
}

type Verdict = { pass: boolean; detail: string };

const failed = (detail: string): Verdict => ({ pass: false, detail });

const SHORT_SHA_CHARS = 7;
const FOOTER = "Opened by the Night Janitor inside our fork. It is never opened against the upstream project.";

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function what(item: Item): string {
  if (item.chore === "commented-code") return "commented-out code";
  if (item.chore === "unused-code") return `unused ${item.symbol ?? "code"}`;
  return item.chore;
}

function foundBy(item: Item): string {
  return `Found by: ${item.source.tool} ${item.source.rule ?? ""}`.trimEnd();
}

export function commitMessage(item: Item): string {
  return [
    `chore(janitor): remove ${what(item)} in ${item.file}`,
    "",
    `Item: ${item.id}`,
    foundBy(item)
  ].join("\n");
}

export function pullRequestText(item: Item): { title: string; body: string } {
  const lines = [`Item: ${item.id}`, foundBy(item), ""];
  if (item.checks.length > 0) {
    for (const c of item.checks) lines.push(`- ${c.check}: ${c.pass ? "pass" : "fail"}, ${oneLine(c.detail)}`);
    lines.push("");
  }
  lines.push(FOOTER);
  return {
    title: `Night Janitor: remove ${what(item)} in ${item.file}:${item.startLine}`,
    body: lines.join("\n")
  };
}

function gateFailure(gate: Gate): string {
  const bad = gate.conditions
    .filter((c) => c.status !== "OK")
    .map((c) => (c.actual === undefined ? c.metric : `${c.metric} (actual ${c.actual})`));
  const text = `quality gate ${gate.status}`;
  return bad.length > 0 ? `${text}: ${bad.join(", ")}` : text;
}

function issuesFailure(issues: IssueList): string {
  const text = `${issues.total} new ${issues.total === 1 ? "issue" : "issues"}`;
  const first = issues.first[0];
  if (first === undefined) return text;
  const place = first.line === undefined ? first.file : `${first.file}:${first.line}`;
  return `${text}, first: ${first.rule} at ${place}`;
}

export function judgedCheck(deps: JudgedDeps): Check {
  const { git, github, sonar } = deps;
  const sleep = deps.sleep ?? ((ms: number) => delay(ms));
  const now = deps.now ?? Date.now;

  /** Asks until there is an answer; undefined when the deadline passes first. */
  async function poll<T>(started: number, ask: () => Promise<T | undefined>): Promise<T | undefined> {
    for (;;) {
      const answer = await ask();
      if (answer !== undefined) return answer;
      if (now() - started >= deps.timeoutMs) return undefined;
      await sleep(deps.pollMs);
    }
  }

  async function judge(item: Item, ctx: RunContext): Promise<Verdict> {
    const branch = branchFor(item);
    const sha = await git.commit(item.file, commitMessage(item));
    await git.push(branch);

    const found = await github.findPullRequest(branch);
    if (found?.merged) return { pass: true, detail: `already merged as pull request #${found.number}` };
    const pullRequest = found?.state === "open"
      ? found
      : await github.openPullRequest({ branch, base: deps.defaultBranch, ...pullRequestText(item) });
    const { number, url } = pullRequest;
    ctx.log({
      at: new Date().toISOString(),
      runId: "",
      kind: "pull-request.ready",
      itemId: item.id,
      data: { number, url, sha }
    });

    const started = now();
    const noVerdict = failed(
      `SonarQube gave no verdict on ${sha.slice(0, SHORT_SHA_CHARS)} within ${Math.round(deps.timeoutMs / 1000)} s`
    );
    const checkRun = await poll(started, async () => {
      const latest = await github.checkRun(sha, deps.checkName);
      return latest?.status === "completed" ? latest : undefined;
    });
    if (checkRun === undefined) return noVerdict;
    if (checkRun.conclusion !== "success") {
      return failed(`SonarQube check ${checkRun.conclusion} on pull request #${number}`);
    }

    // The gate and the issues are asked per pull request, so they must be about this very commit.
    const analysed = await poll(started, async () => {
      const commit = await sonar.analysedCommit(number);
      return commit === sha ? commit : undefined;
    });
    if (analysed === undefined) return noVerdict;

    const gate = await sonar.pullRequestGate(number);
    if (gate.status !== "OK") return failed(gateFailure(gate));
    const issues = await sonar.pullRequestIssues(number);
    if (issues.total !== 0) return failed(issuesFailure(issues));
    return { pass: true, detail: `quality gate OK, 0 new issues, pull request #${number}` };
  }

  return {
    name: "judged",
    async run(item: Item, ctx: RunContext): Promise<CheckResult> {
      let verdict: Verdict;
      try {
        verdict = await judge(item, ctx);
      } catch (error) {
        verdict = failed(errorText(error));
      }
      return { check: "judged", pass: verdict.pass, detail: verdict.detail, at: new Date().toISOString() };
    }
  };
}
