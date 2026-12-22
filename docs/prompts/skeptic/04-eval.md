# Skeptic task 04: measure it on labelled examples

Needs Soumyadeep's 20 labelled examples in `test/fixtures/skeptic/examples.json` and a mealie
working copy at `JANITOR_TARGET_PATH`. Read `AGENTS.md`, `src/contracts.ts` and
`src/skeptic/check.ts`. Do not read `node_modules`.

Write `src/skeptic/eval.ts` and `test/skeptic/eval.test.ts`. Do not change any other file.
Imports of our files use the `.ts` extension. No enums, no parameter properties.

## The examples file

```json
[
  {
    "id": "ex-01",
    "label": "alive",
    "why": "FastAPI route handler registered by decorator",
    "item": { "file": "mealie/routes/x.py", "startLine": 40, "endLine": 52, "symbol": "get_all" },
    "hits": [{ "file": "mealie/routes/x.py", "line": 40, "text": "def get_all(...):" }]
  }
]
```

`label` is `"alive"` or `"unused"`. The first 14 entries are the tuning split, the last 6 the
holdout split.

## Behaviour

`node --env-file-if-exists=.env src/skeptic/eval.ts <examples.json> --split tune|holdout`

1. Read the examples, pick the split, and build an `Item` for each with `chore: "unused-code"`,
   `mode: "report"`, `id: "eval:" + example.id`, `source: { tool: "eval" }`.
2. Run `createSkepticCheck` with `model: process.env.OMEGA_MODEL`, and a `searchName` that returns
   the example's own `hits`, against `targetRoot: process.env.JANITOR_TARGET_PATH`.
3. Print one line per example: `id | label | pass or block | detail`. Then
   `alive let through: N` and `unused blocked: M`.
4. Exit code 1 if `N > 0`. Missing `OMEGA_MODEL` or `JANITOR_TARGET_PATH`: print what is missing
   and exit 2.

Export the pure parts (`loadExamples(path, split)` and `summarise(results)`) and test only those,
with a fixture file in a `mkdtempSync` directory. The script itself is run by hand; tests never
call a model.

## Done when

`node --test test/skeptic/eval.test.ts` passes and `npm run typecheck` passes.

## How Sahil uses it

Tune on `--split tune` only, by changing the rules in `rules.ts` or the instructions in `agent.ts`,
never the examples. Run `--split holdout` once at the end and write the honest result in the
README, even if it is not perfect.
