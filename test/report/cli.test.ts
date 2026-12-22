import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Board, LogEvent } from "../../src/contracts.ts";
import { saveBoard } from "../../src/engine/board.ts";
import { logPath } from "../../src/engine/log.ts";
import { REPORT, USAGE, parseReportArgs, writeReport } from "../../src/report/cli.ts";

const SCRIPT = fileURLToPath(new URL("../../src/report/cli.ts", import.meta.url));
const RUN_ID = "run-report-cli";

const freshDir = (): string => mkdtempSync(join(tmpdir(), "nj-report-"));

const board: Board = {
  version: 1,
  runId: RUN_ID,
  target: { path: "/work/mealie", baseCommit: "abc1234" },
  items: [],
  importMap: {}
};

const event = (kind: string, at: string, data?: Record<string, unknown>): LogEvent =>
  ({ at, runId: RUN_ID, kind, ...(data === undefined ? {} : { data }) });

function writeLog(stateDir: string, lines: string[]): void {
  writeFileSync(logPath(stateDir), lines.map((line) => `${line}\n`).join(""));
}

/** A state folder with a board and a two-event log. */
function stateWithRun(): string {
  const stateDir = freshDir();
  saveBoard(stateDir, board);
  writeLog(stateDir, [
    JSON.stringify(event("process.started", "2026-12-22T14:00:00.000Z", { pid: 1, resumed: false })),
    JSON.stringify(event("run.finished", "2026-12-22T15:00:00.000Z", { stoppedBy: "queue-empty" }))
  ]);
  return stateDir;
}

test("writeReport writes morning-report.md with the run id and returns the same text", () => {
  const stateDir = stateWithRun();
  const report = writeReport(stateDir);
  const path = join(stateDir, REPORT);
  assert.ok(existsSync(path));
  assert.equal(readFileSync(path, "utf8"), report);
  assert.match(report, new RegExp(`Run: ${RUN_ID}`));
});

test("damaged log lines are counted in the report", () => {
  const stateDir = stateWithRun();
  writeFileSync(logPath(stateDir), `${readFileSync(logPath(stateDir), "utf8")}{"cut sho\n`);
  assert.match(writeReport(stateDir), /Damaged log lines: 1/);
});

test("a missing board throws", () => {
  const stateDir = freshDir();
  writeLog(stateDir, [JSON.stringify(event("heartbeat", "2026-12-22T14:00:00.000Z"))]);
  assert.throws(() => writeReport(stateDir), /no board at/);
  assert.equal(existsSync(join(stateDir, REPORT)), false);
});

test("a missing log, an empty log and a log of damaged lines all throw", () => {
  const stateDir = freshDir();
  saveBoard(stateDir, board);
  assert.throws(() => writeReport(stateDir), /no readable events/);
  writeLog(stateDir, []);
  assert.throws(() => writeReport(stateDir), /no readable events/);
  writeLog(stateDir, ["{not json"]);
  assert.throws(() => writeReport(stateDir), /no readable events/);
  assert.equal(existsSync(join(stateDir, REPORT)), false);
});

test("arguments: default state, --state-dir, anything else is a usage error", () => {
  assert.equal(parseReportArgs([]), resolve("state"));
  assert.equal(parseReportArgs(["--state-dir", "/tmp/x"]), "/tmp/x");
  assert.equal(parseReportArgs(["--state-dir"]), undefined);
  assert.equal(parseReportArgs(["--hours", "8"]), undefined);
});

test("the command prints the report and exits 0, 1 when the board is missing, 2 on a bad argument", () => {
  const stateDir = stateWithRun();
  const ok = spawnSync(process.execPath, [SCRIPT, "--state-dir", stateDir], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, readFileSync(join(stateDir, REPORT), "utf8"));

  const missing = spawnSync(process.execPath, [SCRIPT, "--state-dir", freshDir()], { encoding: "utf8" });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /no board at/);

  const bad = spawnSync(process.execPath, [SCRIPT, "--nope"], { encoding: "utf8" });
  assert.equal(bad.status, 2);
  assert.equal(bad.stderr.trim(), USAGE);
});
