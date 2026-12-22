// node src/scouts/run.ts [<target>]: prints a Board with the items of every scout.
// The target must be JANITOR_TARGET_PATH or a folder inside it.
import { realpathSync } from "node:fs";
import { resolve, sep } from "node:path";
import type { Board, Scout } from "../contracts.ts";
import { exec } from "./exec.ts";
import { importMap, scouts } from "./index.ts";

/** The canonical target folder. Throws unless it is `allowed` or inside it. */
export function safeTarget(arg: string | undefined, allowed = process.env.JANITOR_TARGET_PATH): string {
  if (!allowed) throw new Error("JANITOR_TARGET_PATH is not set");
  const base = realpathSync(allowed);
  const resolved = realpathSync(arg ?? allowed);
  if (resolved !== base && !resolved.startsWith(base + sep)) {
    throw new Error(`target '${arg}' is outside JANITOR_TARGET_PATH`);
  }
  return resolved;
}

export async function buildBoard(targetRoot: string, scoutList: Scout[] = scouts): Promise<Board> {
  const path = resolve(targetRoot);
  const baseCommit = (await exec(["git", "rev-parse", "HEAD"], path)).trim();
  const board: Board = {
    version: 1,
    runId: `scouts-${new Date().toISOString().replaceAll(":", "-")}`,
    target: { path, baseCommit },
    items: [],
    importMap: {}
  };
  // One at a time: both tools run in the same working copy.
  for (const scout of scoutList) {
    try {
      board.items.push(...(await scout.find(path)));
    } catch (error) {
      console.error(`scout ${scout.chore} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  board.importMap = await importMap(path);
  return board;
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  let target: string;
  try {
    target = safeTarget(process.argv[2]);
  } catch (error) {
    console.error((error as Error).message);
    console.error("usage: JANITOR_TARGET_PATH=<target> node src/scouts/run.ts [<target>]");
    process.exit(2);
  }
  console.log(JSON.stringify(await buildBoard(target), null, 2));
}
