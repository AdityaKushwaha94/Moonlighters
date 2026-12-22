# Building with Tirion

Hackathon rule: Tirion is the main tool we build with, and the video must show it building.
This page is how to run it so it actually finishes. Everything here was learned on 22 Dec; the
evidence is in `docs/tirion-sessions/` and `docs/feedback-notes.md`.

## One-time setup

1. Node 22: `nvm install 22.22.2` then `nvm use` in the repo, then `npm install`.
2. Install Tirion (command line only):
   `curl -fsSL https://raw.githubusercontent.com/tirioncode/tirion/main/install.sh | sh -s -- --no-app`
3. Give it a model: `~/.local/bin/tirion auth login --setup`, then check with `~/.local/bin/tirion doctor`.
4. Using an Anthropic-compatible gateway instead? Add this to `~/.tirion/config/user-settings.toml`
   and keep the key in an environment variable, never in a file in the repo:

   ```toml
   [provider_profiles.gateway]
   service = "anthropic"
   base_url = "https://<your-gateway>/v1"        # WITH /v1
   authentication = { primary = { source = "environment", name = "ANTHROPIC_AUTH_TOKEN" } }

   [model_profiles.janitor]
   provider_profile = "gateway"
   base_model = "<model name as the gateway spells it>"

   [roles]
   build = "janitor"
   ```

## Start a session

Paste this once per terminal. It loads the keys from `.env` and removes the one variable that
breaks Tirion (see "Traps").

```sh
cd <repo> && nvm use
set -a; source .env; set +a
unset ANTHROPIC_BASE_URL
export PATH="$HOME/.local/bin:$PATH"
```

Then give Tirion one task. Start your screen recording first.

- With the terminal UI (best for the video):
  `tirion "Do the task in docs/prompts/engine/01-planner.md"`
- Without the UI, printing each step:
  `tirion --prompt @docs/prompts/engine/01-planner.md`

## After each task

```sh
npm test && npm run typecheck          # must both pass
git status                             # only the files the task named should have changed
git checkout -b <your-area>/<task>     # never commit on main
git add -A && git commit -m "<what this adds>"
git push -u origin HEAD && gh pr create --fill
```

Save the proof: `tirion sessions list`, then
`tirion sessions export <session id> --html --output docs/tirion-sessions/<task>.html`.
Open the file, check it shows no key, and commit it with the task.

## What makes it work

1. **One small task per session: one source file and its test.** A task that size took 16 seconds.
   One prompt asking for nine files produced nothing in three runs, because the model spent one to
   two minutes thinking before every step.
2. **Name the files to read and the one command that proves the task.** For example
   `node --test test/scouts/commented.test.ts`.
3. **Say "Do not read node_modules".** Put the facts it needs in the prompt. `AGENTS.md` already
   holds the verified Omega calls.
4. **One session per working copy.** Sessions running side by side trip over each other's
   half-written files, and one of ours ran `git stash` on everybody's work.
5. **Read the diff before you commit.** Tirion's "incomplete" is sometimes wrong and its
   "completed" is sometimes wrong. `npm test` and `npm run typecheck` decide.

## Traps

- `ANTHROPIC_BASE_URL` in your shell silently overrides the provider profile's `base_url`, and the
  request fails with a bare `404 Not Found`. Unset it before starting Tirion. Omega needs that
  variable at night (without `/v1`), which is why it lives in `.env` and is unset only for Tirion.
- `--prompt-permission-mode fail-on-ask` ends the whole run at the first command that would ask.
  Leave the default while building. At night the Remover uses it on purpose.
- If a session has made no step for three minutes, it is thinking, not dead. If the task was small
  and it still stalls, stop it (Ctrl-C), make the task smaller, and start a new session.

## Engine tasks, in order

| Task file | Builds | Needs |
|---|---|---|
| `docs/prompts/engine/01-planner.md` | the Planner agent and its test | PR #3 merged |
| `docs/prompts/engine/02-planner-flag.md` | `--planner agent` on `npm run night` | task 01 |
| `docs/prompts/engine/03-save-run.md` | copying the run log into `runs/<runId>/` | PR #3 merged |

Wiring the real crew (`--crew real`) comes when the scouts, the fix steps and the Skeptic exist:
ask Tirion to write `src/engine/crew-real.ts`, which builds a `Crew` (see `src/engine/crew.ts`) from
those modules, and to make `crewFor` in `src/engine/night.ts` return it for `--crew real`.
