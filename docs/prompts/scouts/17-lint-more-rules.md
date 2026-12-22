# Scouts 17: a wider safe list for the lint chore

Change only `src/scouts/config.ts`, and `test/scouts/lint.test.ts` if a test pins the list.
Do not read `node_modules`. Do not open `.env` or `.env.example`.

Measured on the fork at `5b12557`: the current list gives 132 findings in `mealie/`. These rules
are also behaviour-preserving rewrites and add 56 more, for 188:

`RSE102`, `PLR0402`, `PERF401`, `PERF102`, `PERF402`, `SIM105`, `SIM110`, `SIM114`, `SIM117`,
`SIM118`, `SIM201`, `PLR5501`, `PLR1711`, `PLR1714`, `PLR1730`, `RET503`, `FLY002`.

Add them to `config.lint.rules`, keeping the list grouped by prefix and keeping the comment about
RUF100. Change nothing else.

## Done when

`node --test test/scouts/lint.test.ts`, `npm test` and `npm run typecheck` pass, and
`config.lint.rules` holds 33 rules with no duplicate.
