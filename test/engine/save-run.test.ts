import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { LogEvent } from "../../src/contracts.ts";
import { boardPath, createBoard, saveBoard } from "../../src/engine/board.ts";
import { createLogger, logPath } from "../../src/engine/log.ts";
import { runNight } from "../../src/engine/loop.ts";
import { type RunSummary, parseSaveRunArgs, saveRun } from "../../src/engine/save-run.ts";
import { createStubCrew, stubItem, stubItemId } from "../../src/engine/stubs.ts";

const SCRIPT = fileURLToPath(new URL("../../src/engine/save-run.ts", import.meta.url));
const RUN_ID = "run-saved";

const freshDir = (): string => mkdtempSync(join(tmpdir(), "nj-save-"));

/** Every file in a folder with its exact bytes. */
const contentsOf = (dir: string): Record<string, string> =>
  Object.fromEntries(readdirSync(dir).sort().map((name) => [name, readFileSync(join(dir, name)).toString("hex")]));

const summaryIn = (dir: string): RunSummary => JSON.parse(readFileSync(join(dir, "SUMMARY.json"), "utf8")) as RunSummary;

/** A finished stub night: one item skipped, two merged, one reported. */
async function stubNight(): Promise<{ stateDir: string; runsDir: string }> {
  const stateDir = freshDir();
  await runNight({
    stateDir,
    targetRoot: freshDir(),
    runId: RUN_ID,
    crew: createStubCrew({ items: 3, reportItems: 1, stepDelayMs: 2, failAt: { [stubItemId(1)]: "found" } }),
    heartbeatMs: 5
  });
  return { stateDir, runsDir: join(freshDir(), "runs") };
}

test("the log and board are copied byte for byte and the sources stay as they were", async () => {
  const { stateDir, runsDir } = await stubNight();
  const before = contentsOf(stateDir);

  const saved = saveRun({ stateDir, runsDir });

  assert.deepEqual(saved, {
    runId: RUN_ID,
    dir: join(runsDir, RUN_ID),
    files: ["run.log.jsonl", "board.json", "SUMMARY.json"]
  });
  assert.deepEqual(readdirSync(saved.dir).sort(), [...saved.files].sort());
  assert.deepEqual(readFileSync(join(saved.dir, "run.log.jsonl")), readFileSync(logPath(stateDir)));
  assert.deepEqual(readFileSync(join(saved.dir, "board.json")), readFileSync(boardPath(stateDir)));
  assert.deepEqual(contentsOf(stateDir), before);
  assert.deepEqual(readdirSync(runsDir), [RUN_ID], "no staging folder is left behind");
});

test("SUMMARY.json matches the log and board of a stub night", async () => {
  const { stateDir, runsDir } = await stubNight();
  const { dir } = saveRun({ stateDir, runsDir });

  const events = readFileSync(logPath(stateDir), "utf8").trimEnd().split("\n").map((line) => JSON.parse(line) as LogEvent);
  const gaps = events.slice(1).map((event, index) => Date.parse(event.at) - Date.parse(events[index]!.at));
  const heartbeats = events.filter((event) => event.kind === "heartbeat").length;
  assert.ok(heartbeats > 0);

  assert.deepEqual(summaryIn(dir), {
    runId: RUN_ID,
    firstEventAt: events[0]!.at,
    lastEventAt: events.at(-1)!.at,
    heartbeats,
    longestGapSeconds: Math.max(...gaps) / 1000,
    processStarted: 1,
    processResumed: 0,
    damagedLines: 0,
    counts: { queued: 0, in_progress: 0, merged: 2, undone: 0, skipped: 1, reported: 1 }
  });
});

test("a killed and resumed run: restarts, the longest gap and a damaged line are all counted", () => {
  const stateDir = freshDir();
  saveBoard(stateDir, createBoard({ runId: RUN_ID, targetPath: "t", baseCommit: "c", items: [stubItem(1)] }));
  const logAt = (time: string, kind: string): void =>
    createLogger({ stateDir, runId: RUN_ID, clock: () => new Date(`2026-12-22T${time}Z`) }).log({ kind });
  logAt("00:00:00.000", "process.started");
  logAt("00:00:00.000", "heartbeat");
  logAt("00:01:00.000", "heartbeat");
  appendFileSync(logPath(stateDir), '{"at":"2026-12-22T00:01:30.000Z","kind":"heartb');
  logAt("00:02:30.500", "process.started");
  logAt("00:02:31.000", "process.resumed");
  logAt("00:03:31.000", "heartbeat");

  const { dir } = saveRun({ stateDir, runsDir: freshDir() });

  assert.deepEqual(summaryIn(dir), {
    runId: RUN_ID,
    firstEventAt: "2026-12-22T00:00:00.000Z",
    lastEventAt: "2026-12-22T00:03:31.000Z",
    heartbeats: 3,
    longestGapSeconds: 90.5,
    processStarted: 2,
    processResumed: 1,
    damagedLines: 1,
    counts: { queued: 1, in_progress: 0, merged: 0, undone: 0, skipped: 0, reported: 0 }
  });
});

test("a second call throws and leaves the first copy untouched", async () => {
  const { stateDir, runsDir } = await stubNight();
  const { dir } = saveRun({ stateDir, runsDir });
  const first = contentsOf(dir);
  appendFileSync(logPath(stateDir), "{}\n");

  assert.throws(() => saveRun({ stateDir, runsDir }), /already exists/);
  assert.deepEqual(contentsOf(dir), first);
});

test("the morning report is copied when present", async () => {
  const { stateDir, runsDir } = await stubNight();
  const report = Buffer.from("# Morning report\r\n\u2713 two merged, no newline at the end");
  writeFileSync(join(stateDir, "morning-report.md"), report);

  const { dir, files } = saveRun({ stateDir, runsDir });

  assert.ok(files.includes("morning-report.md"));
  assert.deepEqual(readFileSync(join(dir, "morning-report.md")), report);
});

test("a missing board or a missing log throws and creates nothing", async () => {
  for (const [missing, expected] of [[boardPath, /no board/], [logPath, /no run log/]] as const) {
    const { stateDir, runsDir } = await stubNight();
    rmSync(missing(stateDir));
    assert.throws(() => saveRun({ stateDir, runsDir }), expected);
    assert.equal(existsSync(runsDir), false);
  }
});

test("a log that cannot be summarized throws and leaves no folder behind", async () => {
  for (const [content, expected] of [["", /no readable events/], ['{"at":"soon","kind":"heartbeat"}\n', /invalid time/]] as const) {
    const { stateDir, runsDir } = await stubNight();
    writeFileSync(logPath(stateDir), content);
    assert.throws(() => saveRun({ stateDir, runsDir }), expected);
    assert.deepEqual(readdirSync(runsDir), []);
  }
});

test("a run id that is not a plain folder name throws", async () => {
  for (const runId of ["", ".", "..", "../escape", "a/b", "a\\b"]) {
    const { stateDir, runsDir } = await stubNight();
    saveBoard(stateDir, createBoard({ runId, targetPath: "t", baseCommit: "c", items: [] }));
    assert.throws(() => saveRun({ stateDir, runsDir }), /cannot be used as a folder name/);
    assert.equal(existsSync(runsDir), false);
  }
});

test("arguments default to state and runs, and are resolved to absolute paths", () => {
  assert.deepEqual(parseSaveRunArgs([]), { stateDir: resolve("state"), runsDir: resolve("runs") });
  assert.deepEqual(parseSaveRunArgs(["--runs-dir", "b", "--state-dir", "a"]), { stateDir: resolve("a"), runsDir: resolve("b") });
});

test("an unknown flag or a flag with no value throws the usage", () => {
  for (const argv of [["--state", "a"], ["--state-dir"], ["--runs-dir", ""]]) {
    assert.throws(() => parseSaveRunArgs(argv), /usage:/);
  }
});

test("the command prints the folder and summary, then exits 1 with the message on an error", async () => {
  const { stateDir, runsDir } = await stubNight();
  const run = () => spawnSync(process.execPath, [SCRIPT, "--state-dir", stateDir, "--runs-dir", runsDir], { encoding: "utf8" });

  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const dir = join(runsDir, RUN_ID);
  assert.equal(first.stdout, `${dir}\n${readFileSync(join(dir, "SUMMARY.json"), "utf8")}`);

  const second = run();
  assert.equal(second.status, 1);
  assert.equal(second.stdout, "");
  assert.equal(second.stderr, `${dir} already exists; saved evidence is never overwritten\n`);
});
