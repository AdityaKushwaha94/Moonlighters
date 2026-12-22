// Wires the fix area from the environment alone: one place builds every part the engine needs.
import type { Check, Scout } from "../contracts.ts";
import type { Merger, Remover } from "../engine/crew.ts";
import { boundsCheck } from "../checks/bounds.ts";
import { judgedCheck } from "../checks/judged.ts";
import { provenCheck } from "../checks/proven.ts";
import { scouts } from "../scouts/index.ts";
import { loadFixConfig, safeRoot } from "./config.ts";
import type { FixConfig } from "./config.ts";
import { exec as defaultExec } from "./exec.ts";
import type { Exec } from "./exec.ts";
import { createTargetGit } from "./git.ts";
import { createGitHub } from "./github.ts";
import { createMerger } from "./merger.ts";
import { createRemover } from "./remover.ts";
import { createSonar } from "./sonar.ts";
import { runTirion } from "./tirion.ts";

export interface FixParts {
  config: FixConfig;
  remover: Remover;
  merger: Merger;
  checks: { "in-bounds": Check; proven: Check; judged: Check };
  baseCommit(targetRoot: string): Promise<string>;
  baseline(): Promise<Record<string, string>>;
}

export interface FixOverrides {
  exec?: Exec;
  fetch?: typeof fetch;
  scouts?: Scout[];
}

export function createFixParts(
  env: Record<string, string | undefined>,
  targetRoot: string,
  overrides: FixOverrides = {},
): FixParts {
  const config = loadFixConfig(env);
  const configured = env["JANITOR_TARGET_PATH"]?.trim();
  const root = safeRoot(targetRoot, configured === undefined || configured === "" ? process.cwd() : configured);
  const exec = overrides.exec ?? defaultExec;

  const git = createTargetGit({
    root,
    defaultBranch: config.target.defaultBranch,
    token: config.github.token,
    exec,
  });
  const github = createGitHub({
    owner: config.target.owner,
    repo: config.target.repo,
    token: config.github.token,
    apiUrl: config.github.apiUrl,
    fetch: overrides.fetch,
  });
  const sonar = createSonar({
    organization: config.sonar.organization,
    projectKey: config.sonar.projectKey,
    token: config.sonar.token,
    baseUrl: config.sonar.baseUrl,
    fetch: overrides.fetch,
  });

  const remover = createRemover({
    targetRoot: root,
    git,
    runTirion: (instructionFile, workingCopy) =>
      runTirion(instructionFile, workingCopy, { ...config.tirion, source: env, exec }),
    exec,
    formatCommand: config.commands.format,
  });

  const merger = createMerger({ git, github, checkName: config.sonar.checkName });

  return {
    config,
    remover,
    merger,
    checks: {
      "in-bounds": boundsCheck({
        changes: () => git.changes(),
        limits: { maxDeletedLines: config.limits.maxDeletedLines },
      }),
      proven: provenCheck({
        targetRoot: root,
        scouts: overrides.scouts ?? scouts,
        exec,
        commands: config.commands,
        testTimeoutMs: config.limits.testTimeoutMs,
        knownFailures: config.knownFailures,
      }),
      judged: judgedCheck({
        git,
        github,
        sonar,
        defaultBranch: config.target.defaultBranch,
        checkName: config.sonar.checkName,
        timeoutMs: config.limits.judgeTimeoutMs,
        pollMs: config.limits.judgePollMs,
      }),
    },
    baseCommit: () => git.syncDefault(),
    baseline: () => sonar.baseline(),
  };
}
