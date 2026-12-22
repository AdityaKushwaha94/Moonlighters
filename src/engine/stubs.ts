// A crew that touches nothing. It lets the loop run before the real parts exist, and lets tests
// drive every path: a failing check, a throwing step, a kill in the middle of a merge.
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import type { Check, CheckName, Item, Scout } from "../contracts.ts";
import { CHECK_NAMES, type Crew, type StepId } from "./crew.ts";

export interface StubCrewOptions {
  items?: number;                         // fix items the stub scout returns (default 6)
  reportItems?: number;                   // report-only items (default 2)
  stepDelayMs?: number;                   // every step waits this long (default 0)
  failAt?: Record<string, StepId>;        // item id -> step that fails: a check says no, remove and merge throw
  throwAt?: Record<string, CheckName>;    // item id -> check that throws instead of answering
  effectsFile?: string;                   // one JSON line per step start and end, for tests
  rescanItems?: Record<string, Item[]>;   // file -> items the stub rescan returns
}

export interface StubEffect {
  itemId: string;
  step: StepId | "undo";
  phase: "start" | "end";
}

export const stubItemId = (n: number): string => `commented-code:stub/file-${n}.py:${n * 10}`;

export function stubItem(n: number, overrides: Partial<Item> = {}): Item {
  return {
    id: stubItemId(n),
    chore: "commented-code",
    mode: "fix",
    file: `stub/file-${n}.py`,
    startLine: n * 10,
    endLine: n * 10 + 2,
    source: { tool: "stub" },
    status: "queued",
    attempts: 0,
    checks: [],
    updatedAt: new Date(0).toISOString(),
    ...overrides
  };
}

export function createStubCrew(options: StubCrewOptions = {}): Crew {
  const { items = 6, reportItems = 2, stepDelayMs = 0, failAt = {}, throwAt = {}, effectsFile, rescanItems = {} } = options;

  const effect = (entry: StubEffect): void => {
    if (effectsFile !== undefined) appendFileSync(effectsFile, `${JSON.stringify(entry)}\n`);
  };

  /** Runs one step: records its start, waits, does the work, records its end. */
  const step = async <T>(itemId: string, id: StepId, work: () => T): Promise<T> => {
    effect({ itemId, step: id, phase: "start" });
    if (stepDelayMs > 0) await sleep(stepDelayMs);
    const result = work();
    effect({ itemId, step: id, phase: "end" });
    return result;
  };

  const check = (name: CheckName): Check => ({
    name,
    run: (item) =>
      step(item.id, name, () => {
        if (throwAt[item.id] === name) throw new Error(`stub ${name} cannot answer`);
        const pass = failAt[item.id] !== name;
        return { check: name, pass, detail: pass ? `stub ${name} passed` : `stub ${name} failed`, at: new Date().toISOString() };
      })
  });

  const scout: Scout = {
    chore: "commented-code",
    find: async () => Array.from({ length: items }, (_, index) => stubItem(index + 1))
  };

  const reportScout: Scout = {
    chore: "todo-note",
    find: async () =>
      Array.from({ length: reportItems }, (_, index) =>
        stubItem(index + 1, {
          id: `todo-note:stub/notes-${index + 1}.py:${index + 1}`,
          chore: "todo-note",
          mode: "report",
          file: `stub/notes-${index + 1}.py`
        })
      )
  };

  return {
    name: "stub",
    scouts: [scout, reportScout],
    checks: Object.fromEntries(CHECK_NAMES.map((name) => [name, check(name)])) as Record<CheckName, Check>,
    remover: {
      remove: (item) =>
        step(item.id, "remove", () => {
          if (failAt[item.id] === "remove") throw new Error("stub remove failed");
        })
    },
    merger: {
      merge: (item) =>
        step(item.id, "merge", () => {
          if (failAt[item.id] === "merge") throw new Error("stub merge failed");
          return { commit: `stub-${createHash("sha1").update(item.id).digest("hex").slice(0, 7)}` };
        }),
      undo: async (item) => {
        effect({ itemId: item.id, step: "undo", phase: "end" });
      }
    },
    baseCommit: async () => "stub-base",
    importMap: async () => ({}),
    rescan: async (file) => rescanItems[file] ?? []
  };
}
