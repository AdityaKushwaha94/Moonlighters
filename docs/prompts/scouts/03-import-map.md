# Scouts 03: the import map

Read AGENTS.md. Do not read node_modules. Create `src/scouts/import-map.ts` and
`test/scouts/import-map.test.ts`. In `src/scouts/index.ts` add one export line for `importMap`. In
`src/scouts/run.ts` fill `board.importMap` from it. Change nothing else.

The engine uses `board.importMap[file].length` to order items: files that nothing imports go first.
The map is `Record<string, string[]>`: a target file, and the sorted list of files that import it.
Paths are relative to the target root.

1. Export a pure `buildImportMap(sources: Record<string, string>): Record<string, string[]>`. The
   keys are Python file paths and the values are their source text. For every file, find its
   import statements with regular expressions, at any indentation:
   - `import a.b.c`, `import a.b as x`, `import a, b.c`
   - `from a.b import x, y as z`, also with the names in parentheses over several lines
   - relative forms: `from . import x`, `from .a import x`, `from ..a.b import x`. One dot is the
     importing file's own folder; each further dot goes one folder up.
2. Resolve a module `a.b.c` to `a/b/c.py`, or to `a/b/c/__init__.py`, whichever is a key of
   `sources`. For `from a.b import x`, first try `x` as a submodule (`a/b/x.py` or
   `a/b/x/__init__.py`); if neither is a key, the import points at module `a.b` itself.
3. Record the importing file under the file it imports. Skip imports that resolve to no key (the
   standard library, third-party packages) and a file that imports itself. Every key of `sources`
   appears in the result, with `[]` when nothing imports it.
4. Export `importMap(targetRoot: string): Promise<Record<string, string[]>>`. It lists the tracked
   Python files with `exec(["git", "ls-files", "-z", "--", "*.py"], targetRoot)` from
   `src/scouts/exec.ts`, reads them, and calls `buildImportMap`.

Add this comment above `buildImportMap`:
`// ponytail: regex, not a Python parser. It misses dynamic imports and star re-exports. Use the ast module through uv if ordering ever needs to be exact.`

Tests, in `test/scouts/import-map.test.ts`, on small in-memory sources: an absolute `from` import, a
plain `import a.b`, a submodule import (`from pkg import mod`), a name import from a package
`__init__.py`, one-dot and two-dot relative imports, a parenthesised multi-line import, a third-party
import that is skipped, and a file with no importers that maps to `[]`. One test runs `importMap` on
a temporary git repository that the test creates.

Prove it with `node --test test/scouts/import-map.test.ts`, then `npm test` and `npm run typecheck`.
