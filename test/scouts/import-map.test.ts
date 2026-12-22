import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { importMap } from "../../src/scouts/index.ts";
import { buildImportMap } from "../../src/scouts/import-map.ts";

/** The importers of target when file holds source. */
const importersOf = (target: string, file: string, source: string) =>
  buildImportMap({ [target]: "", [file]: source })[target];

test("an absolute from import, at any indentation", () => {
  assert.deepEqual(importersOf("a/b.py", "main.py", "def f():\n    from a.b import x, y as z\n"), ["main.py"]);
});

test("plain imports, with an alias and a comma list", () => {
  assert.deepEqual(importersOf("a/b/c.py", "main.py", "import a.b.c\n"), ["main.py"]);
  assert.deepEqual(importersOf("a/b.py", "main.py", "import a.b as x\n"), ["main.py"]);
  assert.deepEqual(importersOf("b/c.py", "main.py", "import a, b.c  # why\n"), ["main.py"]);
});

test("from a package, a submodule wins over the package", () => {
  const map = buildImportMap({
    "pkg/__init__.py": "",
    "pkg/mod.py": "",
    "pkg/sub/__init__.py": "",
    "main.py": "from pkg import mod, sub\n"
  });

  assert.deepEqual(map["pkg/mod.py"], ["main.py"]);
  assert.deepEqual(map["pkg/sub/__init__.py"], ["main.py"]);
  assert.deepEqual(map["pkg/__init__.py"], []);
});

test("a name from a package points at its __init__.py", () => {
  assert.deepEqual(importersOf("pkg/__init__.py", "main.py", "from pkg import Thing\n"), ["main.py"]);
});

test("one-dot and two-dot relative imports", () => {
  assert.deepEqual(importersOf("p/q/a.py", "p/q/m.py", "from . import a\n"), ["p/q/m.py"]);
  assert.deepEqual(importersOf("p/q/a.py", "p/q/m.py", "from .a import x\n"), ["p/q/m.py"]);
  assert.deepEqual(importersOf("p/a/b.py", "p/q/m.py", "from ..a.b import x\n"), ["p/q/m.py"]);
  assert.deepEqual(importersOf("__init__.py", "m.py", "from . import x\n"), ["m.py"]);
  assert.deepEqual(importersOf("a.py", "m.py", "from .. import a\n"), []);
});

test("parenthesised and backslash-continued imports", () => {
  const map = buildImportMap({
    "a/x.py": "",
    "a/y.py": "",
    "main.py": "from a import (\n    x,  # noqa (kept)\n    y as z,\n)\n",
    "other.py": "from a import \\\n    y\n"
  });

  assert.deepEqual(map["a/x.py"], ["main.py"]);
  assert.deepEqual(map["a/y.py"], ["main.py", "other.py"]);
});

test("third-party, commented and self imports are skipped; unimported files map to []", () => {
  const map = buildImportMap({
    "lonely.py": "import os\nfrom fastapi import APIRouter\nimport lonely\n# import other\n",
    "other.py": ""
  });

  assert.deepEqual(map, { "lonely.py": [], "other.py": [] });
});

test("a long line of dots with no import does not backtrack", () => {
  const started = performance.now();

  assert.deepEqual(importersOf("a.py", "main.py", `from ${".".repeat(20_000)}\n`), []);
  assert.ok(performance.now() - started < 1000);
});

test("importMap reads only the tracked Python files of a repository", async (t) => {
  const repo = mkdtempSync(join(tmpdir(), "import-map-"));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q"], { cwd: repo });
  mkdirSync(join(repo, "pkg"));
  writeFileSync(join(repo, "pkg", "mod.py"), "");
  writeFileSync(join(repo, "main.py"), "from pkg import mod\n");
  writeFileSync(join(repo, "notes.txt"), "import main\n");
  execFileSync("git", ["add", "."], { cwd: repo });
  writeFileSync(join(repo, "untracked.py"), "import main\n");

  assert.deepEqual(await importMap(repo), { "main.py": [], "pkg/mod.py": ["main.py"] });
});
