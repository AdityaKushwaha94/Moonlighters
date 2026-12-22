// The Remover: the only step that changes the target. It hands Tirion one instruction. Our code
// prepares the branch before and runs the formatter after.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { Item } from "../contracts.ts";
import type { Remover } from "../engine/crew.ts";
import type { Exec } from "./exec.ts";
import { branchFor } from "./git.ts";
import type { TargetGit } from "./git.ts";
import type { TirionOutcome } from "./tirion.ts";

export interface RemoverDeps {
  targetRoot: string; // already checked by safeRoot
  git: Pick<TargetGit, "startBranch">;
  runTirion: (instructionFile: string, workingCopy: string) => Promise<TirionOutcome>;
  exec: Exec;
  formatCommand: string[]; // "{file}" becomes item.file
}

const DELETION_RULE = "Delete only what is named above. Do not add, move or rewrite any other line.";
const FIX_RULE =
  "Change only what this finding needs. Do not touch any other line, " +
  "and do not add comments that explain the change.";

function rulesFor(chore: Item["chore"]): string[] {
  const deletes = chore === "commented-code" || chore === "unused-code";
  return [
    "Change only this one file. Do not create, rename or delete any file.",
    deletes ? DELETION_RULE : FIX_RULE,
    "Do not run any command: no tests, no git, no formatter, no package manager.",
    "If what you find at those lines is not what is described, change nothing and say why.",
  ];
}

function task(item: Item): string {
  const { file, startLine, endLine, symbol } = item;
  const { tool, rule, message } = item.source;
  if (item.chore === "commented-code") {
    const flaggedBy = rule === undefined ? tool : `${tool} rule ${rule}`;
    return (
      `In the file \`${file}\`, delete lines ${startLine} to ${endLine}, both included. ` +
      `They are commented-out code, flagged by ${flaggedBy}.`
    );
  }
  if (item.chore === "unused-code") {
    // Without a name Tirion would have to guess what to delete.
    if (symbol === undefined) throw new Error(`no symbol to delete for ${item.id}`);
    return (
      `In the file \`${file}\`, delete the whole ${rule ?? "definition"} \`${symbol}\` that starts at line ` +
      `${startLine}, with its decorators and its docstring. Nothing uses it: flagged by ${tool}.`
    );
  }
  const finding = message ?? rule;
  if (finding === undefined) throw new Error(`no finding to describe for ${item.id}`);
  return `In the file \`${file}\`, fix this finding at line ${startLine}: ${finding}.`;
}

export function instructionFor(item: Item): string {
  return [task(item), "", "Rules:", "", ...rulesFor(item.chore).map((rule) => `- ${rule}`), ""].join("\n");
}

export function createRemover(deps: RemoverDeps): Remover {
  return {
    async remove(item, ctx) {
      const branch = branchFor(item);
      await deps.git.startBranch(branch);

      const file = resolve(ctx.stateDir, "instructions", `${branch.replaceAll("/", "_")}.md`);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, instructionFor(item), "utf8");

      const outcome = await deps.runTirion(file, deps.targetRoot);
      ctx.log({
        at: new Date().toISOString(),
        runId: "",
        kind: "tirion.finished",
        itemId: item.id,
        data: { outcome: outcome.kind, exitCode: outcome.exitCode, seconds: outcome.seconds },
      });
      if (outcome.kind !== "completed") throw new Error(`Tirion ${outcome.kind}: ${outcome.detail}`);

      // A replacer function, so a "$" in a file name is taken literally.
      const command = deps.formatCommand.map((part) => part.replaceAll("{file}", () => item.file));
      const formatted = await deps.exec(command, { cwd: deps.targetRoot });
      if (formatted.code !== 0 || formatted.timedOut) {
        const output = `${formatted.stdout}${formatted.stderr}`.trim();
        throw new Error(`formatter failed: ${output.slice(-300)}`);
      }
    },
  };
}
