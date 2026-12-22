// Shared contracts. The source of truth is the "Contracts" section of AGENTS.md.
// Change only by agreement of all four owners.

export type ChoreId =
  | "commented-code" | "unused-code" | "sonar-finding"      // fix overnight
  | "lint" | "typecheck" | "failing-test"                   // fix overnight, shared path
  | "skipped-test" | "flaky-test" | "todo-note"             // report only
  | "complex-function" | "duplicate-code" | "outdated-package";

export type ItemStatus = "queued" | "in_progress" | "merged" | "undone" | "skipped" | "reported";

export interface Item {
  id: string;                    // stable: `${chore}:${file}:${startLine}` or the SonarQube issue key
  chore: ChoreId;
  mode: "fix" | "report";
  file: string;                  // path relative to target root
  startLine: number;
  endLine: number;
  symbol?: string;               // function or class name, when the chore has one
  source: { tool: string; rule?: string; message?: string };   // check 1: never a guess
  status: ItemStatus;
  attempts: number;
  checks: CheckResult[];         // appended in order as each check finishes
  reason?: string;               // why it was undone or skipped, in one sentence
  commit?: string;               // merge commit in our fork, when merged
  spawnedBy?: string;            // item id whose fix revealed this one
  updatedAt: string;             // ISO 8601
}

export type CheckName = "found" | "allowed" | "doubted" | "in-bounds" | "proven" | "judged";

export interface CheckResult { check: CheckName; pass: boolean; detail: string; at: string }

export interface Board {
  version: 1;
  runId: string;
  target: { path: string; baseCommit: string };
  items: Item[];
  importMap: Record<string, string[]>;   // file -> files that import it
  currentItemId?: string;
}

export interface Scout { chore: ChoreId; find(targetRoot: string): Promise<Item[]> }
export interface Check { name: CheckName; run(item: Item, ctx: RunContext): Promise<CheckResult> }
export interface RunContext { targetRoot: string; stateDir: string; log: (event: LogEvent) => void }

export interface LogEvent {
  at: string;                    // ISO 8601, set by the logger
  runId: string;
  kind: string;                  // process.started | process.resumed | heartbeat | item.started |
                                 // check.finished | item.merged | item.undone | plan.changed | run.finished
  itemId?: string;
  data?: Record<string, unknown>;
}
