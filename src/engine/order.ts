// The fixed order: safest chore first, then code that nothing else depends on.
// The Planner agent chooses among the first few of these; a bad answer falls back to this order.
import type { Board, ChoreId, Item } from "../contracts.ts";

const CHORE_PRIORITY: readonly ChoreId[] = [
  "commented-code", "unused-code", "sonar-finding", "lint", "typecheck", "failing-test"
];

const chorePriority = (chore: ChoreId): number => {
  const index = CHORE_PRIORITY.indexOf(chore);
  return index === -1 ? CHORE_PRIORITY.length : index;
};

const importers = (board: Board, item: Item): number => board.importMap[item.file]?.length ?? 0;

/** Every queued fix item, best candidate first. */
export function queuedInFixedOrder(board: Board): Item[] {
  return board.items
    .filter((item) => item.status === "queued" && item.mode === "fix")
    .sort((a, b) =>
      chorePriority(a.chore) - chorePriority(b.chore) ||
      importers(board, a) - importers(board, b) ||
      a.file.localeCompare(b.file) ||
      a.startLine - b.startLine ||
      a.id.localeCompare(b.id)
    );
}

export const nextInFixedOrder = (board: Board): Item | undefined => queuedInFixedOrder(board)[0];
