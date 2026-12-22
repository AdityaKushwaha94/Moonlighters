# Engine task 04: the live view's data

A read-only summary of a run in progress, for a web page that shows what the crew is doing.
This task builds only the data. The page and the server are task 05.

Read `AGENTS.md` (hard rules, "Log events", "What SonarQube rejects"), `src/contracts.ts`,
`src/engine/board.ts`, `src/engine/log.ts` and `src/engine/crew.ts`. Do not read `node_modules`.

Write `src/watch/state.ts` and `test/watch/state.test.ts`. Change no other file.
Imports of our files use the `.ts` extension. No enums, no parameter properties.

## `buildWatchState(stateDir: string, now: Date = new Date()): WatchState`

It only reads `board.json` and `run.log.jsonl` in `stateDir`, with `loadBoard` and
`readLogDetailed`. It never writes, never throws for a missing or half-written file, and never
runs a command. If there is no board or no log yet, the fields that depend on it are `null`, `0`
or empty, so the page can say "waiting for a run".

```ts
export interface WatchStep {
  step: StepId;                         // from src/engine/crew.ts, in STEP_ORDER
  state: "waiting" | "running" | "done" | "failed";
  detail: string | null;                // the check's detail, when there is one
}

export interface WatchState {
  generatedAt: string;                  // now, ISO 8601
  runId: string | null;
  target: string | null;                // board.target.path
  startedAt: string | null;             // first event
  lastEventAt: string | null;
  lastHeartbeatAt: string | null;
  secondsSinceLastEvent: number | null;
  status: "waiting" | "running" | "stalled" | "finished";
  longestGapSeconds: number;            // between two consecutive events
  damagedLines: number;
  processes: { started: number; resumed: number; crew: string | null; pid: number | null };
  counts: Record<ItemStatus, number>;
  total: number;
  savedBySkeptic: number;               // item.skipped events whose data.step is "doubted"
  byChore: Record<string, Record<ItemStatus, number>>;
  current: {
    id: string; chore: string; file: string; startLine: number; endLine: number;
    symbol: string | null; attempts: number; step: StepId | null; stepStartedAt: string | null;
  } | null;
  steps: WatchStep[];                   // always the eight steps, for the current item
  planner: { chosen: number; fallback: number; lastReason: string | null };
  throughput: { finished: number; perHour: number | null; etaMinutes: number | null };
  recentItems: {                        // the 15 most recently finished fix items, newest first
    id: string; chore: string; file: string; status: ItemStatus;
    reason: string | null; commit: string | null; step: string | null; at: string;
  }[];
  recentEvents: { at: string; kind: string; itemId: string | null; text: string }[];   // last 40, newest first
}
```

Rules:

- `status`: `waiting` with no events; `finished` when a `run.finished` event comes after the last
  `process.started`; otherwise `running` if the last event is at most 150 seconds before `now`
  (the heartbeat is every 60 seconds), else `stalled`.
- `current` is the board's `currentItemId` item, or `null`. Its `step` is the step of the last
  `step.started` event for that item.
- `steps` for the current item: a step with a `check.finished` (checks) or `step.finished`
  (`remove`, `merge`) event after the item's last `item.started` is `done`, or `failed` when the
  check did not pass; the step of the last `step.started` without such an event is `running`;
  the rest are `waiting`. With no current item, all eight are `waiting`.
- `throughput.finished` counts `item.merged`, `item.skipped` and `item.undone` events.
  `perHour` is that count divided by the hours from the first to the last event, `null` under
  five minutes. `etaMinutes` is `counts.queued / perHour * 60`, `null` when `perHour` is null or 0.
- `recentItems.step` and `.reason` come from the item's terminal event, `.at` is its time.
- `recentEvents.text` is one short human line per event, for example
  `check proven passed: 3974 tests`, `Planner chose <id>: <reason>`, `process started (resumed)`,
  `heartbeat`. Cut every text taken from the log or the board to 200 characters.
- Work in one pass over the events where you can: a night log has tens of thousands of lines.

## Tests

Use `node:test`, `node:assert/strict` and `mkdtempSync` state folders. Produce real boards and
logs with `runNight` and `createStubCrew` (`src/engine/loop.ts`, `src/engine/stubs.ts`), and
append hand-written events with `createLogger` where a case needs them. Pass a fixed `now`.

Cover: an empty folder gives `waiting` and nulls; a finished stub night gives `finished`, the
right counts, `total`, `throughput.finished` and `recentItems` newest first; a run stopped with
`maxItems` and a `now` 30 seconds after the last event is `running`, and with `now` ten minutes
later is `stalled`; a log that ends in the middle of an item (write `item.started`,
`step.started`, `check.finished` events by hand, and a board with `currentItemId` set) gives the
right `current` and the right `done`, `running` and `waiting` steps; a failed check gives a
`failed` step; `savedBySkeptic` counts only `doubted`; `planner` counts `plan.chosen` and
`plan.fallback` and keeps the last reason; a damaged log line is counted and the rest still
parses; long text is cut to 200 characters.

## Done when

`node --test test/watch/state.test.ts` and `npm run typecheck` pass, and the coverage summary of
`npm test` shows at least 90% lines for `src/watch/state.ts`.
