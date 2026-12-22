import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import type { LogEvent } from "../../src/contracts.ts";
import { createLogger, logPath, readLog, readLogDetailed } from "../../src/engine/log.ts";

const freshStateDir = (): string => mkdtempSync(join(tmpdir(), "night-janitor-log-"));

const at = (iso: string) => () => new Date(iso);

test("three logged events are appended in order, each with at and runId", () => {
  const stateDir = freshStateDir();
  const times = [
    "2026-12-22T00:00:00.000Z", // the logger's start time
    "2026-12-22T00:00:01.000Z",
    "2026-12-22T00:00:02.000Z",
    "2026-12-22T00:00:03.000Z"
  ];
  let index = 0;
  // One date per clock read, in call order: createLogger reads the clock once for its start time,
  // before any event is logged, and these assertions check the exact times the events carried.
  const logger = createLogger({
    stateDir,
    runId: "run-order",
    clock: () => new Date(times[index++] ?? times[times.length - 1] ?? "")
  });

  logger.log({ kind: "process.started", data: { pid: 1234 } });
  logger.log({ kind: "item.started", itemId: "commented-code:mealie/app.py:12" });
  logger.log({ kind: "item.merged", itemId: "commented-code:mealie/app.py:12", data: { commit: "abc1234" } });

  const events = readLog(stateDir);

  assert.equal(events.length, 3);
  assert.deepEqual(
    events.map((event: LogEvent) => event.kind),
    ["process.started", "item.started", "item.merged"]
  );
  // times[0] went to the logger's start time; the three events carry the rest, in order.
  assert.deepEqual(
    events.map((event: LogEvent) => event.at),
    ["2026-12-22T00:00:01.000Z", "2026-12-22T00:00:02.000Z", "2026-12-22T00:00:03.000Z"]
  );
  assert.ok(index >= 4, "each event read the clock once");
  for (const event of events) assert.equal(event.runId, "run-order");
  assert.equal(events[1]?.itemId, "commented-code:mealie/app.py:12");
  assert.deepEqual(events[2]?.data, { commit: "abc1234" });
});

test("the heartbeat logs at once, fires again on its interval, and stops after stop()", async () => {
  const stateDir = freshStateDir();
  const logger = createLogger({ stateDir, runId: "run-heartbeat" });

  logger.startHeartbeat(20, () => ({ note: "alive" }));
  const immediate = readLog(stateDir);
  assert.equal(immediate.length, 1, "the first beat is written without waiting for the interval");
  assert.equal(immediate[0]?.kind, "heartbeat");
  assert.equal(immediate[0]?.runId, "run-heartbeat");
  assert.equal(immediate[0]?.data?.pid, process.pid);
  assert.equal(immediate[0]?.data?.note, "alive");

  await sleep(120);
  const ticking = readLog(stateDir).filter((event) => event.kind === "heartbeat");
  assert.ok(ticking.length > 1, `expected more beats on a 20 ms interval, saw ${ticking.length}`);

  logger.stop();
  const atStop = readLog(stateDir).length;
  await sleep(100);

  assert.equal(readLog(stateDir).length, atStop, "no beat is written after stop()");
});

test("a line cut short is closed, reported as damaged, and hidden from readLog", () => {
  const stateDir = freshStateDir();
  const path = logPath(stateDir);
  const first = createLogger({ stateDir, runId: "run-killed", clock: at("2026-12-22T00:00:00.000Z") });

  first.log({ kind: "item.started", itemId: "unused-code:mealie/app.py:40" });
  // Simulate a kill mid-write: a second event that never got its closing newline or its end.
  appendFileSync(path, '{"at":"2026-12-22T00:00:01.000Z","runId":"run-killed","kind":"check.fin');

  const second = createLogger({ stateDir, runId: "run-killed", clock: at("2026-12-22T00:00:02.000Z") });
  second.log({ kind: "process.resumed", itemId: "unused-code:mealie/app.py:40", data: { step: "remover" } });

  const raw = readLogDetailed(stateDir);
  assert.deepEqual(raw.damagedLines, [2]);

  const events = readLog(stateDir);
  assert.deepEqual(
    events.map((event) => event.kind),
    ["item.started", "process.resumed"]
  );
  assert.deepEqual(
    events.map((event) => event.at),
    ["2026-12-22T00:00:00.000Z", "2026-12-22T00:00:02.000Z"]
  );
  assert.ok(events.every((event) => event.runId === "run-killed"));

  // The new event starts on a line of its own, not glued onto the damaged one.
  const lines = readFileSync(path, "utf8").split("\n");
  assert.equal(lines.length, 4, "two events, the damaged line, and a trailing newline");
  assert.ok(lines[2]?.startsWith('{"at":"2026-12-22T00:00:02.000Z"'));
});

test("readLog on a missing file returns an empty array", () => {
  const stateDir = join(freshStateDir(), "never-written");

  assert.deepEqual(readLog(stateDir), []);
  assert.deepEqual(readLogDetailed(stateDir), { events: [], damagedLines: [] });
});
