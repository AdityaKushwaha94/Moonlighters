import type { Item, Scout } from "../contracts.ts";
import { config } from "./config.ts";
import { exec } from "./exec.ts";
import { parseGrepRows } from "./grep-rows.ts";

export function parseSkippedTests(out: string): Item[] {
  const updatedAt = new Date().toISOString();
  return parseGrepRows(out).map(({ file, line, text }) => ({
    id: `skipped-test:${file}:${line}`,
    chore: "skipped-test",
    mode: "report",
    file,
    startLine: line,
    endLine: line,
    source: { tool: "git grep", rule: "pytest-skip", message: text.trim() },
    status: "queued",
    attempts: 0,
    checks: [],
    updatedAt
  }));
}

export const skippedTestsScout: Scout = {
  chore: "skipped-test",
  async find(targetRoot) {
    const { pattern, paths } = config.skippedTests;
    const command = ["git", "grep", "-nE", "-z", "-I", "--no-color", "-e", pattern, "--", ...paths];
    // git grep exits 1 when nothing matched.
    return parseSkippedTests(await exec(command, targetRoot, [0, 1]));
  }
};
