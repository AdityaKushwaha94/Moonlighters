import { readFile, realpath } from "node:fs/promises";
import { relative, resolve } from "node:path";
import type { Item, Scout } from "../contracts.ts";
import { config } from "./config.ts";
import { exec } from "./exec.ts";

interface RuffHit {
  filename: string;
  message: string;
  location: { row: number };
  end_location: { row: number };
}

/** One Item per run of hits on consecutive rows of one file. */
export function parseRuffEra001(json: string, targetRoot: string): Item[] {
  const hits = (JSON.parse(json) as RuffHit[])
    .map((hit) => ({ ...hit, file: relative(targetRoot, resolve(targetRoot, hit.filename)) }))
    .sort((a, b) => a.file.localeCompare(b.file) || a.location.row - b.location.row);

  const updatedAt = new Date().toISOString();
  const items: Item[] = [];
  for (const hit of hits) {
    const last = items.at(-1);
    if (last && last.file === hit.file && hit.location.row <= last.endLine + 1) {
      last.endLine = Math.max(last.endLine, hit.end_location.row);
      continue;
    }
    items.push({
      id: `commented-code:${hit.file}:${hit.location.row}`,
      chore: "commented-code",
      mode: "fix",
      file: hit.file,
      startLine: hit.location.row,
      endLine: hit.end_location.row,
      source: { tool: "ruff", rule: "ERA001", message: hit.message },
      status: "queued",
      attempts: 0,
      checks: [],
      updatedAt
    });
  }
  return items;
}

/** Drops every item with a marker comment on any of its lines: no test catches that deletion. */
export function dropMarkers(
  items: Item[],
  lineText: (file: string, line: number) => string,
  markers: string[]
): Item[] {
  const patterns = markers.map((source) => new RegExp(source));
  return items.filter((item) => {
    for (let line = item.startLine; line <= item.endLine; line++) {
      const text = lineText(item.file, line);
      if (patterns.some((pattern) => pattern.test(text))) return false;
    }
    return true;
  });
}

/** A file that is gone has no lines. Any other read error fails the scout. */
async function readLines(path: string): Promise<string[]> {
  try {
    return (await readFile(path, "utf8")).split(/\r?\n/);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export const commentedCodeScout: Scout = {
  chore: "commented-code",
  async find(targetRoot) {
    // ruff reports resolved paths, so symlinks in targetRoot must be resolved too.
    const root = await realpath(targetRoot);
    const items = parseRuffEra001(await exec(config.commentedCode.command, root, [0, 1]), root);
    const lines = new Map<string, string[]>();
    for (const file of new Set(items.map((item) => item.file))) {
      lines.set(file, await readLines(resolve(root, file)));
    }
    return dropMarkers(items, (file, line) => lines.get(file)?.[line - 1] ?? "", config.commentedCode.markers);
  }
};
