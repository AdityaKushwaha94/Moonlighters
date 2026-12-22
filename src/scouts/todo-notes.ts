import type { Item, Scout } from "../contracts.ts";
import { config } from "./config.ts";
import { exec } from "./exec.ts";

// `git grep -z` ends the path and the line number with NUL, so a path may hold a colon.
const ROW = /([^\0]+)\0(\d+)\0([^\n]*)\n?/g;

export function parseTodoNotes(out: string, dateOf: (file: string, line: number) => string | undefined): Item[] {
  const updatedAt = new Date().toISOString();
  return [...out.matchAll(ROW)].map(([, file = "", line = "", text = ""]) => {
    const date = dateOf(file, Number(line));
    return {
      id: `todo-note:${file}:${line}`,
      chore: "todo-note",
      mode: "report",
      file,
      startLine: Number(line),
      endLine: Number(line),
      source: { tool: "git grep", rule: "todo-note", message: date ? `${date} ${text.trim()}` : text.trim() },
      status: "queued",
      attempts: 0,
      checks: [],
      updatedAt
    };
  });
}

/** The UTC day the line was last written, or undefined: a missing age must not lose the note. */
async function blameDate(file: string, line: number, targetRoot: string): Promise<string | undefined> {
  try {
    const out = await exec(["git", "blame", "--porcelain", "-L", `${line},${line}`, "--", file], targetRoot);
    const seconds = /^author-time (\d+)$/m.exec(out)?.[1];
    return seconds ? new Date(Number(seconds) * 1000).toISOString().slice(0, 10) : undefined;
  } catch {
    return undefined;
  }
}

export const todoNotesScout: Scout = {
  chore: "todo-note",
  async find(targetRoot) {
    const { pattern, paths } = config.todoNotes;
    const command = ["git", "grep", "-nwE", "-z", "-I", "--no-color", "-e", pattern, "--", ...paths];
    // git grep exits 1 when nothing matched.
    const out = await exec(command, targetRoot, [0, 1]);
    // One blame at a time: a large target must not start hundreds of processes together.
    const dates = new Map<string, string | undefined>();
    for (const { file, startLine } of parseTodoNotes(out, () => undefined)) {
      dates.set(`${file}:${startLine}`, await blameDate(file, startLine, targetRoot));
    }
    return parseTodoNotes(out, (file, line) => dates.get(`${file}:${line}`));
  }
};
