// node src/scouts/run.ts <target>: prints a Board with the items of every scout.
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import type { Board, Scout } from "../contracts.ts";
import { exec } from "./exec.ts";
import { importMap, scouts } from "./index.ts";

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
  const target = process.argv[2];
  if (!target) {
    console.error("usage: node src/scouts/run.ts <target>");
    process.exit(2);
  }
  console.log(JSON.stringify(await buildBoard(target), null, 2));
}
