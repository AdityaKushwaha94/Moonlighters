// The board is the single source of truth for a run. It is written to disk atomically after
// every step, so a kill at any moment leaves either the previous board or the new one.
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from "node:fs";
import { join } from "node:path";
import type { Board, CheckResult, Item, ItemStatus } from "../contracts.ts";

export type Clock = () => Date;
const systemClock: Clock = () => new Date();

const FINAL_STATUSES: readonly ItemStatus[] = ["merged", "undone", "skipped", "reported"];
const ALL_STATUSES: readonly ItemStatus[] = ["queued", "in_progress", ...FINAL_STATUSES];

export const boardPath = (stateDir: string): string => join(stateDir, "board.json");

export const isFinal = (status: ItemStatus): boolean => FINAL_STATUSES.includes(status);

/** Write a file so that readers see the old content or the new content, never a partial file. */
export function writeFileAtomic(path: string, content: string): void {
  const tmp = `${path}.tmp`;
  const fd = openSync(tmp, "w");
  try {
    writeSync(fd, content);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, path);
}

export function loadBoard(stateDir: string): Board | undefined {
  const path = boardPath(stateDir);
  if (!existsSync(path)) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${(error as Error).message}`);
  }
  const board = parsed as Partial<Board> | null;
  if (board?.version !== 1 || !Array.isArray(board.items)) {
    throw new Error(`${path} is not a version 1 board`);
  }
  return board as Board;
}

export function saveBoard(stateDir: string, board: Board): void {
  mkdirSync(stateDir, { recursive: true });
  writeFileAtomic(boardPath(stateDir), `${JSON.stringify(board, null, 2)}\n`);
}

export interface CreateBoardInput {
  runId: string;
  targetPath: string;
  baseCommit: string;
  items: Item[];
  importMap?: Record<string, string[]>;
}

export function createBoard(input: CreateBoardInput): Board {
  const empty: Board = {
    version: 1,
    runId: input.runId,
    target: { path: input.targetPath, baseCommit: input.baseCommit },
    items: [],
    importMap: input.importMap ?? {}
  };
  return addItems(empty, input.items);
}

export function getItem(board: Board, id: string): Item {
  const item = board.items.find((candidate) => candidate.id === id);
  if (item === undefined) throw new Error(`No item ${id} on the board`);
  return item;
}

/** Returns a new board with one item patched. The input board is not changed. */
export function updateItem(board: Board, id: string, patch: Partial<Omit<Item, "id">>, clock: Clock = systemClock): Board {
  getItem(board, id);
  const updatedAt = clock().toISOString();
  return {
    ...board,
    items: board.items.map((item) => (item.id === id ? { ...item, ...patch, id, updatedAt } : item))
  };
}

/**
 * Records a check result on an item. A step that was in flight when the process died runs again
 * on resume, so a result for the same check replaces the earlier one instead of adding a second.
 */
export function recordCheck(board: Board, id: string, result: CheckResult, clock: Clock = systemClock): Board {
  const checks = [...getItem(board, id).checks.filter((existing) => existing.check !== result.check), result];
  return updateItem(board, id, { checks }, clock);
}

/** Adds items whose id is not on the board yet. Known ids are left untouched. */
export function addItems(board: Board, items: readonly Item[]): Board {
  const known = new Set(board.items.map((item) => item.id));
  const fresh: Item[] = [];
  for (const item of items) {
    if (known.has(item.id)) continue;
    known.add(item.id);
    fresh.push(item);
  }
  return fresh.length === 0 ? board : { ...board, items: [...board.items, ...fresh] };
}

export function setCurrentItem(board: Board, id: string | undefined): Board {
  const { currentItemId: _dropped, ...rest } = board;
  return id === undefined ? rest : { ...rest, currentItemId: id };
}

export function counts(board: Board): Record<ItemStatus, number> {
  const result = Object.fromEntries(ALL_STATUSES.map((status) => [status, 0])) as Record<ItemStatus, number>;
  for (const item of board.items) result[item.status] += 1;
  return result;
}

/** The board in memory plus its file. Every change goes through `update`, which saves before returning. */
export class BoardStore {
  readonly stateDir: string;
  #board: Board;

  constructor(stateDir: string, board: Board) {
    this.stateDir = stateDir;
    this.#board = board;
    saveBoard(stateDir, board);
  }

  get board(): Board {
    return this.#board;
  }

  item(id: string): Item {
    return getItem(this.#board, id);
  }

  update(change: (board: Board) => Board): Board {
    const next = change(this.#board);
    saveBoard(this.stateDir, next);
    this.#board = next;
    return next;
  }
}
