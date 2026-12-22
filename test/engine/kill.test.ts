// The pull-the-plug test: kill the night loop with SIGKILL at four moments and prove that a
// resumed run finishes every item without repeating finished work.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

interface Effect {
  itemId: string;
  step: string;
  phase: "start" | "end";
}

interface ChildHandle {
  child: ReturnType<typeof spawn>;
  exit: Promise<{ code: number | null; signal: string | null }>;
}

const childPath = new URL("./fixtures/night-child.ts", import.meta.url).pathname;
const stateDir = mkdtempSync(join(tmpdir(), "nj-"));
const effectsFile = join(stateDir, "effects.jsonl");

const startChild = (): ChildHandle => {
  const child = spawn(process.execPath, [childPath, stateDir, effectsFile], { stdio: "ignore" });
  const exit = new Promise<{ code: number | null; signal: string | null }>((resolve) => {
    child.on("exit", (code, signal) => resolve({ code, signal }));
  });
  return { child, exit };
};

const readEffects = (): Effect[] => {
  if (!existsSync(effectsFile)) return [];
  const lines = readFileSync(effectsFile, "utf8").split("\n").filter((line) => line.trim() !== "");
  const parsed: Effect[] = [];
  for (const line of lines) {
    try {
      parsed.push(JSON.parse(line) as Effect);
    } catch {
      // a last line cut short by the kill: ignore it
    }
  }
  return parsed;
};

/** Polls every 2 ms until condition() is true, failing if the child exits by itself first. */
const waitFor = async (
  handle: ChildHandle,
  description: string,
  condition: (effects: Effect[]) => boolean
): Promise<void> => {
  let exited: { code: number | null; signal: string | null } | undefined;
  void handle.exit.then((result) => {
    exited = result;
  });
  for (;;) {
    if (condition(readEffects())) return;
    if (exited !== undefined) {
      assert.fail(
        `child exited by itself (code ${exited.code}, signal ${exited.signal}) before its kill condition was met: ${description}. ` +
          `Effects so far: ${JSON.stringify(readEffects())}`
      );
    }
    await sleep(2);
  }
};

const startedSteps = (effects: Effect[]): number =>
  effects.filter((effect) => effect.phase === "start" && effect.step !== "undo").length;

/** Items whose step has a start effect without a matching end effect. */
const openStarts = (effects: Effect[], step: string): string[] => {
  const open: string[] = [];
  for (const effect of effects) {
    if (effect.step !== step) continue;
    if (effect.phase === "start") open.push(effect.itemId);
    else {
      const index = open.lastIndexOf(effect.itemId);
      if (index !== -1) open.splice(index, 1);
    }
  }
  return open;
};

const run = async (): Promise<void> => {
  const kills = 4;

  // (a) kill once 3 step starts have been written in total.
  let current = startChild();
  await waitFor(current, "3 step starts written in total", (effects) => startedSteps(effects) >= 3);
  current.child.kill("SIGKILL");

  // (b) kill while some item has a merge start without its end.
  current = startChild();
  await waitFor(current, "a merge step is in flight", (effects) => openStarts(effects, "merge").length > 0);
  current.child.kill("SIGKILL");

  // (c) kill while some item has a remove start without its end.
  current = startChild();
  await waitFor(current, "a remove step is in flight", (effects) => openStarts(effects, "remove").length > 0);
  current.child.kill("SIGKILL");
  const startsBeforeLastKill = startedSteps(readEffects());

  // (d) kill once 9 more step starts have been written since the previous kill.
  current = startChild();
  await waitFor(
    current,
    "9 more step starts since the previous kill",
    (effects) => startedSteps(effects) - startsBeforeLastKill >= 9
  );
  current.child.kill("SIGKILL");

  // The last child runs to completion on its own.
  const last = startChild();
  const { code, signal } = await last.exit;

  assert.equal(code, 0, `the last child should exit with code 0 (signal ${signal})`);

  const board = JSON.parse(readFileSync(join(stateDir, "board.json"), "utf8")) as {
    items: { id: string; mode: string; status: string }[];
    currentItemId?: string;
  };
  const fixItems = board.items.filter((item) => item.mode === "fix");
  assert.equal(fixItems.length, 6);
  for (const item of fixItems) assert.equal(item.status, "merged", `fix item ${item.id} should be merged`);
  const reportItems = board.items.filter((item) => item.mode === "report");
  assert.equal(reportItems.length, 1);
  assert.equal(reportItems[0]?.status, "reported");
  assert.equal(board.currentItemId, undefined, "the board should have no currentItemId");

  assert.equal(existsSync(join(stateDir, "checkpoint.json")), false, "no checkpoint.json should be left");

  const events = readFileSync(join(stateDir, "run.log.jsonl"), "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as { kind: string; itemId?: string });
  assert.equal(events.filter((event) => event.kind === "item.merged").length, 6, "exactly one item.merged per fix item");
  assert.equal(
    events.filter((event) => event.kind === "process.started").length,
    kills + 1,
    "exactly 5 process.started events, one per child"
  );
  assert.ok(events.some((event) => event.kind === "process.resumed"), "at least one process.resumed event");

  const effects = readEffects();
  for (const item of fixItems) {
    for (const step of ["found", "allowed", "doubted", "remove", "in-bounds", "proven", "judged", "merge"]) {
      assert.ok(
        effects.some((effect) => effect.itemId === item.id && effect.step === step && effect.phase === "end"),
        `item ${item.id} step ${step} should have at least one end effect`
      );
    }
  }

  const totalStarts = effects.filter((effect) => effect.phase === "start" && effect.step !== "undo").length;
  assert.ok(
    totalStarts - 48 <= kills,
    `finished work was repeated: ${totalStarts} step starts, at most ${48 + kills} allowed (48 plus the ${kills} kills)`
  );
};

test("the night run survives being killed at four moments and resumes without repeating work", { timeout: 120_000 }, run);
