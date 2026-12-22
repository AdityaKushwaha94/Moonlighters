import { createHash } from "node:crypto";
import type { Item } from "../contracts.ts";
import { cleanEnv, exec as defaultExec } from "./exec.ts";
import type { Exec, ExecResult } from "./exec.ts";

export function branchFor(item: Pick<Item, "id" | "chore">): string {
  const digest = createHash("sha1").update(item.id).digest("hex").slice(0, 12);
  return `janitor/${item.chore}-${digest}`;
}

export interface TargetGit {
  reset(): Promise<void>;
  startBranch(branch: string): Promise<void>;
  changes(): Promise<{ status: string; diff: string }>;
  commit(file: string, message: string): Promise<string>;
  head(): Promise<string>;
  push(branch: string): Promise<void>;
  syncDefault(): Promise<string>;
  dropBranch(branch: string): Promise<void>;
}

export interface TargetGitOptions {
  root: string; // the target working copy
  defaultBranch: string; // "mealie-next" for our fork
  token?: string; // GitHub token for push and fetch
  remote?: string; // default "origin"
  exec?: Exec; // from ./exec.ts
}

export function createTargetGit(options: TargetGitOptions): TargetGit {
  const { root, defaultBranch, token } = options;
  const remote = options.remote ?? "origin";
  const run = options.exec ?? defaultExec;

  function authEnv(): Record<string, string> | undefined {
    if (token === undefined || token === "") return undefined;
    const encoded = Buffer.from(`x-access-token:${token}`).toString("base64");
    return cleanEnv({
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
      GIT_CONFIG_VALUE_0: `Authorization: Basic ${encoded}`,
    });
  }

  async function raw(args: string[], env?: Record<string, string>): Promise<ExecResult> {
    return run(["git", ...args], env === undefined ? { cwd: root } : { cwd: root, env });
  }

  function failure(args: string[], result: ExecResult): Error {
    return new Error(`git ${args[0]} failed: ${result.stderr.slice(-300)}`);
  }

  async function git(args: string[], env?: Record<string, string>): Promise<ExecResult> {
    const result = await raw(args, env);
    if (result.code !== 0) throw failure(args, result);
    return result;
  }

  async function head(): Promise<string> {
    return (await git(["rev-parse", "HEAD"])).stdout.trim();
  }

  async function reset(): Promise<void> {
    await git(["checkout", "-f", defaultBranch]);
    await git(["reset", "--hard"]);
    await git(["clean", "-fd"]);
  }

  return {
    reset,

    async startBranch(branch) {
      await reset();
      await git(["switch", "-C", branch]);
    },

    async changes() {
      const status = await git(["status", "--porcelain=v1", "--untracked-files=all"]);
      const diff = await git(["diff", "--no-color", "-U0", "HEAD"]);
      return { status: status.stdout, diff: diff.stdout };
    },

    async commit(file, message) {
      await git(["add", "--", file]);
      const staged = await raw(["diff", "--cached", "--quiet"]);
      if (staged.code === 1) {
        await git(["commit", "-m", message]);
      } else if (staged.code !== 0) {
        throw failure(["diff"], staged);
      }
      return head();
    },

    head,

    async push(branch) {
      await git(["push", "--force", remote, `${branch}:${branch}`], authEnv());
    },

    async syncDefault() {
      await git(["fetch", remote, defaultBranch], authEnv());
      await git(["checkout", "-f", defaultBranch]);
      await git(["reset", "--hard", `${remote}/${defaultBranch}`]);
      await git(["clean", "-fd"]);
      return head();
    },

    async dropBranch(branch) {
      await reset();
      const exists = await raw(["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]);
      if (exists.code === 0) await git(["branch", "-D", branch]);
    },
  };
}
