# Engine task 05: the live view page and its server

A web page that shows, live, what the night crew is doing. It only reads. Watching it must
never be able to change the run.

Read `AGENTS.md` (hard rules, "What SonarQube rejects"), `src/watch/state.ts`,
`src/engine/night.ts` (for how a command file is laid out) and `src/engine/crew.ts`.
Do not read `node_modules`.

Write `src/watch/page.ts`, `src/watch/server.ts` and `test/watch/server.test.ts`, and add one
script to `package.json`: `"watch": "node src/watch/server.ts"`. Change no other file.
No new dependencies: `node:http` only.

## `src/watch/server.ts`

- `parseWatchArgs(argv)`: `--state-dir <path>` (default `state`) and `--port <n>` (default 4173,
  0 to 65535). Unknown flags and bad numbers throw a usage error.
- `createWatchServer({ stateDir }): http.Server`. Resolve `stateDir` once with `realpathSync`
  when it exists; never build a file path from anything in a request.
  - `GET /` returns the page, `content-type: text/html; charset=utf-8`.
  - `GET /api/state` returns `buildWatchState(stateDir)` as JSON, `cache-control: no-store`.
    If building the state throws, answer 500 with `{ "error": "<message>" }`; never crash.
  - Any other path is 404. Any method other than GET is 405.
  - Every response carries `x-content-type-options: nosniff` and a `content-security-policy`
    that allows only this page's own inline style and script and `connect-src 'self'`.
- Run as a command it listens on `127.0.0.1` only, prints `watching <stateDir> at
  http://127.0.0.1:<port>`, and exits 2 with the usage on bad arguments. Only run `main()` when
  the file is the entry point, the way `src/engine/night.ts` does.

## `src/watch/page.ts`

Exports `PAGE: string`, one complete HTML document with its CSS and JavaScript inline. No
external fonts, scripts, images or requests other than `fetch("/api/state")` every 2 seconds.

Safety: every value from the state is put on the page with `textContent`, never `innerHTML`.
Reasons and file names come from model output and from the target repository.

Make it striking; this page is in our demo video. A night theme, one screen, readable from
across a room:

- **Top bar**: "Night Janitor", the run id, time running, and a heartbeat dot that pulses green
  while `status` is `running`, turns amber when the last event is over 90 seconds old, red when
  `stalled`, and steady blue when `finished`. Next to it: "last event Ns ago".
- **Counters**, large: merged, saved by the Skeptic, skipped, undone, queued, reported. A thin
  progress bar of the whole board under them.
- **The pipeline**, the centre of the page: the eight steps as connected nodes in a row, labelled
  Found, Allowed, Doubted (Skeptic), Remove (Tirion), In bounds, Proven (tests), Judged
  (SonarQube), Merge. Done steps are filled, the running step glows and animates, a failed step
  is red, waiting steps are dim. Above it the current item: chore, file and lines, symbol,
  attempt. Under a node, the check's detail when there is one. With no current item, show what
  the crew is doing instead: "Planner is choosing", "finished", or "waiting for a run".
- **Planner**: decisions, fallbacks, and its last reason in its own words.
- **Survived**: process starts, resumes, longest gap in the log. A gap over 150 seconds is shown
  as a warning.
- **Recent items**: status chip, file, and the reason, newest first.
- **Event ticker**: the recent events, newest first, with the time of each.
- Items per hour and the estimated time left.

Respect `prefers-reduced-motion`. Keep it usable at 1280 by 720. If a fetch fails, show
"connection lost" and keep trying; never leave stale numbers looking live.

## Tests

Start the server on port 0 for each test and close it afterwards. Cover: `/` returns the page
with the HTML content type and the security headers; the page contains no `http://` or
`https://` reference and no `innerHTML`; `/api/state` returns valid JSON with `status`
`waiting` for an empty state folder, and the counts of a finished stub night
(`runNight` with `createStubCrew`); another path is 404; a POST is 405; `parseWatchArgs`
defaults, values, an unknown flag and a bad port.

## Done when

`node --test test/watch/server.test.ts`, `npm test` and `npm run typecheck` pass, and
`npm run watch -- --state-dir <a folder with a finished stub night> --port 4173` serves a page
that shows that run.
