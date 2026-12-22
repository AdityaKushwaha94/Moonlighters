# Fix tasks, in order

One Tirion session per task, one after the other, in one working copy (see `docs/TIRION.md`).
Each task writes one source file and its test.

| Task | Builds | Needs |
|---|---|---|
| `01-config.md` | `src/fix/config.ts`: every setting, read once from the environment | |
| `02-exec.md` | `src/fix/exec.ts`: run a command with a clean environment | |
| `03-tirion.md` | `src/fix/tirion.ts`: the headless Tirion call, typed outcome, one retry | 02 |
| `04-git.md` | `src/fix/git.ts`: branch per item, commit, push, undo | 02 |
| `05-bounds.md` | `src/checks/bounds.ts`: check 4, the change stayed inside its limits | |
| `06-github.md` | `src/fix/github.ts`: pull requests and check runs in our fork | |
| `07-sonar.md` | `src/fix/sonar.ts`: quality gate and issues of a pull request | |
| `08-proven.md` | `src/checks/proven.ts`: check 5, finding gone and tests pass | 02 |
| `09-judged.md` | `src/checks/judged.ts`: check 6, SonarQube's verdict on the pull request | 04, 06, 07 |
| `10-remover.md` | `src/fix/remover.ts`: hands Tirion one instruction | 03, 04 |
| `11-merger.md` | `src/fix/merger.ts`: merge only after SonarQube passed, or undo | 04, 06 |
| `12-wiring.md` | `src/fix/index.ts`: builds all of the above for the engine | 01 to 11, scouts |

Measured by hand on 22 Dec, and built into these tasks:

- SonarQube Cloud analyses a pull request inside our fork by itself, about 90 seconds after it
  opens, and reports as the GitHub check run `SonarCloud Code Analysis`.
- A pull request that only deletes lines passes the gate with four conditions checked; coverage
  and duplication are not evaluated below 20 new lines.
- mealie's full test run after a one-line deletion: 87 seconds on an idle machine.
- The night process holds the tokens, so every child process gets a clean environment.
