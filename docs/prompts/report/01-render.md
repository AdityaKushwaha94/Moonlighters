# Report task 01: render the morning report

Read `AGENTS.md` (especially "Board and log" and "Log events"), `src/contracts.ts`,
`src/engine/log.ts` and `src/engine/board.ts`. Do not read `node_modules`.

Write `src/report/render.ts` and `test/report/render.test.ts`. Do not change any other file.
Imports of our files use the `.ts` extension. No enums, no parameter properties.

## The function

```ts
export function renderReport(input: { events: LogEvent[]; damagedLines: number; board: Board }): string
```

Pure: no file, clock, network or model. Returns Markdown. **Every number comes from the events or
the board. If one is missing, print `not measured`; never guess or default to 0.**

Times are shown in IST (`Asia/Kolkata`) as `22 Dec, 7:33 PM`. Long lists show the first 10, then
`... and N more`. Escape `|` in any text that goes into a table.

## Sections, in this order

1. **Title and window.** `# Night Janitor: morning report`, the run id, target path and base
   commit from the board, first and last event time, the duration, and how it ended: `run.finished`
   with its `stoppedBy`; else the last `process.stopped` with its signal; else
   `no stop event: the process ended without logging one`.
2. **At a glance.** One short line each: merged, saved by the Skeptic, skipped at other checks,
   undone, still queued, reported for a human. Merged/undone/queued/reported come from the board
   (`counts`); saved and skipped come from `item.skipped` events (see 4 and 5).
3. **Merged.** One row per `item.merged`: chore, `file:startLine-endLine`, symbol, the pull request
   number and url (the last `pull-request.ready` for that item; a resume logs it again), the merge
   commit (first 7 characters), Tirion seconds (`tirion.finished`), test seconds (`proof.step`
   with `step: "tests"`, last one), and the `judged` check detail.
4. **Saved by the Skeptic.** `item.skipped` with `data.step === "doubted"`. Split by the reason:
   - **by the model**: reason starts with `unsafe:`. List each with file, symbol and the reason.
   - **by a rule**: reason starts with `rule ` or `missing evidence`. Group by the rule name (the
     word after `rule `, or `missing evidence`) with a count and one example each.
   - **not judged**: reason starts with `not judged`. Group by chore with a count.
5. **Skipped at other checks.** Other `item.skipped`: count per step, one example reason each.
6. **Undone.** Each `item.undone` with its step and reason. Write `None.` if there are none.
7. **Ran unattended.** Heartbeats, the longest gap between two events in seconds, process starts,
   resumes (`process.started` with `resumed: true`), and for each `process.resumed` the item and
   where it resumed from (`next` steps, or `start`). Damaged log lines.
8. **SonarQube.** The `run.baseline` numbers (bugs, vulnerabilities, code smells, duplicated lines
   %). "After": the last `run.baseline` logged after the first merge if there is one, otherwise
   `not measured`. Also: `N of M merged pull requests passed the quality gate`, from `judged`.
9. **Needs you.** Board items with `mode: "report"`, grouped by chore with a count.
   - `sonar-finding`: rank by severity, read from the message prefix (`BLOCKER`, `CRITICAL`,
     `MAJOR`, `MINOR`, `INFO`, in that order; no prefix ranks last), then by file. Show the top
     10 with severity, rule, `file:line` and the message without its prefix.
   - Other report chores (`skipped-test`, `todo-note`, ...): first 10 each by file and line.
10. **Planner.** Count of `plan.chosen` and `plan.fallback`.

## Tests

Build small events and boards in the test (no fixture file). Cover at least:
- a merged item with two `pull-request.ready` events shows the pull request once;
- the three kinds of Skeptic saves land in the right group;
- a run with no stop event, and one with `run.finished`;
- a missing `run.baseline` prints `not measured`;
- severity ranking puts `CRITICAL` before `MAJOR` before a message with no prefix;
- a list over 10 ends with `... and N more`;
- `|` in a reason is escaped.

## Done when

`node --test test/report/render.test.ts`, `npm test` and `npm run typecheck` pass.
