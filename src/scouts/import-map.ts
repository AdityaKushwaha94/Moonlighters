import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { exec } from "./exec.ts";

// The lookahead stops the two space runs from sharing a long blank line between them.
const FROM = /^[ \t]*from[ \t]+(?=[.A-Za-z_])(\.*)((?:[A-Za-z_]\w*)(?:\.[A-Za-z_]\w*)*)?[ \t]+import\b[ \t]*(\([^)]*\)|[^\s;(][^\n;]*)/gm;
const IMPORT = /^[ \t]*import[ \t]+([^\s;][^\n;]*)/gm;

/** "(x, y as z)" -> ["x", "y"] */
const names = (list: string): string[] =>
  list
    .replace(/[()]/g, "")
    .split(",")
    .map((part) => part.trim().split(/\s+/)[0] ?? "")
    .filter(Boolean);

// ponytail: regex, not a Python parser. It misses dynamic imports and star re-exports. Use the ast module through uv if ordering ever needs to be exact.
export function buildImportMap(sources: Record<string, string>): Record<string, string[]> {
  const importers = new Map(Object.keys(sources).map((file) => [file, new Set<string>()]));
  const resolve = (parts: string[]): string | undefined => {
    const path = parts.join("/");
    const candidates = path ? [`${path}.py`, `${path}/__init__.py`] : ["__init__.py"];
    return candidates.find((candidate) => importers.has(candidate));
  };

  for (const [file, source] of Object.entries(sources)) {
    const record = (target: string | undefined): void => {
      if (target !== undefined && target !== file) importers.get(target)?.add(file);
    };
    // Comments may hold ")" inside a parenthesised list; backslashes continue a line.
    const code = source.replace(/#.*/g, "").replace(/\\\r?\n/g, " ");

    for (const [, list = ""] of code.matchAll(IMPORT)) {
      for (const name of names(list)) record(resolve(name.split(".")));
    }

    for (const [, dots = "", module = "", list = ""] of code.matchAll(FROM)) {
      let base: string[] = [];
      if (dots) {
        const folder = file.split("/").slice(0, -1);
        const depth = folder.length - (dots.length - 1);
        if (depth < 0) continue; // above the target root
        base = folder.slice(0, depth);
      }
      const parts = [...base, ...module.split(".").filter(Boolean)];
      for (const name of names(list)) record(resolve([...parts, name]) ?? resolve(parts));
    }
  }

  return Object.fromEntries([...importers].map(([file, set]) => [file, [...set].sort((a, b) => a.localeCompare(b))]));
}

/** The import map of the target's tracked Python files. */
export async function importMap(targetRoot: string): Promise<Record<string, string[]>> {
  const out = await exec(["git", "ls-files", "-z", "--", "*.py"], targetRoot);
  const sources: Record<string, string> = {};
  // One at a time: a large target would otherwise run out of file descriptors.
  for (const file of out.split("\0").filter(Boolean)) {
    sources[file] = await readFile(join(targetRoot, file), "utf8");
  }
  return buildImportMap(sources);
}
