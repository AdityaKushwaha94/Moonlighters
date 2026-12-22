# Scouts 07: the commented-code scout leaves marker comments alone

Read AGENTS.md. Do not read node_modules. Change only `src/scouts/commented-code.ts`,
`src/scouts/config.ts` and `test/scouts/commented-code.test.ts` (new file).

ruff's ERA001 also flags comments that look like code but carry meaning for a tool. In mealie,
`# CODE_GEN_ID: MESSAGE_LOCALES` and `# END: MESSAGE_LOCALES` mark where a code generator writes;
deleting them breaks the generator while every test still passes. `# ruleid: <id>` and `# ok: <id>`
are semgrep test annotations. No test catches these deletions, so the scout must not offer them.

1. In `config.commentedCode` add `markers`: regular expression sources, matched case-sensitively
   against one comment line. Start with: `CODE_GEN_ID`, `^\s*#\s*END:`,
   `^\s*#\s*(ruleid|ok|todoruleid|todook|nosemgrep)\b`, `\bnoqa\b`, `type:\s*ignore`,
   `pragma:`, `fmt:\s*(off|on)`, `pylint:`, `mypy:`.
2. Export a pure `dropMarkers(items: Item[], lineText: (file: string, line: number) => string, markers: string[]): Item[]`.
   It drops an item when any line from `startLine` to `endLine` matches any marker.
3. `commentedCodeScout.find` applies `dropMarkers` to the parsed items. It reads each flagged file
   once from the target root.

Tests in `test/scouts/commented-code.test.ts`: an item on a `# CODE_GEN_ID: X` line is dropped; an
item on `# ruleid: some-rule` is dropped; an item on `# x = compute(y)` is kept; a three-line item
is dropped when only its middle line is a marker; an empty marker list keeps everything.

Existing tests must still pass unchanged. Prove it with
`node --test test/scouts/commented-code.test.ts`, then `npm test` and `npm run typecheck`.
