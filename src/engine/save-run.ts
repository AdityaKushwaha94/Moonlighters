// The command behind `npm run save-run`: copy a run's evidence out of the gitignored state folder
// into runs/<runId>/, so it can be committed unchanged.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { ItemStatus } from "../contracts.ts";
import { boardPath, counts, loadBoard } from "./board.ts";
import { logPath, readLogDetailed } from "./log.ts";

export interface SaveRunArgs {
  stateDir: string;
  runsDir: string;
}

export interface SavedRun {
  runId: string;
  dir: string;
  files: string[];                // names inside dir
}

export interface RunSummary {
  runId: string;
  firstEventAt: string;
  lastEventAt: string;
  heartbeats: number;
  longestGapSeconds: number;      // between two consecutive events
  processStarted: number;
  processResumed: number;
  damagedLines: number;           // log lines a kill cut short; they are in no other number
  counts: Record<ItemStatus, number>;
}

const REPORT = "morning-report.md";
const SUMMARY = "SUMMARY.json";
const USAGE = "usage: npm run save-run -- [--state-dir <path>] [--runs-dir <path>]";

/** Works out the summary from the board and the log in `dir`, and from nothing else. */
function summarize(dir: string): RunSummary {
  const board = loadBoard(dir);
  if (board === undefined) throw new Error(`no board at ${boardPath(dir)}`);
  const { events, damagedLines } = readLogDetailed(dir);
  const first = events[0];
  const last = events.at(-1);
  if (first === undefined || last === undefined) throw new Error("the run log has no readable events");

  let longestGapMs = 0;
  let previous = Date.parse(first.at);
  for (const event of events) {
    const time = Date.parse(event.at);
    if (Number.isNaN(time)) throw new Error(`the run log has an event with an invalid time: ${event.at}`);
    longestGapMs = Math.max(longestGapMs, time - previous);
    previous = time;
  }
  const ofKind = (kind: string): number => events.filter((event) => event.kind === kind).length;

  return {
    runId: board.runId,
    firstEventAt: first.at,
    lastEventAt: last.at,
    heartbeats: ofKind("heartbeat"),
    longestGapSeconds: longestGapMs / 1000,
    processStarted: ofKind("process.started"),
    processResumed: ofKind("process.resumed"),
    damagedLines: damagedLines.length,
    counts: counts(board)
  };
}

/** Copies the evidence of the run in `stateDir` to `<runsDir>/<runId>/`. Never overwrites a saved run. */
export function saveRun({ stateDir, runsDir }: SaveRunArgs): SavedRun {
  const board = loadBoard(stateDir);
  if (board === undefined) throw new Error(`no board at ${boardPath(stateDir)}`);
  if (!existsSync(logPath(stateDir))) throw new Error(`no run log at ${logPath(stateDir)}`);

  const { runId } = board;
  // The run id becomes a folder name, so it must not lead anywhere outside runsDir.
  if (typeof runId !== "string" || ["", ".", ".."].includes(runId) || /[\\/]/.test(runId)) {
    throw new Error(`the board's run id cannot be used as a folder name: ${JSON.stringify(runId)}`);
  }
  const dir = join(runsDir, runId);
  if (existsSync(dir)) throw new Error(`${dir} already exists; saved evidence is never overwritten`);

  const sources = [logPath(stateDir), boardPath(stateDir)];
  const report = join(stateDir, REPORT);
  if (existsSync(report)) sources.push(report);

  // Fill a staging folder, then rename it, so a failure never leaves half a run under the run's name.
  mkdirSync(runsDir, { recursive: true });
  const staging = mkdtempSync(join(runsDir, ".saving-"));
  try {
    for (const source of sources) copyFileSync(source, join(staging, basename(source)));
    // Summarize the copies: the numbers then match the committed files even if the run is still going.
    writeFileSync(join(staging, SUMMARY), `${JSON.stringify(summarize(staging), null, 2)}\n`);
    renameSync(staging, dir);
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
  return { runId, dir, files: [...sources.map((source) => basename(source)), SUMMARY] };
}

export function parseSaveRunArgs(argv: readonly string[]): SaveRunArgs {
  const values = new Map([["--state-dir", "state"], ["--runs-dir", "runs"]]);
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (flag === undefined || !values.has(flag) || !value) throw new Error(USAGE);
    values.set(flag, value);
  }
  return { stateDir: resolve(values.get("--state-dir")!), runsDir: resolve(values.get("--runs-dir")!) };
}

function main(): void {
  try {
    const { dir } = saveRun(parseSaveRunArgs(process.argv.slice(2)));
    console.log(dir);
    console.log(readFileSync(join(dir, SUMMARY), "utf8").trimEnd());
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
