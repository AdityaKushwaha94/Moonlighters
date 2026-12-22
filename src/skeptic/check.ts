// Check 3, "doubted": the Skeptic as a crew check. Plain-code rules first, then the model. It can
// only block: a missing file, a failed search, a rule match or any error all count as unsafe.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Check, CheckResult, Item, RunContext } from "../contracts.ts";
import { config } from "../scouts/config.ts";
import { askSkeptic, type SkepticOptions } from "./agent.ts";
import { blockReason, type TextHit } from "./rules.ts";

export interface SkepticCheckOptions extends SkepticOptions {
  /** Every text hit for a name across the target. Built by the Scouts; tests pass a fake. */
  searchName: (name: string, targetRoot: string) => Promise<TextHit[]>;
}

const MAX_DETAIL = 300;

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const result = (pass: boolean, detail: string): CheckResult => ({
  check: "doubted",
  pass,
  detail: detail.slice(0, MAX_DETAIL),
  at: new Date().toISOString()
});

async function judge(item: Item, ctx: RunContext, options: SkepticCheckOptions): Promise<CheckResult> {
  if (item.chore === "lint") {
    const rule = item.source.rule;
    if (item.source.tool === "ruff" && rule !== undefined && config.lint.rules.includes(rule)) {
      return result(true, `rule lint: ${rule} is on the safe list; the proof is its own re-check, the tests and SonarQube`);
    }
    return result(false, `not judged: lint rule ${rule ?? "unknown"} is not on the safe list`);
  }

  // The Skeptic can only block, so a chore it has no rule for must not pass.
  if (item.chore !== "unused-code") {
    return result(false, `not judged: the Skeptic has no rule for ${item.chore} yet`);
  }

  let fileLines: string[];
  try {
    fileLines = (await readFile(join(ctx.targetRoot, item.file), "utf8")).split("\n");
  } catch {
    return result(false, `missing evidence: cannot read ${item.file}`);
  }

  let hits: TextHit[] = [];
  if (item.symbol !== undefined) {
    try {
      hits = await options.searchName(item.symbol, ctx.targetRoot);
    } catch (error) {
      return result(false, `error: name search failed: ${message(error)}`);
    }
  }

  const evidence = { item, fileLines, hits };
  const reason = blockReason(evidence);
  if (reason !== undefined) return result(false, reason);

  const verdict = await askSkeptic(evidence, options);
  return result(verdict.pass, verdict.detail);
}

export function createSkepticCheck(options: SkepticCheckOptions): Check {
  return {
    name: "doubted",
    async run(item: Item, ctx: RunContext): Promise<CheckResult> {
      try {
        return await judge(item, ctx, options);
      } catch (error) {
        return result(false, `error: ${message(error)}`);
      }
    }
  };
}
