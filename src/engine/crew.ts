// The crew: everything the engine calls but does not own. Each part is built by its owner and
// handed to the loop, so the engine can run on stubs from the first hour.
import type { Check, CheckName, Item, RunContext, Scout } from "../contracts.ts";

/** Makes the change in the target working copy. At night this is Tirion. */
export interface Remover {
  remove(item: Item, ctx: RunContext): Promise<void>;
}

export interface Merger {
  /** Merges the item's change into our fork. Must be safe to call twice for the same item. */
  merge(item: Item, ctx: RunContext): Promise<{ commit: string }>;
  /** Puts the target working copy back to its state before the item. Must be safe to call twice. */
  undo(item: Item, ctx: RunContext): Promise<void>;
}

export interface Crew {
  name: string;
  scouts: Scout[];
  checks: Record<CheckName, Check>;
  remover: Remover;
  merger: Merger;
  baseCommit?(targetRoot: string): Promise<string>;
  importMap?(targetRoot: string): Promise<Record<string, string[]>>;
  /** Re-scans one file after a merge, to find work the merge revealed. */
  rescan?(file: string, targetRoot: string): Promise<Item[]>;
  /** Numbers taken before the run starts, for the morning report's "before". */
  baseline?(): Promise<Record<string, string>>;
}

/** The steps of one item, in order. The first failure stops the item. */
export type StepId = CheckName | "remove" | "merge";

export const STEP_ORDER: readonly StepId[] = [
  "found", "allowed", "doubted", "remove", "in-bounds", "proven", "judged", "merge"
];

export const CHECK_NAMES: readonly CheckName[] = ["found", "allowed", "doubted", "in-bounds", "proven", "judged"];

/** True once the step can have changed the target, so a failure there needs an undo. */
export const touchesTarget = (step: StepId): boolean => STEP_ORDER.indexOf(step) >= STEP_ORDER.indexOf("remove");
