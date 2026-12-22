# Scouts 13: unused-code items carry their real line range

Read AGENTS.md. Do not read node_modules. Change only `src/scouts/unused-code.ts`,
`src/scouts/config.ts`, `test/scouts/unused-code.test.ts` (new file) and
`test/scouts/scouts.test.ts`.

The unused-code scout sets `endLine = startLine`. For a decorated function vulture reports the
first decorator line, so the `def` line lies outside `startLine..endLine`. The Skeptic's first rule
needs the definition inside that range, and blocks every decorated item as "missing evidence"
before the model is asked. Each item must carry the real range of its definition.

1. In `config.unusedCode` add `rangesCommand`: `["uv", "run", "python", "-c", <script>]`. The file
   paths are appended to it. The script, for each path in `sys.argv[1:]`, parses the file with
   `ast` and prints one JSON object on stdout:
   `{ "<path>": [{ "name": ..., "first": ..., "def": ..., "end": ... }, ...] }`, one entry per
   `FunctionDef`, `AsyncFunctionDef` and `ClassDef` from `ast.walk`. `def` is `lineno`, `first` is
   the smallest of `lineno` and the decorators' `lineno`, `end` is `end_lineno`. A file that cannot
   be read or parsed is left out.
2. Export a pure
   `withRanges(items: Item[], ranges: Record<string, { name: string; first: number; def: number; end: number }[]>): Item[]`.
   An item matches a range of its file when the name equals `item.symbol` and `item.startLine`
   equals `first` or `def`. A matched item keeps its id and gets `startLine = first` and
   `endLine = end`. An item with no match is dropped: never guess a range.
3. `unusedCodeScout.find` parses the vulture output as before, runs `rangesCommand` once in the
   target root for the distinct files of the items (through `exec`, exit code 0 only), and returns
   `withRanges(...)`. With no items it does not run the command.
4. `parseVulture` does not change.

Tests in `test/scouts/unused-code.test.ts`: a decorated function reported at its first decorator
line gets `endLine` at the end of the function; an undecorated function reported at its `def` line;
a method inside a class; two functions with the same name in one file, matched by line; an item
with no matching range is dropped; an item whose file is missing from `ranges` is dropped.

In `test/scouts/scouts.test.ts` the unused-code scout runs against fake commands. Give it a fake
`rangesCommand` that prints the ranges for its fake item, and update the expectations that depend
on the new line range. These edits are approved by the owner of the scouts: the requirement
changed, and the new assertions state the real range.

Prove it with `node --test test/scouts/unused-code.test.ts`, then `npm test` and
`npm run typecheck`.
