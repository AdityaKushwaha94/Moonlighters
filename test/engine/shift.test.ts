// Tests for the shift: with `until` the night waits out an empty queue, looks again, and stops
// only when the shift is over. A fake clock and a fake sleep keep every test instant.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Crew } from "../../src/engine/crew.ts";
import type { LogEvent, Scout } from "../../src/contracts.ts";
import { readLog } from "../../src/engine/log.ts";
import { runNight } from "../../src/engine/loop.ts";
import { createStubCrew, stubItem, stubItemId } from "../../src/engine/stubs.ts";

const MINUTE = 60_000;
const START = Date.UTC(2026, 11, 22, 22, 0, 0);

const freshStateDir = (): string => mkdtempSync(join(tmpdir(), "nj-"));

/** A clock the test controls, and a sleep that records its argument and moves that clock. */
function fakeTime() {
  let now = START;
  const sleeps: number[] = [];
  return {
    clock: () => new Date(now),
    sleeps,
    sleep: async (ms: number): Promise<void> => {
      sleeps.push(ms);
      now += ms;
    }
  };
}

const eventsOfKind = (events: LogEvent[], kind: string): LogEvent[] => events.filter((event) => event.kind === kind);

/** The stub crew, with its first scout wrapped so a test can change what it returns per call. */
function withScout(crew: Crew, wrap: (find: Scout["find"], call: number, root: string) => ReturnType<Scout["find"]>): Crew {
  const [first, ...rest] = crew.scouts;
  assert.ok(first !== undefined, "the stub crew has a scout");
  let call = 0;
  const wrapped: Scout = {
    chore: first.chore,
    find: (root) => {
      call += 1;
      return wrap(first.find, call, root);
    }
  };
  return { ...crew, scouts: [wrapped, ...rest] };
}

test("without until the run ends on an empty queue and logs no queue.idle", async () => {
  const stateDir = freshStateDir();
  const time = fakeTime();

  const result = await runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({ items: 2, reportItems: 0 }),
    heartbeatMs: 3_600_000,
    clock: time.clock,
    sleep: time.sleep
  });

  assert.equal(result.stoppedBy, "queue-empty");
  assert.equal(eventsOfKind(readLog(stateDir), "queue.idle").length, 0);
  assert.deepEqual(time.sleeps, []);
});

test("with until one hour ahead the empty queue is waited out four times, then the shift ends", async () => {
  const stateDir = freshStateDir();
  const time = fakeTime();

  const result = await runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({ items: 2, reportItems: 0 }),
    heartbeatMs: 3_600_000,
    clock: time.clock,
    sleep: time.sleep,
    until: new Date(START + 60 * MINUTE),
    idleMs: 15 * MINUTE
  });

  assert.equal(result.stoppedBy, "shift-ended");
  assert.equal(result.counts.merged, 2);
  const events = readLog(stateDir);
  const idle = eventsOfKind(events, "queue.idle");
  assert.equal(idle.length, 4);
  assert.deepEqual(time.sleeps, [900_000, 900_000, 900_000, 900_000]);
  assert.equal(idle[0]?.data?.waitSeconds, 900);
  assert.equal(idle[0]?.data?.until, new Date(START + 60 * MINUTE).toISOString());
  assert.deepEqual((idle[0]?.data?.counts as Record<string, number>).merged, 2);
  assert.equal(eventsOfKind(events, "run.finished")[0]?.data?.stoppedBy, "shift-ended");
});

test("a re-scout adds an item that appeared after the first scouting, and it merges before the shift ends", async () => {
  const stateDir = freshStateDir();
  const time = fakeTime();
  const extra = stubItem(9);
  const crew = withScout(createStubCrew({ items: 2, reportItems: 0 }), async (find, call, root) => {
    const items = await find(root);
    return call >= 2 ? [...items, extra] : items;
  });

  const result = await runNight({
    stateDir,
    targetRoot: stateDir,
    crew,
    heartbeatMs: 3_600_000,
    clock: time.clock,
    sleep: time.sleep,
    until: new Date(START + 60 * MINUTE),
    idleMs: 15 * MINUTE
  });

  assert.equal(result.stoppedBy, "shift-ended");
  assert.equal(result.counts.merged, 3);
  const events = readLog(stateDir);
  const finished = eventsOfKind(events, "rescout.finished");
  assert.deepEqual(finished[0]?.data, { found: 3, added: [extra.id] });
  assert.deepEqual(finished[1]?.data, { found: 3, added: [] });
  const kinds = events.map((event) => `${event.kind}:${event.itemId ?? ""}`);
  assert.ok(kinds.indexOf(`item.merged:${extra.id}`) > kinds.indexOf("rescout.finished:"), "merged after the re-scout");
  assert.ok(kinds.includes(`item.merged:${stubItemId(1)}`));
});

test("an until in the past stops the run before any item starts", async () => {
  const stateDir = freshStateDir();
  const time = fakeTime();

  const result = await runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({ items: 2, reportItems: 0 }),
    heartbeatMs: 3_600_000,
    clock: time.clock,
    sleep: time.sleep,
    until: new Date(START - MINUTE),
    idleMs: 15 * MINUTE
  });

  assert.equal(result.stoppedBy, "shift-ended");
  assert.equal(result.counts.queued, 2);
  assert.equal(eventsOfKind(readLog(stateDir), "item.started").length, 0);
  assert.deepEqual(time.sleeps, []);
});

test("a scout that throws during a re-scout is logged and the run still resolves", async () => {
  const stateDir = freshStateDir();
  const time = fakeTime();
  const crew = withScout(createStubCrew({ items: 1, reportItems: 0 }), async (find, call, root) => {
    if (call >= 2) throw new Error("scout broke");
    return find(root);
  });

  const result = await runNight({
    stateDir,
    targetRoot: stateDir,
    crew,
    heartbeatMs: 3_600_000,
    clock: time.clock,
    sleep: time.sleep,
    until: new Date(START + 30 * MINUTE),
    idleMs: 15 * MINUTE
  });

  assert.equal(result.stoppedBy, "shift-ended");
  const events = readLog(stateDir);
  const failed = eventsOfKind(events, "scout.failed");
  assert.equal(failed.length, 1);
  assert.deepEqual(failed[0]?.data, { chore: "commented-code", error: "scout broke" });
  assert.deepEqual(eventsOfKind(events, "rescout.finished")[0]?.data, { found: 0, added: [] });
});

test("a base commit that throws during a re-scout is logged and the scouts still run", async () => {
  const stateDir = freshStateDir();
  const time = fakeTime();
  let calls = 0;
  const crew: Crew = {
    ...createStubCrew({ items: 1, reportItems: 0 }),
    baseCommit: async () => {
      calls += 1;
      if (calls >= 2) throw new Error("fetch failed");
      return "stub-base";
    }
  };

  const result = await runNight({
    stateDir,
    targetRoot: stateDir,
    crew,
    heartbeatMs: 3_600_000,
    clock: time.clock,
    sleep: time.sleep,
    until: new Date(START + 30 * MINUTE),
    idleMs: 15 * MINUTE
  });

  assert.equal(result.stoppedBy, "shift-ended");
  const events = readLog(stateDir);
  assert.deepEqual(eventsOfKind(events, "rescout.failed")[0]?.data, { error: "fetch failed" });
  assert.equal(eventsOfKind(events, "rescout.finished").length, 1);
});

test("the last wait is cut to the time left in the shift", async () => {
  const stateDir = freshStateDir();
  const time = fakeTime();

  const result = await runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({ items: 1, reportItems: 0 }),
    heartbeatMs: 3_600_000,
    clock: time.clock,
    sleep: time.sleep,
    until: new Date(START + 10 * MINUTE),
    idleMs: 15 * MINUTE
  });

  assert.equal(result.stoppedBy, "shift-ended");
  assert.deepEqual(time.sleeps, [600_000]);
  assert.equal(eventsOfKind(readLog(stateDir), "queue.idle")[0]?.data?.waitSeconds, 600);
});
