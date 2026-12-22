# Tirion sessions: engine test suite

Tue 22 Dec 2026, 13:49 to 13:57 IST. Headless runs: `tirion --prompt <task> --mode build --format result-json --no-subagents`.
Tirion wrote every file under `test/engine/`, including the pull-the-plug test. The session data
is kept in Tirion's local store on the machine that ran it; the ids below identify each run.
The full export of each session (prompt, every step, every tool output) is next to this file as
`engine-test-<task>.html`, made with `tirion sessions export <id> --html`. The only edit to the
exports: the local home directory in file paths is shortened to `~/`.

| Task | Files written | Session | Model | Time | Tool calls | Tirion's own outcome |
|---|---|---|---|---|---|---|
| order | `test/engine/order.test.ts` | `sess_22f7502965185353` | FW-GLM-5.3 | 16 s | 3 | completed |
| log | `test/engine/log.test.ts` | `sess_66752cd9fe58cca2` | RL-DeepSeek-V4.1-Flash | 1 min 37 s | 22 | incomplete (see note 1) |
| board | `test/engine/board.test.ts` | `sess_f7a4890a43cd2104` | FW-GLM-5.3 | 1 min 45 s | 25 | incomplete (see note 2) |
| night | `test/engine/night.test.ts` | `sess_dc1905b641a3789d` | FW-GLM-5.3 | 16 s | 8 | completed |
| loop | `test/engine/loop.test.ts` | `sess_4f352b3091daa26c` | FW-GLM-5.3 | 1 min 51 s | 13 | incomplete (see note 2) |
| kill | `test/engine/kill.test.ts`, `test/engine/fixtures/night-child.ts` | `sess_71f66df4079a3d54` | FW-GLM-5.3 | 5 min 58 s | 24 | completed |

## Checked afterwards, outside Tirion

- `npm test`: 43 tests, 43 pass. Line coverage of `src/` 94%.
- `npm run typecheck`: clean after one hand edit (below).
- `test/engine/kill.test.ts` run four times in a row: four passes, 6 to 8 seconds each.

## Notes

1. The `log` task was a trial of a second model. Tirion reported it incomplete, but the file it
   left passes all four of its tests.
2. The four tasks `board`, `night`, `loop` and `kill` ran at the same time in one working copy.
   Tirion's completion check runs `npm run lint`, which type-checks every test file, including
   the half-written ones of the other three sessions. That is why two sessions ended
   "incomplete" although their own tests passed. One session also ran `git stash -u` and
   `git stash pop` to check whether the lint failure was its own, which briefly removed the other
   sessions' files. Nothing was lost. Lesson: one Tirion session per working copy.
3. One line was edited by hand after the runs: `result[0].id` became `result[0]?.id` in
   `test/engine/order.test.ts`, to satisfy `noUncheckedIndexedAccess`.
4. The source files under `src/engine/` were written with Claude Code, not Tirion. Three earlier
   Tirion runs on one large prompt covering the whole engine produced no files: the model spent
   45 to 120 seconds thinking before each step. Small prompts, one file each, fixed that.

## Prompts, verbatim

### order

```text
Read src/engine/order.ts and src/contracts.ts. Write test/engine/order.test.ts using node:test and node:assert/strict. Cover: chore priority order (commented-code before unused-code before sonar-finding); fewer importers in board.importMap first; then file name, then start line; report-mode items and items that are not queued are never returned; nextInFixedOrder returns undefined for a board with nothing queued. Build the Board and Item objects inline in the test file, no helper files. Imports of our files use the .ts extension. Run: node --test test/engine/order.test.ts  until it passes. Do not modify any other file. Do not read node_modules.
```

### log

```text
Read src/engine/log.ts and src/contracts.ts. Write test/engine/log.test.ts using node:test and node:assert/strict, with a fresh mkdtempSync directory under os.tmpdir() per test. Cover: three logged events are appended in order, each with at and runId; the heartbeat logs at once, fires again on a 20 ms interval, and stops after stop(); when the log file ends with a line that was cut short (no trailing newline), creating a new logger and logging puts the new event on its own line, readLogDetailed reports that damaged line number, and readLog returns only the valid events; readLog on a missing file returns an empty array. Imports of our files use the .ts extension. Run: node --test test/engine/log.test.ts  until it passes. Do not modify any other file. Do not read node_modules.
```

### board

```text
Read src/engine/board.ts, src/engine/stubs.ts (it exports stubItem and stubItemId for building items) and src/contracts.ts. Write test/engine/board.test.ts. Use node:test and node:assert/strict. Each test gets a fresh directory from mkdtempSync(join(tmpdir(), "nj-")). Imports of our files use the .ts extension. Do not modify any file under src/. If a test exposes a real bug in src/, leave the failing test in place and describe the bug in your final answer. Do not read node_modules.
Cover: saveBoard then loadBoard round-trips; loadBoard on an empty directory returns undefined; a leftover board.json.tmp containing garbage does not affect loadBoard; a file that is not a version 1 board throws, and a file that is not JSON throws; updateItem returns a new board, does not mutate its input, and sets updatedAt from the clock argument; updateItem on an unknown id throws; recordCheck twice with the same check name keeps one result and keeps other checks; addItems skips ids already on the board and returns the same board object when nothing is new; counts; isFinal; setCurrentItem sets and removes currentItemId; BoardStore.update persists to disk before returning.
Run: node --test test/engine/board.test.ts   until it passes.
```

### night

```text
Read src/engine/night.ts. Write test/engine/night.test.ts. Use node:test and node:assert/strict. Each test gets a fresh directory from mkdtempSync(join(tmpdir(), "nj-")). Imports of our files use the .ts extension. Do not modify any file under src/. If a test exposes a real bug in src/, leave the failing test in place and describe the bug in your final answer. Do not read node_modules.
Cover parseNightArgs(argv, env): --crew stub with defaults gives stateDir resolved from "state" and target resolved from "."; --target and --state-dir are resolved to absolute paths; JANITOR_TARGET_PATH from env is used when --target is absent and --target wins when both are given; --items and --step-delay-ms are parsed as whole numbers; a missing --crew throws; --crew with another value throws; a flag with no value throws; a non-numeric --items throws. Cover crewFor: crew stub returns a crew named "stub" and respects items (call its first scout and count the items); crew real throws.
Run: node --test test/engine/night.test.ts   until it passes.
```

### loop

```text
Read src/engine/loop.ts, src/engine/stubs.ts, src/engine/crew.ts, src/engine/board.ts and src/engine/log.ts. Write test/engine/loop.test.ts. Use node:test and node:assert/strict. Each test gets a fresh directory from mkdtempSync(join(tmpdir(), "nj-")). Imports of our files use the .ts extension. Do not modify any file under src/. If a test exposes a real bug in src/, leave the failing test in place and describe the bug in your final answer. Do not read node_modules.
Every test calls runNight({ stateDir, targetRoot: stateDir, crew: createStubCrew({...}), heartbeatMs: 60000 }) and then inspects loadBoard(stateDir), readLog(stateDir) and, where useful, the stub effects file (one JSON line { itemId, step, phase } per step start and end, plus { step: "undo", phase: "end" } for each undo).
Cover:
1. A clean run with 3 items and 2 report items: every fix item is merged with a commit, report items are "reported", the log has exactly one item.merged per fix item and one run.finished, the result has stoppedBy "queue-empty", the board has no currentItemId, and no checkpoint.json is left in the state directory.
2. failAt doubted for one item: that item is "skipped" with a reason, there is no undo effect and no remove effect for it, item.skipped is logged with data.step "doubted", and the other items are merged.
3. failAt proven for one item: that item is "undone", exactly one undo effect exists for it, item.undone is logged with data.step "proven", and the items after it are still merged.
4. throwAt found for one item: it is "skipped" and its reason contains "check threw".
5. failAt merge for one item: it is "undone" and has no commit.
6. rescanItems returns one new item for the file of the first item: the new item is on the board with spawnedBy set to the first item's id, it ends up merged, and plan.changed is logged.
7. maxItems 2 with 4 items: the first runNight returns stoppedBy "max-items" with 2 merged; a second runNight on the same state directory with a new stub crew finishes the rest; across both runs each item has exactly one item.merged event and exactly one "end" effect for its merge step; process.started is logged twice, first with data.resumed false then true.
Run: node --test test/engine/loop.test.ts   until it passes.
```

### kill

```text
Read src/engine/loop.ts, src/engine/stubs.ts, src/engine/workflow.ts and src/engine/log.ts. Write two files. Use node:test and node:assert/strict. Each test gets a fresh directory from mkdtempSync(join(tmpdir(), "nj-")). Imports of our files use the .ts extension. Do not modify any file under src/. If a test exposes a real bug in src/, leave the failing test in place and describe the bug in your final answer. Do not read node_modules.
File 1: test/engine/fixtures/night-child.ts. It takes two arguments, a state directory and an effects file, calls runNight({ stateDir, targetRoot: stateDir, crew: createStubCrew({ items: 6, reportItems: 1, stepDelayMs: 15, effectsFile }), heartbeatMs: 50 }), then calls process.exit(0).
File 2: test/engine/kill.test.ts, the pull-the-plug test. One test with a 120 second timeout. It spawns the child with spawn(process.execPath, [childPath, stateDir, effectsFile], { stdio: "ignore" }) and polls the effects file every 2 ms (parse it line by line, ignoring a last line that fails to parse). It kills the child with SIGKILL at four different moments, starting a new child after each kill: (a) when 3 step starts have been written in total, (b) when some item has a "merge" start without a matching "end", (c) when some item has a "remove" start without a matching "end", (d) when 9 more step starts have been written since the previous kill. If a child exits by itself before its kill condition is met, fail the test with a clear message. After the four kills, start a last child and wait for it to exit by itself.
Assert: the last child exits with code 0; every fix item on the board is "merged" and the report item is "reported"; the board has no currentItemId; no checkpoint.json is left; the log has exactly one item.merged event per fix item, exactly 5 process.started events, and at least one process.resumed event; every one of the 8 steps (found, allowed, doubted, remove, in-bounds, proven, judged, merge) of every fix item has at least one "end" effect; and finished work was not repeated: the number of "start" effects minus 48 (6 items times 8 steps) is at most 4, the number of kills.
Run: node --test test/engine/kill.test.ts   three times, until it passes every time.
```
