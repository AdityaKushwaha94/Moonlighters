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

type Range = { name: string; first: number; def: number; end: number };

/** Gives each item the range of its definition. Vulture reports the first decorator line or the
 *  `def` line. An item with no match is dropped: never guess a range. */
export function withRanges(items: Item[], ranges: Record<string, Range[]>): Item[] {
  return items.flatMap((item) => {
    const range = ranges[item.file]?.find(
      ({ name, first, def }) => name === item.symbol && (item.startLine === first || item.startLine === def)
    );
    return range ? [{ ...item, startLine: range.first, endLine: range.end }] : [];
  });
}

export const unusedCodeScout: Scout = {
  chore: "unused-code",
  async find(targetRoot) {
    // vulture exits 3 when it found unused code.
    const items = parseVulture(await exec(config.unusedCode.command, targetRoot, [0, 3]));
    if (items.length === 0) return [];
    const files = [...new Set(items.map((item) => item.file))];
    const ranges = await exec([...config.unusedCode.rangesCommand, ...files], targetRoot);
    return withRanges(items, JSON.parse(ranges) as Record<string, Range[]>);
  }
};
