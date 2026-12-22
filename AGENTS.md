# Night Janitor: instructions for coding agents

Tirion reads this file automatically. It is the single source of truth for architecture, shared
contracts and rules. If a prompt conflicts with this file, this file wins; say so and stop.

## What we are building

Night Janitor is a crew of agents that runs unattended overnight against a target repository,
finds routine cleanup chores, fixes the safe ones through Tirion, proves each fix, and writes a
morning report. Hackathon: WeMakeDevs Night Shift. Deadline: Wed 23 Dec 2026, 11:59 PM IST.

Three tools are mandatory:

- **Tirion** writes this project's code, and at night makes every code change in the target.
- **Omega** (`@future-agi/omega-core`) runs the agents, checkpoints after every step, and resumes after a kill.
- **SonarQube Cloud** finds work, judges every change, and gates this repo's `main`.

## Hard rules

1. Never weaken, skip, delete or edit a test to make something pass. Not here, not in the target.
2. Never commit secrets. Configuration comes from environment variables listed in `.env.example`.
3. Install Omega only from the `@future-agi` npm scope. Never install anything from `@omega/*`.
   Omega's docs print imports as `@omega/core`; in this repo always write `@future-agi/omega-core`.
4. The night run must never wait for a human. No prompts, no confirmations, no interactive input.
   Anything that would ask is treated as a failure of that item: log the reason and move on.
5. Nothing is ever pushed, posted or opened against the upstream target. Our fork only.
6. Every state change is written to disk before the next step starts (see Board and Log).
7. Every step is idempotent. A step that was in flight when the process died runs again on resume,
   so each step begins by putting the target working copy back into a known state.
8. New code needs tests (`node --test`) and must keep the SonarQube quality gate green on `main`.
9. Stay inside the files your task names. Do not reformat or refactor unrelated code.

## Stack

- Node.js 22.18 or later (`.nvmrc`). TypeScript, ES modules, run directly with `node file.ts`
  (type stripping: no enums, no namespaces, no parameter properties; use `import type`).
- Tests: built-in `node --test`, coverage as lcov for SonarQube.
- Runtime dependencies: `@future-agi/omega-core` (pinned). Keep others to a minimum.
- The target repo (mealie fork) is Python 3.14 with `uv`. Its commands are configuration, not code.

## Layout and ownership

```
src/contracts.ts        shared types below. Change only by agreement of all four.
src/engine/             P1  loop, board, log, resume, planner agent
src/scouts/             P2  one finder per chore, import map, name search for the Skeptic
src/checks/             P2  checks 1-2 (found, allowed)   P3  checks 4-6 (bounds, proven, judged)
src/fix/                P3  Tirion call, git operations, SonarQube client, merge or undo
src/skeptic/            P4  Skeptic agent (check 3)
src/report/             P4  morning report
test/                   mirrors src/
state/                  runtime only, gitignored: board.json, checkpoint.json, run.log.jsonl
runs/                   committed evidence: the run log and morning report, one folder per run
docs/tirion-sessions/   exported Tirion sessions, proof that Tirion built this
```

P1 Yogesh, P2 Soumyadeep, P3 Aditya, P4 Sahil. Details in `docs/WORKPLAN.md`.

## Contracts (`src/contracts.ts`)

```ts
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
```

## The six checks, in order

First failure stops the item, undoes the change, and records the reason.

1. **found**: a tool flagged it (SonarQube, a linter, a test run, a search). Plain code.
2. **allowed**: chore is on the fix list and the file is not auth, payments, migrations or CI. Plain code.
3. **doubted**: the Skeptic agent finds no reason the change is unsafe (framework callbacks, required
   parameters, names built at runtime, re-exports). The Skeptic can only block: a timeout, an
   error or an answer that fails validation counts as unsafe.
4. **in-bounds**: the diff stays inside the chore's limits. Deletions only remove lines; fixes touch
   only the flagged file; no test file is changed.
5. **proven**: the chore's own proof passes, plus the target's build and full test suite.
6. **judged**: SonarQube analyses the change: no new issues, quality gate passes. The pull request
   targets the fork's default branch, the only one SonarQube Cloud's free plan analyses pull
   requests against. Look for an existing pull request for the item before opening one.

## Board and log

- `state/board.json` is the truth. Write it atomically (temp file, then rename) after every step.
- `state/run.log.jsonl` is append-only, one `LogEvent` per line. Write a `heartbeat` event every
  60 seconds so the log proves continuous unattended running. Log `process.started` with the pid on
  every start, and `process.resumed` with the item and step resumed from.
- `state/checkpoint.json` holds the latest Omega workflow checkpoint for the item in flight.
- After a run, copy `state/run.log.jsonl` and the morning report into `runs/<runId>/` and commit
  them unchanged. `state/` is gitignored, and the six-hour log has to be in the repo.
- Before a run, record a baseline: the fork's SonarQube numbers, and the target's tests run twice
  untouched. A test that fails on untouched code is listed as known and never blamed on an item.

### Log events

What the engine writes to `state/run.log.jsonl`. The morning report reads these; counts of final
results should come from the board, and the log gives the timeline.

| `kind` | `itemId` | `data` |
|---|---|---|
| `process.started` | | `pid`, `crew`, `resumed`, `node` |
| `process.resumed` | yes | `from: "checkpoint"` with `next` (step ids), or `from: "start"` |
| `process.stopped` | | `signal`, `pid` |
| `heartbeat` | | `pid`, `uptimeSeconds`, `currentItemId`, `counts` |
| `scout.finished` / `scout.failed` | | `chore`, `found` / `chore`, `error` |
| `board.created` | | `counts` |
| `run.baseline` | | the crew's numbers before the run (SonarQube's counts on the fork), once per run |
| `baseline.failed` | | `error`: the baseline could not be taken; the run goes on |
| `plan.chosen` | | `chosen`, `reason`, `candidates` (the Planner agent's pick) |
| `plan.fallback` | | `why`, `chosen` (the Planner fell back to the fixed order) |
| `plan.changed` | yes | `added` (item ids a merge revealed), `because` |
| `queue.idle` | | `until`, `waitSeconds`, `counts`: the queue is empty and the shift is not over |
| `rescout.finished` / `rescout.failed` | | `found`, `added` / `error`: the look for new work after an idle wait |
| `item.started` | yes | `attempts` |
| `step.started` | yes | `step` |
| `check.finished` | yes | `check`, `pass`, `detail` |
| `step.finished` | yes | `step`, and `commit` for the merge step |
| `tirion.finished` | yes | `outcome`, `exitCode`, `seconds`: the Remover's Tirion call ended, also when it failed |
| `item.merged` | yes | `commit` |
| `item.skipped` | yes | `step`, `reason`: failed before `remove`, nothing was changed |
| `item.undone` | yes | `step`, `reason`: failed from `remove` onward, the change was undone |
| `rescan.failed` / `undo.failed` / `resume.failed` | yes | `error` |
| `run.finished` | | `counts`, `stoppedBy` |

Exactly one of `item.merged`, `item.skipped`, `item.undone` is logged per item, also across kills.
"Saved by the Skeptic" is `item.skipped` with `data.step` equal to `doubted`. A crash that was
resumed is a `process.started` with `resumed: true`.

## Omega pattern (verified on `@future-agi/omega-core@1.9.0`, Node 22.22)

One Omega workflow per item. The runner emits `workflow.checkpointed` after every superstep and
awaits `onEvent`, so a synchronous saver is write-through. Omega does not persist checkpoints
itself. On resume, completed steps are not repeated and the in-flight step runs again.

```ts
import {
  AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry,
  defineWorkflow, inputStep, toolStep, agentStep, outputStep, tool
} from "@future-agi/omega-core";

const workflow = defineWorkflow({
  id: "janitor-item",
  name: "Night Janitor: one item",
  steps: [
    inputStep(),
    toolStep("remover", "remover", { arguments: { itemId: "{{input.itemId}}" } }),
    outputStep("final", { inputFrom: "nodes.remover.content" })
  ]
}).workflow;

const runner = new AgentWorkflowRunner({
  runtime: new OmegaRuntime({ tools, providers: new ProviderRegistry() }),
  agents: [],
  onEvent: (event) => {
    if (event.kind !== "workflow.checkpointed") return;
    // write { workflowRunId: event.workflowRunId, checkpoint: event.checkpoint } to a temp file, then rename
  }
});

await runner.run(workflow, { input: { itemId } });
// after a kill, in a new process, with the same tools registered:
await runner.resume(workflow, { input: checkpoint.state.input }, { checkpoint });
```

Checkpoint fields: `phase`, `superstep`, `completedNodeIds`, `nextNodeIds`, `state`, `graphFingerprint`.

More facts verified by running them on 1.9.0:

- The runner also takes `onCheckpoint: (checkpoint, { workflowRunId }) => void` with
  `durability: "sync"` (the default), which waits for the save at every superstep. Prefer it to
  filtering `onEvent`. `maxSupersteps` is a runner option.
- A tool that throws does not reject `run()`. The run resolves with `status: "failed"`, the failed
  step carries `status: "failed"` and `error` (the message), `output` is `{ error }`, and later
  steps do not run. Run statuses: `succeeded`, `failed`, `refused`, `waiting`.
- Each entry of `run.steps` has `nodeId`, `kind`, `status`, `superstep`, `startedAt`, `endedAt`,
  `input`, `output`. An agent step's text is `step.output.content`.
- Keyless tests: `import { scriptedModel } from "@future-agi/omega-core/testing"`, then
  `scriptedModel({ id, turns: [() => ({ content: "..." })] })`, register it with
  `new ProviderRegistry().register(model)` and set the agent's `model` to `model.id`.
- Running with no tool journal prints the warning `OMEGA_WORKFLOW_TOOL_JOURNAL_ABSENT`. It is
  expected: our steps are idempotent instead (hard rule 7).
Run Tirion as a worker with `CommandSubagentRunner`, `createShellSubagentProfile` and
`new LocalSandbox({ mode: "local", root, inheritEnv: false })` so it inherits no tokens.
Useful: `FileTraceSink`, `FileWorkflowRunStore`, `agent`, `runAgent`, `createOmega`, `defineTeam`.
Defaults to override for a long run: `maxTurns` 8, workflow `maxSupersteps` 64, call `timeoutMs` 300000.

## What SonarQube rejects, learned the hard way (22 Dec)

CI analyses every pull request and reports as the check `SonarCloud Code Analysis`. The gate fails
on any new bug or vulnerability. Never merge a pull request while that check is red: the gate on
`main` is a hackathon requirement.

- `array.sort()` with no compare function is a bug (S2871). Write
  `.sort((a, b) => a.localeCompare(b))`.
- A path that comes from the command line and reaches a process or file call is a vulnerability
  (S8707). Resolve it with `realpathSync` and check that it is the start folder or inside it before
  any use. `safeRoot` in `src/fix/config.ts` does this once it exists.
- A regular expression in which two neighbouring parts can match the same characters is flagged
  for backtracking (S8786), for example `(\.*)([\w.]*)`.
- New code needs 80% test coverage once a pull request adds 20 lines or more.

## Tirion at night

Call it headless from the Remover, one item per call, inside the target working copy:

```
tirion --prompt @<instruction file> -C <target working copy> --format result-json \
  --prompt-permission-mode fail-on-ask --timeout <seconds> --max-model-requests <n> --no-subagents
```

Exit 0 completed, 1 stopped or refused, 75 connection lost (safe to retry once), 143 timeout.
Tirion gets no GitHub or SonarQube token. Our own code commits, pushes and merges.

## The target, learned the hard way (22 Dec)

- Run every `uv` command in the target with `UV_FROZEN=1`. Without it `uv run` rewrites
  `uv.lock`, and the in-bounds check would then reject every item.
- The fork's default branch is `mealie-next`, not `main`.
- A scout's finding is a candidate, not a fact. Of the 36 blocks ruff's ERA001 flags in mealie as
  commented-out code, about 6 are dead code. The rest are semgrep test markers (`# ruleid:`,
  `# ok:`), documentation examples of data shapes, and code-generation markers (`# CODE_GEN_ID`).
  Deleting those passes every test. So the Skeptic (check 3) judges every fix item, commented-out
  code included: is this dead code, or a comment that carries meaning?
- A flagged range can be part of a larger comment block. The instruction to Tirion names the whole
  block to delete, and the in-bounds check compares against that block.
- Every run gets its own state folder (`--state-dir state/night-1`). The engine resumes whatever
  board it finds.
- Measured, Tirion headless under `--prompt-permission-mode fail-on-ask`, no permission stops:
  one dead line deleted in 9 seconds on a gateway model (environment: `PATH`, `HOME`, the model
  key), six lines in two blocks deleted in 11 seconds on a Claude plan (environment: `PATH`,
  `HOME`, `USER`; without `USER` the plan sign-in is not found). Both diffs were exactly the lines
  asked for.
- After a deletion, run the target's formatter on the changed file (`uv run ruff format <file>`).
  Deleting a block can leave a run of blank lines, and mealie's own lint (`ruff format --check`)
  then fails. The in-bounds check has to accept the formatter's blank-line removals in that file.
- Measured: mealie's full test run after a one-line deletion, 3,974 passed, between 91 and 224
  seconds depending on machine load. So one item that reaches the tests costs about 2 to 4
  minutes before SonarQube. Six hours needs on the order of a hundred such items, or many more
  that stop early at the Skeptic. Size the queue from this, not from the scout's raw count.

## Commands

```
npm test            node --test with lcov coverage
npm run lint        static checks
npm run night       start or resume the night run; add -- --crew real --hours 8 for a full shift
npm run report      write the morning report from the log
```
