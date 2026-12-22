import type { Item, Scout } from "../contracts.ts";
import { config } from "./config.ts";
import { exec } from "./exec.ts";

// Variables and attributes are left out on purpose: they are never matched.
const LINE = /^(.+?):(\d+): (unused (function|method|class|property) '([^']+)' \(\d+% confidence\))$/;

export function parseVulture(text: string): Item[] {
  const updatedAt = new Date().toISOString();
  const items: Item[] = [];
  for (const row of text.split(/\r?\n/)) {
    const match = LINE.exec(row);
    if (!match) continue;
    const [, file = "", line = "", message = "", kind = "", symbol = ""] = match;
    if (!file.startsWith(`${config.sourceDir}/`)) continue;
    items.push({
      id: `unused-code:${file}:${line}`,
      chore: "unused-code",
      mode: "fix",
      file,
      startLine: Number(line),
      endLine: Number(line),
      symbol,
      source: { tool: "vulture", rule: kind, message },
      status: "queued",
      attempts: 0,
      checks: [],
      updatedAt
    });
  }
  return items;
}

export const unusedCodeScout: Scout = {
  chore: "unused-code",
  async find(targetRoot) {
    // vulture exits 3 when it found unused code.
    return parseVulture(await exec(config.unusedCode.command, targetRoot, [0, 3]));
  }
};
