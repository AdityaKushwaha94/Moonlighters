# Engine task 01: the Planner agent

Read `AGENTS.md` (hard rules), `src/contracts.ts`, `src/engine/order.ts`, `src/engine/board.ts` and
`src/engine/log.ts`. Do not read `node_modules`: what you need about Omega is below and was
verified by running it.

Write `src/engine/planner.ts` and `test/engine/planner.test.ts`. Do not change any other file.
Imports of our files use the `.ts` extension. No enums, no parameter properties.

## Behaviour

`createPlanner(options)` returns `(board: Board) => Promise<Item | undefined>`. The night loop
calls it to pick the next item.

```ts
export interface PlannerOptions {
  model: string;                 // Omega model string, for example "anthropic:<model>"
  logger: Logger;                // from ./log.ts
  providers?: RunAgentOptions["providers"];   // tests pass a scripted model here
  candidates?: number;           // default 5
  timeoutMs?: number;            // default 60_000
}
type RunAgentOptions = NonNullable<Parameters<typeof runAgent>[2]>;
```

On each call:

1. Build the shortlist with an exported pure function `candidatesFor(board, n)`: start from
   `queuedInFixedOrder(board)`; move every item whose file also holds an item with status `undone`
   behind all the others, keeping the order otherwise; take the first `n`.
2. Empty shortlist: return `undefined`. One item: return it without calling the model.
3. Otherwise ask the agent. The user message lists each candidate on one line (id, chore, file,
   lines, number of importers from `board.importMap[file]?.length ?? 0`) and then the last five
   finished fix items (id, status, reason) under "Recent results".
4. The agent answers by calling the `pick_item` tool. Accept the answer only if `itemId` is in the
   shortlist. Log `plan.chosen` with `data: { chosen, reason, candidates: [ids] }` and return that item.
5. In every other case log `plan.fallback` with `data: { why, chosen: <first id> }` and return the
   first item of the shortlist. The cases: no tool call, an id that is not in the shortlist,
   `runAgent` rejects, or no answer within `timeoutMs`. The Planner never throws and never waits
   for a person.

## Omega calls (verified on @future-agi/omega-core 1.9.0)

```ts
import "./env.ts";
import { runAgent, tool } from "@future-agi/omega-core";

let picked: { itemId: string; reason: string } | undefined;
const pickItem = tool({
  name: "pick_item",
  description: "Choose the next item to work on.",
  inputSchema: { itemId: "string", reason: "string" },
  execute: ({ itemId, reason }: { itemId: string; reason: string }) => {
    picked = { itemId, reason };
    return { accepted: true };
  }
});
await runAgent(
  { name: "Planner", instructions: "...", model: options.model, tools: [pickItem], providerDefaults: false },
  userMessage,
  options.providers === undefined ? {} : { providers: options.providers }
);
// picked is set if the model called the tool. runAgent rejects if the model call fails.
```

For the timeout, race the `runAgent` promise against a timer and clear the timer afterwards.

## Tests, with no key and no network

```ts
import { scriptedModel } from "@future-agi/omega-core/testing";

const model = scriptedModel({ id: "scripted-planner", turns: [
  () => ({ content: "", toolCalls: [{ id: "c1", name: "pick_item", arguments: { itemId: "<id>", reason: "fewest importers" } }] }),
  () => ({ content: "done" })
] });
createPlanner({ model: model.id, providers: [model], logger });
// a model that never calls the tool:  turns: [() => ({ content: "I cannot decide." })]
// a model that fails:                  turns: [() => { throw new Error("model down"); }]
```

Build boards with `createBoard` from `./board.ts` and items with `stubItem(n, overrides)` from
`./stubs.ts`. Use a real logger on a `mkdtempSync` directory and read it back with `readLog`.

Cover: the agent's valid choice is returned and `plan.chosen` is logged; an unknown id falls back
to the first candidate and logs `plan.fallback`; no tool call falls back; a failing model falls
back; a model slower than `timeoutMs` falls back (use a scripted turn that awaits a longer timer,
and a small `timeoutMs`); an empty board returns `undefined`; a single candidate is returned
without any model call; `candidatesFor` puts items from a file with an `undone` item last and
respects `n`.

## Done when

`node --test test/engine/planner.test.ts` passes and `npm run typecheck` passes.
