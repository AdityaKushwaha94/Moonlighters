// The Merger: the last step of an item. It lands the pull request in our fork, only when SonarQube
// has passed that exact commit, or puts everything back. Both are safe to call twice.
import type { RunContext } from "../contracts.ts";
import type { Merger } from "../engine/crew.ts";
import { branchFor } from "./git.ts";
import type { TargetGit } from "./git.ts";
import type { GitHub, PullRequest } from "./github.ts";

export interface MergerDeps {
  git: Pick<TargetGit, "syncDefault" | "dropBranch">;
  github: Pick<GitHub, "findPullRequest" | "checkRun" | "mergePullRequest" | "closePullRequest" | "deleteBranch">;
  checkName: string; // "SonarCloud Code Analysis"
}

export function createMerger(deps: MergerDeps): Merger {
  const { git, github, checkName } = deps;

  async function land(found: PullRequest): Promise<string> {
    if (found.merged) return found.mergeCommitSha ?? found.headSha;
    if (found.state === "closed") throw new Error(`pull request #${found.number} is closed`);
    const run = await github.checkRun(found.headSha, checkName);
    if (run?.status !== "completed" || run.conclusion !== "success") {
      throw new Error(`SonarQube has not passed ${found.headSha.slice(0, 7)}: nothing merges without it`);
    }
    // GitHub refuses the merge if the head has moved since the check.
    return (await github.mergePullRequest(found.number, found.headSha)).sha;
  }

  async function undoRemote(branch: string): Promise<void> {
    const found = await github.findPullRequest(branch);
    if (found === undefined) return;
    if (found.merged) {
      // The change is in the fork, so the local copy must match it.
      await git.syncDefault();
      return;
    }
    if (found.state === "open") await github.closePullRequest(found.number);
    await github.deleteBranch(branch);
  }

  return {
    async merge(item, ctx) {
      const log = (kind: string, data: Record<string, unknown>): void => logEvent(ctx, item.id, kind, data);
      const branch = branchFor(item);
      const found = await github.findPullRequest(branch);
      if (found === undefined) throw new Error(`no pull request for ${branch}`);
      const commit = await land(found);

      // Run a local clean-up step, once more if it throws; a second failure is logged and ignored.
      async function tolerate(step: string, run: () => Promise<unknown>): Promise<void> {
        try {
          await run();
        } catch {
          try {
            await run();
          } catch (error) {
            log("sync.failed", { step, error: error instanceof Error ? error.message : String(error) });
          }
        }
      }

      try {
        await github.deleteBranch(branch);
      } catch (error) {
        // The change has landed: a leftover branch is not a reason to fail the item.
        log("branch.delete.failed", { branch, error: error instanceof Error ? error.message : String(error) });
      }
      // The change has landed: nothing from here on may fail the step.
      await tolerate("syncDefault", () => git.syncDefault());
      await tolerate("dropBranch", () => git.dropBranch(branch));
      log("merge.finished", { number: found.number, commit });
      return { commit };
    },

    async undo(item) {
      const branch = branchFor(item);
      try {
        await undoRemote(branch);
      } finally {
        // The working copy is put back even when GitHub is unreachable; the error follows after.
        await git.dropBranch(branch);
      }
    },
  };
}

function logEvent(ctx: RunContext, itemId: string, kind: string, data: Record<string, unknown>): void {
  ctx.log({ at: new Date().toISOString(), runId: "", kind, itemId, data });
}
