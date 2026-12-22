# Engine task 07: make the live view worth watching

The page works but is plain: counters, eight circles, three lists. This task turns it into the
screen we put in the demo video. It must stay read-only and self-contained.

Read `AGENTS.md` ("Log events", "What SonarQube rejects"), `src/watch/state.ts`,
`src/watch/page.ts`, `src/watch/server.ts` and both test files in `test/watch/`.
Do not read `node_modules`.

Change only `src/watch/state.ts`, `src/watch/page.ts`, `test/watch/state.test.ts` and
`test/watch/server.test.ts`. No new dependencies, no external fonts, scripts or images.
Every value from the state still reaches the page through `textContent` (or an attribute set
with `setAttribute`), never as HTML.

## New data in `buildWatchState`

Add these fields, each computed from the board and the log in the same single pass:

- `streak`: `{ currentSeconds, bestSeconds, goalSeconds: 21600 }`. A streak is a stretch of the
  log with no gap over 150 seconds between two events. `currentSeconds` is the stretch that ends
  at the last event; `bestSeconds` is the longest one. Six hours in a row is the hackathon rule.
- `map`: one entry per item on the board, in board order:
  `{ id, file, chore, state }` where `state` is one of `queued`, `running`, `merged`, `saved`
  (skipped at `doubted`), `skipped`, `undone`, `reported`. Cut `file` to 120 characters.
- `crew`: the seven workers in order, each `{ name, role, state, line }`:
  Scout (finds work), Planner (chooses), Skeptic (check `doubted`), Tirion (step `remove`),
  Checker (checks `found`, `allowed`, `in-bounds`, `proven`), SonarQube (check `judged`),
  Merger (step `merge`). `state` is `active` for the worker whose step is running now,
  `idle` otherwise; Planner is `active` between a terminal event and the next `item.started`
  while items are queued. `line` is that worker's most recent result in plain words, cut to 160
  characters, or `null`: for example the Skeptic's last verdict, Tirion's last outcome and
  seconds from `tirion.finished`, SonarQube's last `judged` detail, the Planner's last reason.
- `current.stepSeconds`: seconds since the running step started, from `generatedAt`.

## The page

Keep the night theme and the security rules. Rebuild the layout around three ideas.

1. **The six-hour ring**, top right, large: a circular progress ring of `streak.currentSeconds`
   against six hours, with the time in the middle ("2h 14m") and "of 6h unbroken" under it.
   It turns green when the goal is reached. Under it, small: best streak, and the heartbeat dot
   with "last event Ns ago". If the last gap broke a streak, say "streak restarted at HH:MM".

2. **The crew**, the centre: seven cards in a row, one per worker, with a simple inline SVG
   icon each. The active worker's card is lit, raised and animated, and shows what it is doing
   to which file ("deleting lines 190 to 192 of cleaner.py", "running the tests, 41 s",
   "waiting for SonarQube"). Idle cards show their last result in small type. A thin animated
   line joins the cards and carries a moving dot from the previous worker to the active one.
   Under the row, the eight steps of the current item as compact chips: done with a check mark,
   running with a spinner and its seconds, failed in red with the reason, waiting dim.

3. **The night map**, full width: one small square per item, in board order, coloured by state
   (queued dim, running pulsing white, merged green, saved violet, skipped amber, undone red,
   reported blue), with a legend that carries the counts. The `title` of a square is its file.
   This replaces the row of big counters and the progress bar: the map is the progress.

Keep, smaller, in a bottom row: recent items with their reasons, and the event ticker.
Show "warming up" instead of a dash while items per hour is not known yet.

A kill that was survived (a `process started (resumed)` event) flashes a banner for ten seconds:
"Process restarted. Resumed where it stopped."

Still required: usable at 1280 by 720 with up to 500 squares on the map, `prefers-reduced-motion`
respected, "connection lost" greys the page and keeps the time of the last good data.

## Tests

- `state.test.ts`: streaks for a log with no gap, with one gap over 150 seconds, and for an empty
  log; the map has one entry per item with the right state, including `saved` and `running`;
  the active crew member for a running `remove` step is Tirion, for a running `proven` step the
  Checker, and the Planner between two items; `line` holds the last verdict and is cut to 160
  characters; `current.stepSeconds`.
- `server.test.ts`: the page still has no `http://` or `https://` reference and no `innerHTML`;
  `/api/state` carries `streak`, `map` and `crew`.

## Done when

`npm test` and `npm run typecheck` pass. Then start `npm run watch` against a stub night, look
at the page at 1280 by 720, and fix what looks wrong before you finish.
