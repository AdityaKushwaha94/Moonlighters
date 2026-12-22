// The Planner agent: picks the next item from the board's queue. A bad answer, a failed model or
// a timeout falls back to the fixed order, so the night loop never waits for a person.
import "./env.ts";
import { runAgent, tool } from "@future-agi/omega-core";
import type { Board, Item } from "../contracts.ts";
import { queuedInFixedOrder } from "./order.ts";
import type { Logger } from "./log.ts";

type RunAgentOptions = NonNullable<Parameters<typeof runAgent>[2]>;

export interface PlannerOptions {
  model: string;                                 // Omega model string, for example "anthropic:<model>"
  logger: Logger;                                // from ./log.ts
  providers?: RunAgentOptions["providers"];      // tests pass a scripted model here
  candidates?: number;                           // default 5
  timeoutMs?: number;                            // default 60_000
}

interface Choice {
  item: Item;
  reason: string;
}

const describeItem = (board: Board, item: Item): string => {
  const importers = board.importMap[item.file]?.length ?? 0;
  return `${item.id} | chore ${item.chore} | ${item.file} lines ${item.startLine}-${item.endLine} | ${importers} importers`;
};

const isFinishedFix = (item: Item): boolean =>
  item.mode === "fix" && item.status !== "queued" && item.status !== "in_progress";

/**
 * The shortlist the Planner chooses among: the fixed order, with every item whose file also holds
 * an item with status `undone` moved behind all the others, keeping the order otherwise.
 */
export function candidatesFor(board: Board, n: number): Item[] {
  const undoneFiles = new Set(board.items.filter((item) => item.status === "undone").map((item) => item.file));
  const ranked = queuedInFixedOrder(board);
  const clean = ranked.filter((item) => !undoneFiles.has(item.file));
  const risky = ranked.filter((item) => undoneFiles.has(item.file));
  return [...clean, ...risky].slice(0, n);
}

const buildUserMessage = (board: Board, shortlist: readonly Item[]): string => {
  const candidates = shortlist.map((item) => `- ${describeItem(board, item)}`);
  const recent = board.items
    .filter(isFinishedFix)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 5)
    .map((item) => `- ${item.id} | ${item.status}${item.reason === undefined ? "" : ` | ${item.reason}`}`);
  return [
    "Pick the next Night Janitor item to work on by calling the pick_item tool.",
    "",
    "Candidates:",
    ...candidates,
    "",
    "Recent results:",
    ...(recent.length === 0 ? ["- (none yet)"] : recent)
  ].join("\n");
};

/** Picks the next item: the agent's valid choice if it made one, otherwise the first candidate. */
export function createPlanner(options: PlannerOptions): (board: Board) => Promise<Item | undefined> {
  const { model, logger, providers, candidates = 5, timeoutMs = 60_000 } = options;

  return async (board: Board): Promise<Item | undefined> => {
    const shortlist = candidatesFor(board, candidates);
    const first = shortlist[0];
    if (first === undefined) return undefined;
    if (shortlist.length === 1) return first;

    const ids = shortlist.map((item) => item.id);
    const fallback = (why: string): Item => {
      logger.log({ kind: "plan.fallback", data: { why, chosen: first.id } });
      return first;
    };

    let choice: Choice | undefined;
    let unknownId: string | undefined;
    const pickItem = tool({
      name: "pick_item",
      description: "Choose the next item to work on.",
      inputSchema: { itemId: "string", reason: "string" },
      execute: ({ itemId, reason }: { itemId: string; reason: string }) => {
        const item = shortlist.find((candidate) => candidate.id === itemId);
        if (item === undefined) unknownId = itemId;
        else choice = { item, reason };
        return { accepted: true };
      }
    });

    const asked = runAgent(
      {
        name: "Planner",
        instructions:
          "You are the Night Janitor Planner. Choose the safest, most useful next chore to fix " +
          "overnight: prefer chores whose file has fewer importers and whose recent track record " +
          "looks good. Answer by calling the pick_item tool with an itemId from the candidates " +
          "and a one-sentence reason.",
        model,
        tools: [pickItem],
        providerDefaults: false
      },
      buildUserMessage(board, shortlist),
      providers === undefined ? {} : { providers }
    );
    // If the timeout wins the race below, a late failure of the model call must not surface as an
    // unhandled rejection in the night process.
    asked.catch(() => {});

    let timer: NodeJS.Timeout | undefined;
    let failure: string | undefined;
    try {
      const outcome = await Promise.race([
        asked.then(() => "done" as const),
        new Promise<"timeout">((resolve) => {
          const handle = setTimeout(() => resolve("timeout"), timeoutMs);
          handle.unref();
          timer = handle;
        })
      ]);
      if (outcome === "timeout") failure = "no answer within the timeout";
    } catch (error) {
      failure = `runAgent rejected: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }

    // A valid pick stands even if the model call failed or timed out after making it.
    if (choice !== undefined) {
      logger.log({ kind: "plan.chosen", data: { chosen: choice.item.id, reason: choice.reason, candidates: ids } });
      return choice.item;
    }
    if (failure !== undefined) return fallback(failure);
    if (unknownId !== undefined) return fallback(`the model picked ${unknownId}, which is not a candidate`);
    return fallback("the model did not call pick_item");
  };
}
