// The command behind `npm run report`: render the morning report from the board and the log in a
// state folder, write it next to them as morning-report.md, and print it.
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { boardPath, loadBoard, writeFileAtomic } from "../engine/board.ts";
import { logPath, readLogDetailed } from "../engine/log.ts";
import { renderReport } from "./render.ts";

export const REPORT = "morning-report.md";
export const USAGE = "usage: npm run report -- [--state-dir <path>]";

/** Renders the report for the run in `stateDir` and writes it to `<stateDir>/morning-report.md`. */
export function writeReport(stateDir: string): string {
  const board = loadBoard(stateDir);
  if (board === undefined) throw new Error(`no board at ${boardPath(stateDir)}`);
  const { events, damagedLines } = readLogDetailed(stateDir);
  if (events.length === 0) throw new Error(`no readable events in the run log at ${logPath(stateDir)}`);
  const report = renderReport({ events, damagedLines: damagedLines.length, board });
  writeFileAtomic(join(stateDir, REPORT), report);
  return report;
}

/** The state folder the arguments name, or undefined when they do not match the usage line. */
export function parseReportArgs(argv: readonly string[]): string | undefined {
  let stateDir = "state";
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (flag !== "--state-dir" || !value) return undefined;
    stateDir = value;
  }
  return resolve(stateDir);
}

function main(): void {
  const stateDir = parseReportArgs(process.argv.slice(2));
  if (stateDir === undefined) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  try {
    process.stdout.write(writeReport(stateDir));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
