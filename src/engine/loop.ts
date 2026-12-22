// The night loop. It scouts once, then works through the board one item at a time. Every state
// change is on disk before the next step starts, so a killed run carries on where it stopped.
import { setTimeout as delay } from "node:timers/promises";
import type { Board, Item, ItemStatus, RunContext } from "../contracts.ts";
import {
  BoardStore, type Clock, addItems, counts, createBoard, isFinal, loadBoard, setCurrentItem, updateItem
} from "./board.ts";
import { type Crew, type StepId, touchesTarget } from "./crew.ts";
import { type Logger, createLogger, readLog } from "./log.ts";
import { nextInFixedOrder } from "./order.ts";
import {
  type ItemRunOutput, type ItemRunner, clearCheckpoint, createItemRunner, loadCheckpoint, stepOfNode
} from "./workflow.ts";

export interface NightOptions {
  stateDir: string;
  targetRoot: string;
  crew: Crew;
  runId?: string;                 // used only when there is no board yet
  clock?: Clock;
  heartbeatMs?: number;           // default 60_000
  pickNext?: (board: Board) => Item | undefined | Promise<Item | undefined>;
  planner?: (logger: Logger) => NonNullable<NightOptions["pickNext"]>;   // wins over pickNext; called once
  maxItems?: number;              // stop after this many items in this process
  until?: Date;                   // the end of the shift: with it, an empty queue is waited out, not the end
  idleMs?: number;                // default 900_000: the wait between two looks at an empty queue
  sleep?: (ms: number) => Promise<void>;   // default: a real timer; tests pass a fake
}

export interface NightResult {
  runId: string;
  counts: Record<ItemStatus, number>;
  stoppedBy: "queue-empty" | "max-items" | "shift-ended";
}

const TERMINAL_EVENTS: Partial<Record<ItemStatus, string>> = {
  merged: "item.merged",
  undone: "item.undone",
  skipped: "item.skipped"
};
const TERMINAL_KINDS = Object.values(TERMINAL_EVENTS);

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const newRunId = (clock: Clock): string => `run-${clock().toISOString().replace(/[-:.]/g, "")}`;

/** What a finished workflow means for the item: which step failed, if any, and why. */
interface Outcome {
  ok: boolean;
  step?: StepId;
  reason?: string;
}

function outcomeOf(output: ItemRunOutput): Outcome {
  if (output.status === "succeeded") return { ok: true };
  const failed = output.steps.find((step) => step.status === "failed");
  const step = failed === undefined ? undefined : stepOfNode(failed.nodeId);
  const error = (failed as { error?: unknown } | undefined)?.error;
  const reason = typeof error === "string" ? error : error === undefined ? `workflow ended with status ${output.status}` : JSON.stringify(error);
  return { ok: false, ...(step === undefined ? {} : { step }), reason };
}

/** Runs every scout. One that throws is logged and the others still run. */
async function runScouts(crew: Crew, targetRoot: string, logger: Logger): Promise<Item[]> {
  const found: Item[] = [];
  for (const each of crew.scouts) {
    try {
      const items = await each.find(targetRoot);
      found.push(...items);
      logger.log({ kind: "scout.finished", data: { chore: each.chore, found: items.length } });
    } catch (error) {
      logger.log({ kind: "scout.failed", data: { chore: each.chore, error: message(error) } });
    }
  }
  // Report-only items are never changed: they go straight to the morning report.
  return found.map((item): Item => (item.mode === "report" ? { ...item, status: "reported" } : item));
}

async function scout(crew: Crew, targetRoot: string, runId: string, logger: Logger): Promise<Board> {
  const items = await runScouts(crew, targetRoot, logger);
  return createBoard({
    runId,
    targetPath: targetRoot,
    baseCommit: (await crew.baseCommit?.(targetRoot)) ?? "unknown",
    importMap: (await crew.importMap?.(targetRoot)) ?? {},
    items
  });
}

/** After an idle wait: follow the fork, scout again, and add what the board does not know yet. Never throws. */
async function rescout(store: BoardStore, crew: Crew, targetRoot: string, logger: Logger): Promise<void> {
  try {
    try {
      await crew.baseCommit?.(targetRoot);
    } catch (error) {
      logger.log({ kind: "rescout.failed", data: { error: message(error) } });
    }
    const found = await runScouts(crew, targetRoot, logger);
    const known = new Set(store.board.items.map((each) => each.id));
    const fresh = found.filter((each) => !known.has(each.id));
    if (fresh.length > 0) store.update((board) => addItems(board, fresh));
    logger.log({ kind: "rescout.finished", data: { found: found.length, added: fresh.map((each) => each.id) } });
  } catch (error) {
    logger.log({ kind: "rescout.failed", data: { error: message(error) } });
  }
}

/** The report's "before". A missing one must not stop the night. */
async function logBaseline(crew: Crew, logger: Logger): Promise<void> {
  if (crew.baseline === undefined) return;
  try {
    logger.log({ kind: "run.baseline", data: await crew.baseline() });
  } catch (error) {
    logger.log({ kind: "baseline.failed", data: { error: message(error) } });
  }
}

export async function runNight(options: NightOptions): Promise<NightResult> {
  const { stateDir, targetRoot, crew, clock = () => new Date(), heartbeatMs = 60_000, pickNext = nextInFixedOrder, maxItems, until, idleMs = 900_000, sleep = delay } = options;

  const existing = loadBoard(stateDir);
  const runId = existing?.runId ?? options.runId ?? newRunId(clock);
  const logger = createLogger({ stateDir, runId, clock });
  logger.log({
    kind: "process.started",
    data: { pid: process.pid, crew: crew.name, resumed: existing !== undefined, node: process.version }
  });

  const ctx: RunContext = {
    targetRoot,
    stateDir,
    log: (event) => logger.log({ kind: event.kind, ...(event.itemId === undefined ? {} : { itemId: event.itemId }), ...(event.data === undefined ? {} : { data: event.data }) })
  };

  try {
    let store: BoardStore;
    if (existing === undefined) {
      store = new BoardStore(stateDir, await scout(crew, targetRoot, runId, logger));
      logger.log({ kind: "board.created", data: { counts: counts(store.board) } });
      await logBaseline(crew, logger);
    } else {
      store = new BoardStore(stateDir, existing);
    }

    logger.startHeartbeat(heartbeatMs, () => ({ currentItemId: store.board.currentItemId ?? null, counts: counts(store.board) }));

    const runner = createItemRunner({ store, crew, ctx, logger, clock });
    const night = new Night(store, crew, ctx, logger, runner, clock);

    const pick = options.planner?.(logger) ?? pickNext;

    await night.resumeCurrent();

    let processed = 0;
    let stoppedBy: NightResult["stoppedBy"] = "queue-empty";
    for (;;) {
      if (maxItems !== undefined && processed >= maxItems) {
        stoppedBy = "max-items";
        break;
      }
      if (until !== undefined && clock().getTime() >= until.getTime()) {
        stoppedBy = "shift-ended";
        break;
      }
      const next = await pick(store.board);
      if (next !== undefined) {
        await night.work(next.id);
        processed += 1;
        continue;
      }
      if (until === undefined) break;

      const wait = Math.max(0, Math.min(idleMs, until.getTime() - clock().getTime()));
      logger.log({ kind: "queue.idle", data: { until: until.toISOString(), waitSeconds: wait / 1000, counts: counts(store.board) } });
      await sleep(wait);
      if (clock().getTime() >= until.getTime()) {
        stoppedBy = "shift-ended";
        break;
      }
      await rescout(store, crew, targetRoot, logger);
    }

    const result: NightResult = { runId, counts: counts(store.board), stoppedBy };
    logger.log({ kind: "run.finished", data: { counts: result.counts, stoppedBy } });
    return result;
  } finally {
    logger.stop();
  }
}

class Night {
  readonly #store: BoardStore;
  readonly #crew: Crew;
  readonly #ctx: RunContext;
  readonly #logger: Logger;
  readonly #runner: ItemRunner;
  readonly #clock: Clock;

  constructor(store: BoardStore, crew: Crew, ctx: RunContext, logger: Logger, runner: ItemRunner, clock: Clock) {
    this.#store = store;
    this.#crew = crew;
    this.#ctx = ctx;
    this.#logger = logger;
    this.#runner = runner;
    this.#clock = clock;
  }

  /** Starts a queued item and sees it through to a final status. */
  async work(itemId: string): Promise<void> {
    const attempts = this.#store.item(itemId).attempts + 1;
    clearCheckpoint(this.#store.stateDir);
    this.#store.update((board) => setCurrentItem(updateItem(board, itemId, { status: "in_progress", attempts }, this.#clock), itemId));
    this.#logger.log({ kind: "item.started", itemId, data: { attempts } });
    await this.#settle(itemId, () => this.#runner.run(itemId));
  }

  /** After a restart: finish the item that was in flight when the process died. */
  async resumeCurrent(): Promise<void> {
    const itemId = this.#store.board.currentItemId;
    if (itemId === undefined) return;

    if (isFinal(this.#store.item(itemId).status)) {
      // The process died after the final status was saved. Only the bookkeeping is left.
      this.#finish(itemId);
      return;
    }

    const saved = loadCheckpoint(this.#store.stateDir);
    if (saved !== undefined && saved.itemId === itemId) {
      this.#logger.log({ kind: "process.resumed", itemId, data: { from: "checkpoint", next: saved.checkpoint.nextNodeIds } });
      let output: ItemRunOutput | undefined;
      try {
        output = await this.#runner.resume(saved);
      } catch (error) {
        // For example the workflow changed between runs. Fall back to a clean restart of the item.
        this.#logger.log({ kind: "resume.failed", itemId, data: { error: message(error) } });
      }
      if (output !== undefined) {
        const settled = output;
        await this.#settle(itemId, async () => settled);
        return;
      }
    }

    await this.#undo(itemId);
    clearCheckpoint(this.#store.stateDir);
    this.#logger.log({ kind: "process.resumed", itemId, data: { from: "start" } });
    await this.#settle(itemId, () => this.#runner.run(itemId));
  }

  /** Turns a workflow result into the item's final status. One bad item never stops the night. */
  async #settle(itemId: string, run: () => Promise<ItemRunOutput>): Promise<void> {
    let outcome: Outcome;
    try {
      outcome = outcomeOf(await run());
    } catch (error) {
      outcome = { ok: false, reason: `engine error: ${message(error)}` };
    }

    if (outcome.ok) {
      // The merge step has already saved status "merged" and the commit.
      if (this.#store.item(itemId).status !== "merged") {
        this.#store.update((board) => updateItem(board, itemId, { status: "merged" }, this.#clock));
      }
    } else {
      let reason = outcome.reason ?? "unknown failure";
      // A failure before "remove" never changed the target. Anything later, or unknown, is undone.
      const changed = outcome.step === undefined || touchesTarget(outcome.step);
      if (changed) {
        const undoError = await this.#undo(itemId);
        if (undoError !== undefined) reason = `${reason}; undo also failed: ${undoError}`;
      }
      const status: ItemStatus = changed ? "undone" : "skipped";
      this.#store.update((board) => updateItem(board, itemId, { status, reason }, this.#clock));
    }

    this.#finish(itemId, outcome.step);
    if (outcome.ok) await this.#rescan(itemId);
  }

  /**
   * Bookkeeping after the final status is saved: log the terminal event exactly once, then clear
   * the current item. A crash between the two is repaired on restart by `resumeCurrent`.
   */
  #finish(itemId: string, step?: StepId): void {
    const item = this.#store.item(itemId);
    const kind = TERMINAL_EVENTS[item.status];
    if (kind !== undefined && !this.#terminalLogged(itemId)) {
      const data = item.status === "merged" ? { commit: item.commit ?? null } : { step: step ?? null, reason: item.reason ?? null };
      this.#logger.log({ kind, itemId, data });
    }
    this.#store.update((board) => setCurrentItem(board, undefined));
    clearCheckpoint(this.#store.stateDir);
  }

  #terminalLogged(itemId: string): boolean {
    return readLog(this.#store.stateDir).some((event) => event.itemId === itemId && TERMINAL_KINDS.includes(event.kind));
  }

  async #undo(itemId: string): Promise<string | undefined> {
    try {
      await this.#crew.merger.undo(this.#store.item(itemId), this.#ctx);
      return undefined;
    } catch (error) {
      this.#logger.log({ kind: "undo.failed", itemId, data: { error: message(error) } });
      return message(error);
    }
  }

  /** A merge can reveal new work, such as a helper that is now unused. Queue what the scout finds. */
  async #rescan(itemId: string): Promise<void> {
    if (this.#crew.rescan === undefined) return;
    const item = this.#store.item(itemId);
    try {
      const found = await this.#crew.rescan(item.file, this.#ctx.targetRoot);
      const known = new Set(this.#store.board.items.map((each) => each.id));
      const fresh = found.filter((each) => !known.has(each.id)).map((each): Item => ({
        ...each,
        spawnedBy: itemId,
        status: each.mode === "report" ? "reported" : each.status
      }));
      if (fresh.length === 0) return;
      this.#store.update((board) => addItems(board, fresh));
      this.#logger.log({ kind: "plan.changed", itemId, data: { added: fresh.map((each) => each.id), because: itemId } });
    } catch (error) {
      this.#logger.log({ kind: "rescan.failed", itemId, data: { error: message(error) } });
    }
  }
}
