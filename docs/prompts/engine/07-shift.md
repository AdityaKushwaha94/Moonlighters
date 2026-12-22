# Engine task 07: the night works a whole shift

Read `AGENTS.md` (hard rules 4 and 6, "Board and log", "Log events"), `src/engine/loop.ts`,
`src/engine/night.ts`, `src/engine/board.ts`, `src/engine/log.ts`, `src/engine/stubs.ts`,
`test/engine/loop.test.ts` and `test/engine/night.test.ts`. Do not read `node_modules`. Do not
open `.env` or `.env.example`.

Change `src/engine/loop.ts` and `src/engine/night.ts`, write `test/engine/shift.test.ts`, add
tests to `test/engine/night.test.ts`, and add the rows named below to `AGENTS.md`. Change no other
file. Imports of our files use the `.ts` extension, types with `import type`. No enums, no
parameter properties, no new dependencies.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Why

`runNight` returns as soon as the queue is empty, and the process exits. The event needs six
unattended hours in a row. A night shift does not go home when the floor is clean: it stays, and
checks again. Without the new option nothing changes.

## `src/engine/loop.ts`

- `NightOptions` gains `until?: Date` (the end of the shift), `idleMs?: number` (default 900000,
  the wait between two looks at an empty queue) and `sleep?: (ms: number) => Promise<void>`
  (default: a real timer; tests pass a fake).
- `NightResult.stoppedBy` gains `"shift-ended"`.
- The loop, in this order on every round:
  1. `maxItems` reached: stop, "max-items", as now.
  2. `until` is set and `clock()` is at or past it: stop, "shift-ended". No new item starts.
  3. Pick the next item. If there is one, work it, as now.
  4. No item and no `until`: stop, "queue-empty", as now.
  5. No item and `until` is set: log `queue.idle` with
     `data: { until: <ISO>, waitSeconds, counts }`, where the wait is the smaller of `idleMs` and
     the time left. `await sleep(wait)`. If the shift is over now, stop, "shift-ended". Otherwise
     re-scout (below) and go round again.
- Re-scout: call `crew.baseCommit?.(targetRoot)` so the working copy follows the fork; if it
  throws, log `rescout.failed` with the error and carry on. Then run every scout the way the
  first scouting does (a scout that throws logs `scout.failed` and the others still run). Keep
  only items whose id is not on the board yet; report-only ones get status "reported". Add them
  with `addItems`. Log `rescout.finished` with `data: { found, added }`, `added` being the new ids.
  Nothing here may throw out of the loop.
- The heartbeat already runs on its own timer and keeps running while the loop sleeps.

## `src/engine/night.ts`

- A new flag `--hours <n>`: a number above zero, fractions allowed (`7.5`). Anything else throws
  with the usage text. Add it to `USAGE` and to `NightArgs` as `hours?: number`.
- Export `shiftEnd(stateDir: string, hours: number, now: Date): Date`: the shift starts at the
  time of the first event in that state folder's run log (use `readLog`), or at `now` when there
  is no log yet. The end is the start plus `hours`. So a restart after a kill keeps the same end.
- `main` passes `until: shiftEnd(args.stateDir, args.hours, new Date())` to `runNight` when
  `--hours` is given, and nothing otherwise.

## `AGENTS.md`

In the "Log events" table add two rows after `plan.changed`:

```
| `queue.idle` | | `until`, `waitSeconds`, `counts`: the queue is empty and the shift is not over |
| `rescout.finished` / `rescout.failed` | | `found`, `added` / `error`: the look for new work after an idle wait |
```

In "Commands", change the `npm run night` line to
`npm run night       start or resume the night run; add -- --crew real --hours 8 for a full shift`.

## Tests

`test/engine/shift.test.ts`, with `createStubCrew`, `mkdtempSync` state folders, a `clock` the
test controls and a fake `sleep` that records its argument and moves that clock forward by it.
Use a large `heartbeatMs`.

- No `until`: the result is "queue-empty" and no `queue.idle` event is logged.
- `until` one hour ahead, `idleMs` 15 minutes, two stub items: both merge, then four
  `queue.idle` events and four sleeps of 900000, and the result is "shift-ended".
- A crew like the stub crew whose first scout returns one extra `stubItem` from its second call
  on: after the first idle wait that item is added (`rescout.finished` with one id in `added`)
  and merged before the shift ends.
- `until` already in the past with items queued: "shift-ended", and no `item.started` is logged.
- A scout that throws during a re-scout: `runNight` still resolves, and `scout.failed` is logged.
- `until` ten minutes ahead with `idleMs` 15 minutes: the one sleep is 600000.

`test/engine/night.test.ts`: `--hours 7.5` parses to 7.5; `--hours 0`, `--hours -1` and
`--hours x` throw; `shiftEnd` on an empty state folder is `now` plus the hours; on a state folder
whose log starts at a known time it is that time plus the hours.

## Done when

`node --test test/engine/shift.test.ts test/engine/night.test.ts test/engine/loop.test.ts test/engine/kill.test.ts`,
`npm test` and `npm run typecheck` pass.
