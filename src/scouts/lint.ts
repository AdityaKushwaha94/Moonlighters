import { realpath } from "node:fs/promises";
import { relative, resolve } from "node:path";
import type { Item, Scout } from "../contracts.ts";
import { config } from "./config.ts";
import { exec } from "./exec.ts";

interface RuffLintHit {
  code: string | null;
  filename: string;
  message: string;
  location: { row: number };
  end_location: { row: number };
}

/** One Item per file and row, for the configured rules only. The first code on a row wins. */
export function parseRuffLint(json: string, targetRoot: string): Item[] {
  const hits = (JSON.parse(json) as RuffLintHit[])
    .filter((hit) => hit.code !== null && config.lint.rules.includes(hit.code))
    .map((hit) => ({ ...hit, code: hit.code as string, file: relative(targetRoot, resolve(targetRoot, hit.filename)) }))
    .sort((a, b) => a.file.localeCompare(b.file) || a.location.row - b.location.row || a.code.localeCompare(b.code));

  const updatedAt = new Date().toISOString();
  const items: Item[] = [];
  for (const hit of hits) {
    const last = items.at(-1);
    if (last && last.file === hit.file && last.startLine === hit.location.row) continue;
    items.push({
      id: `lint:${hit.file}:${hit.location.row}`,
      chore: "lint",
      mode: "fix",
      file: hit.file,
      startLine: hit.location.row,
      endLine: Math.max(hit.location.row, hit.end_location.row),
      source: { tool: "ruff", rule: hit.code, message: hit.message },
      status: "queued",
      attempts: 0,
      checks: [],
      updatedAt
    });
  }
  return items;
}

export const lintScout: Scout = {
  chore: "lint",
  async find(targetRoot) {
    // ruff reports resolved paths, so symlinks in targetRoot must be resolved too.
    const root = await realpath(targetRoot);
    const rules = config.lint.rules.join(",");
    const command = config.lint.command.map((part) => part.replaceAll("{rules}", rules));
    return parseRuffLint(await exec(command, root, [0, 1]), root);
  }
};
