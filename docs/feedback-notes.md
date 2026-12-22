# Feedback notes for Sonar and Future AGI

Everyone adds a line whenever something works well, breaks or is missing. Sahil fills the
hackathon's feedback form from this file on Wednesday.

## Tirion

### What worked

- Installer verified the release checksum and the Developer ID signature, needed no admin rights, and `--no-app --no-shell-update --dry-run` showed exactly what it would do first. (Yogesh, 22 Dec)
- `tirion doctor --json` and `tirion config validate` gave clear pass or fail answers, good for scripts. (Yogesh)
- Headless `--prompt @file --format result-json` with `--prompt-permission-mode fail-on-ask` ran with no questions on an Anthropic-compatible gateway and a custom model name. (Yogesh)
- Small, single-file tasks are fast: a test file for one module took 16 seconds and 3 tool calls headless, and passed first time. A pull-the-plug test (spawn a child, SIGKILL it at four chosen moments, assert on the result) took 6 minutes and passed four runs in a row. (Yogesh, 22 Dec)
- The per-session event log and trace on disk made it possible to see exactly where time went. (Yogesh)
- Headless on a Claude plan through the built-in `claude_code` provider profile: the fix and prove code was built as fourteen tasks, one source file and its test each. The twelve run on this setup took 14 to 62 seconds each, and every finished task passed its tests without a second attempt. Three other runs died on provider errors, see "What broke". (Aditya, 22 Dec)
- As the Remover at night, under `--prompt-permission-mode fail-on-ask` with an environment of `PATH`, `HOME`, `USER`, `LANG` and one provider variable: a one-line deletion took 8 to 11 seconds, and the diff was exactly the line asked for, three times out of three. (Aditya)

### What broke

- With a custom provider profile (`service = "anthropic"`, own `base_url`), an `ANTHROPIC_BASE_URL` variable in the shell silently overrode the profile's `base_url`. The request went to the wrong path and failed with a bare `404 Not Found`. `tirion providers show` still printed the profile's URL, so nothing pointed at the variable. Fix: unset `ANTHROPIC_BASE_URL` when starting Tirion. (Yogesh)
- The error for that 404 did not print the URL it called. We had to point Tirion at a local echo server to find out no request was reaching the profile's address. (Yogesh)
- One large prompt (four source files and five test files) produced nothing in three runs. The model thought for 45 to 120 seconds before each step, with thinking blocks up to 181 KB. `--reasoning-effort low` was sent but made no difference on our gateway model; that part is the model's, not Tirion's. Splitting the work into one-file prompts fixed it. (Yogesh)
- `--prompt-permission-mode fail-on-ask` ends the whole run at the first command that needs approval, here a `node` call with an inline script. The run had done 21 useful steps. A way to deny that one command and let the model try another route would suit unattended runs better. (Yogesh)
- Four sessions in one working copy interfered: the completion check `npm run lint` saw the other sessions' half-written files, and one session ran `git stash -u` then `git stash pop`, which briefly removed everyone else's untracked files. (Yogesh)
- With the `claude_code` provider, a shell command that read `.env.example` was treated as a sensitive path and run as a background job. The next model request then failed with `provider stream failed: Claude Code stopped before it answered` after 5 reconnect attempts. Reproduced twice. Telling Tirion not to open that file avoided it. (Aditya)
- After a provider stream error in the middle of a file write, the headless run printed `Waiting for the memory pass to end` and did not exit for 20 minutes, although the session itself had failed after 97 seconds. `--no-memory-auto-save` and our own watchdog avoided it. (Aditya)

### What is missing

- `tirion config schema` does not list `service` or `base_url` for a custom provider profile, so we wrote them from the docs and relied on `config validate`. (Yogesh)
- `tirion sessions export --html` also writes an `.atif` folder next to the file, with no flag to skip it. It is easy to commit by accident. (Aditya)

## Omega

### What worked

- Kill and resume on the published packages, first try: SIGKILL mid-step, `runner.resume(workflow, input, { checkpoint })` in a new process, finished steps not repeated. (Yogesh, 22 Dec)
- `onCheckpoint` with `durability: "sync"` makes write-through checkpoints a one-liner. (Yogesh)
- A tool that throws gives a run with `status: "failed"` and the error on the step, without rejecting `run()`. Easy to turn into "undo this item and carry on". (Yogesh)
- `runAgent` with `anthropic:<model>` worked against an Anthropic-compatible gateway through `ANTHROPIC_BASE_URL`, tool call included, about 2 seconds. (Yogesh)
- A tool step that runs for 5.5 minutes is not cut off, so a full test run of the target fits inside one step. (Aditya, 22 Dec)
- Kill and resume with real side effects: the process was killed with SIGKILL while a step waited for SonarQube's verdict. After the restart the workflow resumed at that step, our code found the pull request it had already opened, and the item merged. No earlier step ran again. (Aditya)

### What broke

- Docs and cookbook import from `@omega/core`, but the README says never to install `@omega/*`. The published name is `@future-agi/omega-core`; nothing in the docs maps one to the other. (Yogesh)
- Cookbook recipes import `../_shared/fixtures.mjs` and spawn the CLI by repo path, so none of them runs when copied into a project. (Yogesh)

### What is missing

- Omega does not save checkpoints itself, and `omega workflow run` saves only when the run returns, so surviving a kill needs your own saver. A built-in file checkpoint saver would remove the most error-prone part. (Yogesh)
- `@future-agi/omega-core` has over 6,700 named exports in one entry point. Finding the dozen needed for a durable workflow meant grepping the type files. (Yogesh)

## SonarQube Cloud

### What worked

- Automatic analysis picked up a pull request inside a fork with no setup. The verdict arrives about 90 seconds after the pull request opens, as a GitHub check run tied to the exact commit and through the API. That is what lets code enforce "nothing merges until SonarQube passes it". (Aditya, 22 Dec)
- The gate caught three real problems in our own code before they reached `main`: a `sort()` without a compare function (S2871), a path from the command line reaching a process call (S8707), and a backtracking regular expression (S8786). Rule S8707 pointed at exactly the place where an agent-supplied path met `execFile`. (Aditya)
- CI analysis with an lcov report from `node --test` worked on the first run. (Aditya)

### What broke

- Nothing broke. One limit to know: on mealie the issue list held no commented-out or unused-code findings for Python (271 open issues, 27 of them in Python), so it could not feed the dead-code chores. ruff and vulture find that work, and SonarQube judges it. (Aditya)
- A pull request that only deletes lines is judged on four conditions. Coverage and duplication are skipped under 20 new lines, so the gate says less about a pure deletion than about new code. (Aditya)

### What is missing

- Scoped tokens on the free plan. The only token is a personal one that acts as the whole account, and four people and a CI job share it. (Aditya)
- Automatic analysis and CI analysis cannot both be on for one project, and the switch is only in the web page. An error in the CI log that names the setting would save a search. (Aditya)
