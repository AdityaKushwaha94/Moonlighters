// Tests for the Planner agent: the model's valid choice, every fallback path, the shortlist
// rules, and the no-model paths. All model calls use a scripted model: no key, no network.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { scriptedModel } from "@future-agi/omega-core/testing";
import type { Item, LogEvent } from "../../src/contracts.ts";
import { createBoard } from "../../src/engine/board.ts";
import { createLogger, readLog } from "../../src/engine/log.ts";
import { candidatesFor, createPlanner } from "../../src/engine/planner.ts";
import { stubItem } from "../../src/engine/stubs.ts";

const freshStateDir = (): string => mkdtempSync(join(tmpdir(), "nj-planner-"));

const boardOf = (items: Item[], importMap: Record<string, string[]> = {}) =>
  createBoard({ runId: "run-planner", targetPath: "/tmp/target", baseCommit: "base", items, importMap });

const eventsOfKind = (stateDir: string, kind: string): LogEvent[] =>
  readLog(stateDir).filter((event) => event.kind === kind);

const planEvents = (stateDir: string): LogEvent[] =>
  readLog(stateDir).filter((event) => event.kind === "plan.chosen" || event.kind === "plan.fallback");

test("the agent's valid choice is returned and plan.chosen is logged", async () => {
  const stateDir = freshStateDir();
  const logger = createLogger({ stateDir, runId: "run-planner" });
  const first = stubItem(1);
  const second = stubItem(2);
  const third = stubItem(3);
  // file-1 has three importers and file-2 one, so the fixed order is third, second, first.
  const board = boardOf([first, second, third], { "stub/file-1.py": ["a.ts", "b.ts", "c.ts"], "stub/file-2.py": ["a.ts"] });

  const model = scriptedModel({
    id: "scripted-planner",
    turns: [
      () => ({
        content: "",
        toolCalls: [{ id: "c1", name: "pick_item", arguments: { itemId: second.id, reason: "fewest importers" } }]
      }),
      () => ({ content: "done" })
    ]
  });
  const planner = createPlanner({ model: model.id, providers: [model], logger });

  const picked = await planner(board);
  assert.equal(picked?.id, second.id, "the model's choice is returned");

  const chosen = eventsOfKind(stateDir, "plan.chosen");
  assert.equal(chosen.length, 1, "exactly one plan.chosen event");
  assert.deepEqual(chosen[0]?.data, {
    chosen: second.id,
    reason: "fewest importers",
    candidates: [third.id, second.id, first.id]
  });
  assert.equal(eventsOfKind(stateDir, "plan.fallback").length, 0);
});

test("an id outside the shortlist falls back to the first candidate and logs plan.fallback", async () => {
  const stateDir = freshStateDir();
  const logger = createLogger({ stateDir, runId: "run-planner" });
  const items = [stubItem(1), stubItem(2), stubItem(3)];
  const board = boardOf(items);

  const model = scriptedModel({
    id: "scripted-planner",
    turns: [
      () => ({
        content: "",
        toolCalls: [{ id: "c1", name: "pick_item", arguments: { itemId: "commented-code:stub/elsewhere.py:1", reason: "looks easy" } }]
      }),
      () => ({ content: "done" })
    ]
  });
  const planner = createPlanner({ model: model.id, providers: [model], logger });

  const picked = await planner(board);
  assert.equal(picked?.id, items[0]?.id, "the first candidate is returned");

  const fallback = eventsOfKind(stateDir, "plan.fallback");
  assert.equal(fallback.length, 1, "exactly one plan.fallback event");
  assert.equal(fallback[0]?.data?.chosen, items[0]?.id);
  assert.ok(typeof fallback[0]?.data?.why === "string" && fallback[0]?.data?.why.length > 0, "the fallback records why");
  assert.equal(eventsOfKind(stateDir, "plan.chosen").length, 0);
});

test("a model that never calls the tool falls back to the first candidate", async () => {
  const stateDir = freshStateDir();
  const logger = createLogger({ stateDir, runId: "run-planner" });
  const items = [stubItem(1), stubItem(2), stubItem(3)];
  const board = boardOf(items);

  const model = scriptedModel({ id: "scripted-planner", turns: [() => ({ content: "I cannot decide." })] });
  const planner = createPlanner({ model: model.id, providers: [model], logger });

  const picked = await planner(board);
  assert.equal(picked?.id, items[0]?.id);
  const fallback = eventsOfKind(stateDir, "plan.fallback");
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0]?.data?.chosen, items[0]?.id);
});

test("a failing model falls back to the first candidate without throwing", async () => {
  const stateDir = freshStateDir();
  const logger = createLogger({ stateDir, runId: "run-planner" });
  const items = [stubItem(1), stubItem(2), stubItem(3)];
  const board = boardOf(items);

  const model = scriptedModel({ id: "scripted-planner", turns: [() => { throw new Error("model down"); }] });
  const planner = createPlanner({ model: model.id, providers: [model], logger });

  const picked = await planner(board);
  assert.equal(picked?.id, items[0]?.id);
  const fallback = eventsOfKind(stateDir, "plan.fallback");
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0]?.data?.chosen, items[0]?.id);
});

test("a model slower than timeoutMs falls back to the first candidate", async () => {
  const stateDir = freshStateDir();
  const logger = createLogger({ stateDir, runId: "run-planner" });
  const items = [stubItem(1), stubItem(2), stubItem(3)];
  const board = boardOf(items);

  const model = scriptedModel({
    id: "scripted-planner",
    turns: [async () => { await sleep(500); return { content: "done" }; }]
  });
  const planner = createPlanner({ model: model.id, providers: [model], logger, timeoutMs: 20 });

  const startedAt = Date.now();
  const picked = await planner(board);
  assert.equal(picked?.id, items[0]?.id);
  assert.ok(Date.now() - startedAt < 400, "the planner does not wait for the slow model");

  const fallback = eventsOfKind(stateDir, "plan.fallback");
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0]?.data?.chosen, items[0]?.id);
  assert.match(String(fallback[0]?.data?.why ?? ""), /timeout/i);

  // Let the late model promise settle so the test file exits cleanly.
  await sleep(600);
});

const pickTurn = (itemId: string) => () => ({
  content: "",
  toolCalls: [{ id: "c1", name: "pick_item", arguments: { itemId, reason: "fewest importers" } }]
});

test("a valid pick is used even when runAgent rejects afterwards", async () => {
  const stateDir = freshStateDir();
  const logger = createLogger({ stateDir, runId: "run-planner" });
  const items = [stubItem(1), stubItem(2), stubItem(3)];
  const second = stubItem(2);
  const board = boardOf(items);

  const model = scriptedModel({
    id: "scripted-planner",
    turns: [pickTurn(second.id), () => { throw new Error("model down"); }]
  });
  const planner = createPlanner({ model: model.id, providers: [model], logger });

  assert.equal((await planner(board))?.id, second.id);
  assert.equal(eventsOfKind(stateDir, "plan.chosen")[0]?.data?.chosen, second.id);
  assert.equal(eventsOfKind(stateDir, "plan.fallback").length, 0);
});

test("a valid pick is used even when the timeout fires afterwards", async () => {
  const stateDir = freshStateDir();
  const logger = createLogger({ stateDir, runId: "run-planner" });
  const items = [stubItem(1), stubItem(2), stubItem(3)];
  const second = stubItem(2);
  const board = boardOf(items);

  const model = scriptedModel({
    id: "scripted-planner",
    turns: [pickTurn(second.id), async () => { await sleep(600); return { content: "done" }; }]
  });
  const planner = createPlanner({ model: model.id, providers: [model], logger, timeoutMs: 200 });

  const startedAt = Date.now();
  assert.equal((await planner(board))?.id, second.id);
  assert.ok(Date.now() - startedAt < 500, "the planner does not wait for the slow turn");
  assert.equal(eventsOfKind(stateDir, "plan.chosen")[0]?.data?.chosen, second.id);
  assert.equal(eventsOfKind(stateDir, "plan.fallback").length, 0);

  // Let the late model promise settle so the test file exits cleanly.
  await sleep(700);
});

test("Recent results lists the five most recently finished fix items, newest first", async () => {
  const stateDir = freshStateDir();
  const logger = createLogger({ stateDir, runId: "run-planner" });
  const at = (minute: number): string => `2026-12-22T00:0${minute}:00.000Z`;
  // Board order differs from finishing order.
  const finished = [4, 1, 6, 2, 5, 3].map((minute) =>
    stubItem(minute, { status: "merged", updatedAt: at(minute) })
  );
  const report = stubItem(7, { mode: "report", status: "reported", updatedAt: at(9) });
  const board = boardOf([...finished, report, stubItem(8), stubItem(9)]);

  let request = "";
  const model = scriptedModel({
    id: "scripted-planner",
    turns: [(received: unknown) => { request = JSON.stringify(received); return { content: "no pick" }; }]
  });
  await createPlanner({ model: model.id, providers: [model], logger })(board);

  const listed = [...request.matchAll(/file-(\d+)\.py:\d+ \| (?:merged|reported)/g)].map((match) => Number(match[1]));
  assert.deepEqual(listed, [6, 5, 4, 3, 2]);
});

test("an empty board returns undefined without calling the model", async () => {
  const stateDir = freshStateDir();
  const logger = createLogger({ stateDir, runId: "run-planner" });
  const board = boardOf([]);

  // If the model were called, its reply would log a fallback: no plan events proves no call.
  const model = scriptedModel({ id: "scripted-planner", turns: [() => ({ content: "should not be called" })] });
  const planner = createPlanner({ model: model.id, providers: [model], logger });

  assert.equal(await planner(board), undefined);
  assert.equal(planEvents(stateDir).length, 0);
});

test("a single candidate is returned without any model call", async () => {
  const stateDir = freshStateDir();
  const logger = createLogger({ stateDir, runId: "run-planner" });
  const only = stubItem(1);
  const board = boardOf([only]);

  // If the model were called, its reply would log a fallback: no plan events proves no call.
  const model = scriptedModel({ id: "scripted-planner", turns: [() => ({ content: "should not be called" })] });
  const planner = createPlanner({ model: model.id, providers: [model], logger });

  const picked = await planner(board);
  assert.equal(picked?.id, only.id);
  assert.equal(planEvents(stateDir).length, 0, "neither plan.chosen nor plan.fallback is logged");
});

test("candidatesFor puts items from a file with an undone item last and respects n", () => {
  const first = stubItem(1);
  const undone = stubItem(2, { status: "undone", reason: "proven failed once" });
  const third = stubItem(3);
  const fourth = stubItem(4);
  const fifth = stubItem(5);
  // A queued chore in the same file as the undone item: it must move behind all the others.
  const sameFile = stubItem(6, { id: "commented-code:stub/file-2.py:60", file: "stub/file-2.py", startLine: 60, endLine: 62 });
  const board = boardOf([first, undone, third, fourth, fifth, sameFile]);

  // Fixed order is file-1, file-2 (line 60), file-3, file-4, file-5; the undone file's queued
  // item moves behind all the others, keeping the order otherwise.
  assert.deepEqual(
    candidatesFor(board, 5).map((item) => item.id),
    [first.id, third.id, fourth.id, fifth.id, sameFile.id]
  );
  assert.deepEqual(
    candidatesFor(board, 3).map((item) => item.id),
    [first.id, third.id, fourth.id]
  );
});
