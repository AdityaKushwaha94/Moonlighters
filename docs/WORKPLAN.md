# Work plan

Written Tue 22 Dec, noon IST. Names and eight plan changes added at 12:30 PM. Deadline:
**Wed 23 Dec, 11:59 PM IST**. Read `AGENTS.md` first: it holds the architecture and the shared
contracts every part builds against.

## Where we stand

| Item | State |
|---|---|
| Team registered on WeMakeDevs | Done |
| Repo public, created during the hackathon | Done |
| Open-source license, `.gitignore`, `.env.example` | Done (MIT) |
| Names against Person 1 to 4 | Done (see Team) |
| Folder layout | Done: placeholder README files only, no code |
| Omega kill and resume on published packages | **Verified.** `@future-agi/omega-core@1.9.0`, Node 22.22.2. Killed with SIGKILL mid-step, resumed in a new process, finished steps not repeated, in-flight step ran again. |
| mealie dependency install (`uv sync --group dev`) | **34 seconds** on an 8-core Mac, Python 3.14 |
| mealie full test run | **3 min 44 s** wall clock with `uv run pytest -n auto --dist loadfile` (sqlite): 3,974 passed, 18 skipped, 0 failed. `ruff check .` is clean. Under the 5-minute target, so about 40 items fit in a 7-hour night. |
| mealie fork under this repo's owner account | Not yet |
| Tirion installed, headless run tried | Not yet |
| SonarQube Cloud projects (this repo, mealie fork) | Not yet |
| Model for the Omega agents chosen | Not yet |

## Rules that can disqualify us

- **Tirion is the main build tool.** Project code is written by Tirion. Record your screen while it
  builds: the video must show it. Every other AI tool goes in the README table.
- **Six hours in a row, untouched.** Answering an agent's question counts as touching it.
- **Pull the plug.** Kill it mid-job, start it again, it carries on. Judges repeat this themselves.
- **Quality gate green on `main`**, using the event's gate, unchanged.
- **No secrets in the repo.** No faked logs, no staged demo, no code or data from an employer.
  Personal machines and personal keys only.
- Code, agents and SonarQube project all created during the hackathon.

## Team

| Person | Name | Part | Owns |
|---|---|---|---|
| 1 | **Yogesh** | Engine and Planner | The six-hour run |
| 2 | **Soumyadeep** | Scouts | The target working copy |
| 3 | **Aditya** | Fix and prove | GitHub (repo owner) and SonarQube |
| 4 | **Sahil** | Skeptic, morning report, submission | Everything we hand in |

Yogesh proved the Omega kill and resume and wrote the contracts, so he takes the engine. Aditya
owns this repo's account, and only the owner can merge, add collaborators, fork under the same
account and connect SonarQube Cloud. Soumyadeep and Sahil can swap: give the Skeptic to whoever
reads Python and writes prompts more comfortably.

## Scope for tonight

Build the narrow version first. Widen only when it runs end to end.

1. **Must have:** commented-out code (row 1) and unused code with the Skeptic (row 2), all six checks,
   board, log with heartbeat, resume, morning report.
2. **Then:** safe SonarQube findings (row 3). Report-only scouts for switched-off tests and TODO notes.
3. **Only if ahead:** lint, type and failing-test path (rows 4 to 6), remaining report-only scouts.

The Planner starts as a fixed order (safest chore first, then files nothing imports) with an Omega
agent choosing among the next few candidates. If the agent's answer is invalid, fall back to the
fixed order. Never cut the board, the log or the resume.

## Do first, before any code (by 1:00 PM)

1. **Aditya:** add Yogesh, Soumyadeep and Sahil as collaborators here. Fork `mealie-recipes/mealie`
   under the same account and add them there too. Note the fork's default branch name.
2. **Aditya:** sign in to SonarQube Cloud with that GitHub account and import both repos. Note the
   fork's issue count, by rule.
3. **Yogesh:** run the bootstrap prompt below and push to `main`. Nobody else can start until it lands.
4. **Everyone:** Node 22.18 or later, Tirion installed and signed in to a model. Start screen
   recording whenever Tirion writes code.
5. **Together:** pick the model and who pays (see Decisions).

## Who does what

Each person works only in their own folders and builds against fake data until the checkpoint,
using the types in `src/contracts.ts`.

### Yogesh (Person 1): engine and Planner. Owns the six-hour run.

- Folders: `src/engine/`, `test/engine/`, `package.json`, `src/contracts.ts` (bootstrap only).
- Builds: bootstrap skeleton, board with atomic writes, JSONL log with 60-second heartbeat, the
  per-item Omega workflow, checkpoint saver, resume on start, Planner agent, `npm run night`.
- First hour: after the bootstrap, a stub for every step (scout, skeptic, remover, checks, merge)
  that the others replace later, so the loop runs from the start.
- After the checkpoint: the Planner; after each merge ask the scout to re-scan that file and queue
  what it finds; raise `maxSupersteps` and the call timeout; rehearse for 30 minutes with two kills.
- **Queue at least nine hours of work.** Time one item in the rehearsal and multiply. If the queue
  empties at hour five, the run ends early and we do not qualify.
- After the run: copy `state/run.log.jsonl` and the morning report into `runs/<runId>/` and commit
  them unchanged. `state/` is gitignored, and the six-hour log has to be in the repo.
- Done when: `kill -9` at any step, restart, and the run continues with no item done twice.

First Tirion prompt (run this before anyone else starts, then push to `main`):

> Read AGENTS.md. Bootstrap the project: package.json (ES modules, Node >= 22.18, scripts from the
> Commands section, `@future-agi/omega-core` pinned to 1.9.0), tsconfig.json for type checking only,
> and `src/contracts.ts` exactly as specified. The folders in the layout already exist, each with a
> README line; keep those files. Add `node --test` with lcov coverage output. Add one passing test.
> Do not add other dependencies.

Second prompt:

> Read AGENTS.md. In `src/engine/`, implement the board store (atomic write, load, update item), the
> JSONL logger with a 60-second heartbeat, and the per-item Omega workflow using the verified pattern,
> with every step as a stub tool that calls an injected function. Implement resume: on start, load
> the board; if an item is in progress and a checkpoint exists, resume it; otherwise continue with the
> next queued item. Add a test that runs the loop in a child process, kills it with SIGKILL mid-step,
> restarts it, and asserts every item finished exactly once.

### Soumyadeep (Person 2): Scouts. Owns the target working copy.

- Folders: `src/scouts/`, `src/checks/found.ts`, `src/checks/allowed.ts`, their tests.
- Does by hand first: clone Aditya's fork of mealie, confirm `uv sync --group dev` and the tests
  run. Run `ruff check --select ERA001` and `vulture` on it and commit both outputs as fixtures.
- Builds: one Scout per chore returning `Item[]`, the import map, checks 1 and 2 in plain code.
- **For the Skeptic, by 3:00 PM:** `src/scouts/name-search.ts`, which returns every text hit for a
  name across the target, and 20 labelled examples from mealie's vulture list under
  `test/fixtures/skeptic/`: 10 alive (route handlers, database callbacks, migration functions) and
  10 truly unused.
- After the checkpoint: a SonarQube scout that reads the fork's issue list with `SONAR_TOKEN`
  (commented-out code first, then safe findings), so each merge closes a SonarQube issue and the
  report can show the count falling. ruff stays as the fallback. Report-only scouts for
  switched-off tests and TODO notes. A re-scan of one file for the Planner.
- Wednesday: the fresh-clone test. Follow the README on a clean checkout, including pull the plug.
- Done when: `node src/scouts/run.ts <target>` prints a board of real items from the fork.

First Tirion prompt:

> Read AGENTS.md. In `src/scouts/`, implement the `Scout` interface for `commented-code` (run
> `ruff check --select ERA001 --output-format json` in the target and map results to `Item`) and
> `unused-code` (run `vulture --min-confidence 60` and parse its output). Implement
> `src/checks/found.ts` and `src/checks/allowed.ts`: allowed fails for any path matching auth, login,
> security, payment, migration, alembic, `.github` or test files. Unit-test the parsers against
> fixture output committed under `test/fixtures/`. No network calls.

### Aditya (Person 3): fix and prove. Owns GitHub and SonarQube.

- Folders: `src/fix/`, `src/checks/bounds.ts`, `src/checks/proven.ts`, `src/checks/judged.ts`, tests.
- Does by hand first: the fork and both SonarQube Cloud projects (see Do first). The fork must sit
  under the account that owns this repo, because SonarQube Cloud imports from the account it is
  connected to. Add CI analysis with the lcov report to this repo straight away, and confirm what
  the event's gate requires: a coverage condition fails if no coverage report is uploaded. Create
  the SonarQube and GitHub tokens and share them privately, never in the repo.
- Builds: the headless Tirion call with no tokens, git branch per item, the bounds guard on the
  diff, the test runner, the SonarQube poll, merge or undo.
- **Pull requests target the fork's default branch.** SonarQube Cloud's free plan only analyses
  pull requests against the project's main branch, and mealie's may not be called `main`.
- After the checkpoint: make every step safe to run twice (reset the branch first, look for an
  existing pull request before opening one, check "already merged" before merging); retry once on
  exit code 75; get this repo's gate green, including every security hotspot reviewed.
- **Baseline before the run:** record the fork's SonarQube numbers, and run the fork's tests twice
  untouched. The report needs a "before", and a test that fails on untouched code would fail
  every item.
- Done when: one hand-picked commented-out block goes through checks 4 to 6 and merges in the fork,
  and a failing one is undone cleanly.

First Tirion prompt:

> Read AGENTS.md. In `src/fix/`, implement `runTirion(instructionFile, workingCopy, options)` that
> spawns the headless command from the "Tirion at night" section with an environment containing only
> PATH, HOME and the model provider variable named in options, enforces the timeout, parses the
> result-json, and maps exit codes to a typed outcome. Implement `src/checks/bounds.ts`: given a
> unified diff and an Item, pass only if every changed file is the item's file, no test file changed,
> and for deletion chores no line was added. Unit-test both with a fake executable and fixture diffs.

### Sahil (Person 4): Skeptic, morning report, submission.

- Folders: `src/skeptic/`, `src/report/`, tests, `README.md`.
- Does by hand first: confirm all four are registered and have starred Omega. Ask on the hackathon
  Discord which quality gate is "the event's gate", and where the submission page and feedback
  form are. Everyone adds to `docs/feedback-notes.md` through the build.
- Builds: the morning report from the log, then the Skeptic agent (given the symbol, its file, and
  every text hit for its name from `src/scouts/name-search.ts`, answer safe or unsafe with a
  reason, as validated JSON).
- **The Skeptic can only block.** A timeout, an error or an answer that fails validation counts as
  unsafe. A wrong "safe" still has to pass the tests.
- After the checkpoint: run the Skeptic on the 20 labelled examples and tune until no live code
  gets through. Add the NEEDS YOU section. The report must be written at the end of the run with
  nobody present.
- Also owns: demo video, feedback form, social posts, the submission itself.
- Done when: the Skeptic rejects a FastAPI route handler and a SQLAlchemy callback from mealie's
  vulture list and accepts a truly unused helper; the report renders from a fixture log.

First Tirion prompt:

> Read AGENTS.md. In `src/report/`, implement `renderReport(logPath, boardPath)` that reads the
> JSONL log and the board and returns a plain-text morning report: run window, counts of merged,
> saved by the Skeptic, undone (each with its reason), crashes resumed, SonarQube issue count before
> and after, then a NEEDS YOU section listing report-only items ranked by age or severity. Every
> number must come from the log or the board; if a number is missing print "not measured". Unit-test
> against a fixture log and board.

## Who waits on whom

| Needs | From | By |
|---|---|---|
| Bootstrap and contracts on `main` | Yogesh | Tue 1:00 PM |
| The fork, collaborator access | Aditya | Tue 12:30 PM |
| SonarQube token and project keys | Aditya | Tue 1:00 PM |
| Name search and 20 labelled examples | Soumyadeep | Tue 3:00 PM |
| Real items for the first full pass | Soumyadeep | Tue 4:00 PM |
| Checks 4 to 6 working on one block | Aditya | Tue 4:30 PM |
| Skeptic and report callable by the loop | Sahil | Tue 7:00 PM |
| Tirion clips for the video | Everyone | Tue night |

## Rules for all four

- Tirion writes the code. Record the screen while it does.
- Save your Tirion sessions: run `/export` at the end of each one and commit the file under
  `docs/tirion-sessions/`. It is our proof that Tirion built this.
- Stay in your own folders. `src/contracts.ts` changes only when all four agree.
- New code needs tests. The gate wants coverage on new code, so untested code turns `main` red.
- Small pull requests, merged often: at least every two hours.

## Timeline (IST)

| When | What |
|---|---|
| Tue 12:00 to 13:00 | Everyone: Node 22, Tirion installed and signed in to a model. Yogesh pushes the bootstrap. Aditya forks mealie and creates both SonarQube projects. Soumyadeep clones the fork. |
| Tue 13:00 to 17:00 | Each person builds in their own folders against fake data. Merge to `main` often. |
| **Tue 17:00** | **Checkpoint.** One commented-out block passes all six checks and merges in the fork. If not, drop everything except row 1 and the resume. |
| Tue 17:00 to 21:00 | Add unused code and the Skeptic. Rehearse: 30-minute run with two kills. Baseline. Queue sized. |
| Tue 21:30 | Freeze. Tag the commit. Laptop on power, sleep disabled, stable network, spending cap on the model key. |
| **Tue 22:00** | **The real run.** Seven to eight hours. Nobody touches it. |
| Wed 06:00 | Check the log. Commit the log and report under `runs/`. If the run failed, fix and restart by 11:00 (ends 17:00). |
| Wed morning | Morning report, README, fresh-clone test, pull-the-plug recording, demo video. |
| **Wed 21:00** | **Submit.** Three hours of margin. |

## Decisions needed today

1. **Model** for the Omega agents and for Tirion: paid key, free tier, or local Ollama. A local
   model costs nothing but must handle tool calls and a 10,000-token prompt. Suggested: one paid
   key with a spending cap for the night, because tonight must not fail.
2. **Whose machine** runs the night. It needs Tirion, Node 22.18 or later, Python 3.14 with `uv`.
   Suggested: the machine the measurements above were taken on.
3. **Pitch wording.** The rules say "pick a boring developer chore". Lead with one: dead code
   cleanup. Present the other chores as the same loop extended.
4. **License.** MIT was picked as a default. Change it if the team prefers another.

## Still unknown, and who settles it

| Unknown | Owner | If it goes wrong |
|---|---|---|
| Does SonarQube analyse a pull request inside the fork? | Aditya, Tue 1 PM | Judge on the fork's issue list instead, and say so in the README. |
| Does SonarQube list enough fixable issues on mealie? | Aditya, Tue 1 PM | Use ruff's list. |
| Does Tirion run headless with no questions and no tokens? | Aditya, Tue 1 PM | The Remover writes the edit itself for tonight. This costs "working together" points. |
| Which gate is the event's, and what does it need for coverage? | Sahil | Assume the default: 80% coverage on new code. |
| Will the chosen model handle tool calls all night within budget? | Yogesh | Find out in the rehearsal, not at 10 PM. |
| Where are the submission page and the feedback form? | Sahil | Ask on Discord today. |

## Submission checklist

- [ ] Public repo, README: what the agents do, how to run them, every AI tool used (Sahil)
- [ ] Open-source license, no secrets committed (Aditya)
- [ ] SonarQube Cloud project link, gate passing on `main` (Aditya)
- [ ] Run log under `runs/`: at least six unattended hours in a row (Yogesh)
- [ ] Pull-the-plug test works from a fresh clone (Soumyadeep)
- [ ] Demo video, three minutes or less: Tirion building, agents working, pull-the-plug test (Sahil)
- [ ] Feedback form on Tirion and Omega (Sahil)
- [ ] All four registered on WeMakeDevs; Omega starred on GitHub (Sahil checks)
- [ ] Optional: X and LinkedIn posts before the deadline, tagging Sonar, Future AGI, WeMakeDevs (Sahil)
