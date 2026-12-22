// Tests for check 3, "doubted": the order of rules, search and model, and that it never throws.
// All model calls use a scripted model: no key, no network.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { scriptedModel } from "@future-agi/omega-core/testing";
import type { ChoreId, LogEvent, RunContext } from "../../src/contracts.ts";
import { stubItem } from "../../src/engine/stubs.ts";
import { createSkepticCheck } from "../../src/skeptic/check.ts";
import type { TextHit } from "../../src/skeptic/rules.ts";

const FILE = "routes.py";
const source = [
  "from fastapi import APIRouter",
  "",
  "router = APIRouter()",
  "",
  "",
  '@router.get("/health")',
  "def health():",
  '    return {"ok": True}',
  "",
  "",
  "def unused_helper():",
  "    return 1",
  ""
].join("\n");

const root = mkdtempSync(join(tmpdir(), "skeptic-check-"));
writeFileSync(join(root, FILE), source, "utf8");
after(() => rmSync(root, { recursive: true, force: true }));

const context = (): RunContext & { events: LogEvent[] } => {
  const events: LogEvent[] = [];
  return { targetRoot: root, stateDir: join(root, "state"), log: (event) => events.push(event), events };
};

const helperItem = () =>
  stubItem(1, { chore: "unused-code", file: FILE, symbol: "unused_helper", startLine: 11, endLine: 12 });
const routeItem = () =>
  stubItem(2, { chore: "unused-code", file: FILE, symbol: "health", startLine: 7, endLine: 8 });

/** A fake name search that records its calls. */
const fakeSearch = (hits: TextHit[] | Error) => {
  const calls: string[] = [];
  const searchName = async (name: string): Promise<TextHit[]> => {
    calls.push(name);
    if (hits instanceof Error) throw hits;
    return hits;
  };
  return { calls, searchName };
};

/** A model that gives one verdict and counts how often it was asked. */
const countingModel = (verdict: "safe" | "unsafe" | Error) => {
  const counter = { calls: 0 };
  const model = scriptedModel({
    id: "scripted-skeptic",
    turns: [
      () => {
        counter.calls++;
        if (verdict instanceof Error) throw verdict;
        return {
          content: "",
          toolCalls: [{ id: "c1", name: "verdict", arguments: { verdict, reason: `model says ${verdict}` } }]
        };
      },
      () => ({ content: "done" })
    ]
  });
  return { counter, model };
};

const build = (search: ReturnType<typeof fakeSearch>, model: ReturnType<typeof countingModel>["model"]) =>
  createSkepticCheck({ model: model.id, providers: [model], searchName: search.searchName });

test("the check is named doubted", () => {
  const { model } = countingModel("safe");
  assert.equal(build(fakeSearch([]), model).name, "doubted");
});

const UNJUDGED: ChoreId[] = [
  "commented-code",
  "sonar-finding",
  "typecheck",
  "failing-test",
  "skipped-test",
  "flaky-test",
  "todo-note",
  "complex-function",
  "duplicate-code",
  "outdated-package"
];

for (const chore of UNJUDGED) {
  test(`a ${chore} item blocks as not judged with no search and no model call`, async () => {
    const search = fakeSearch([]);
    const { counter, model } = countingModel("safe");
    const result = await build(search, model).run(stubItem(3, { chore }), context());
    assert.equal(result.check, "doubted");
    assert.equal(result.pass, false);
    assert.equal(result.detail, `not judged: the Skeptic has no rule for ${chore} yet`);
    assert.ok(!Number.isNaN(Date.parse(result.at)));
    assert.equal(search.calls.length, 0);
    assert.equal(counter.calls, 0);
  });
}

const lintItem = (rule: string, tool = "ruff") =>
  stubItem(5, { chore: "lint", source: { tool, rule } });

test("a lint item with a safe-list rule passes with no search and no model call", async () => {
  const search = fakeSearch([]);
  const { counter, model } = countingModel("unsafe");
  const result = await build(search, model).run(lintItem("RET505"), context());
  assert.deepEqual({ pass: result.pass, detail: result.detail }, {
    pass: true,
    detail: "rule lint: RET505 is on the safe list; the proof is its own re-check, the tests and SonarQube"
  });
  assert.equal(search.calls.length, 0);
  assert.equal(counter.calls, 0);
});

test("a lint item with a rule off the safe list blocks", async () => {
  const search = fakeSearch([]);
  const { counter, model } = countingModel("safe");
  const result = await build(search, model).run(lintItem("E501"), context());
  assert.deepEqual({ pass: result.pass, detail: result.detail }, {
    pass: false,
    detail: "not judged: lint rule E501 is not on the safe list"
  });
  assert.equal(search.calls.length, 0);
  assert.equal(counter.calls, 0);
});

test("a lint item from another tool blocks", async () => {
  const { counter, model } = countingModel("safe");
  const result = await build(fakeSearch([]), model).run(lintItem("RET505", "other"), context());
  assert.equal(result.pass, false);
  assert.equal(counter.calls, 0);
});

test("a lint item with no rule blocks as unknown", async () => {
  const { model } = countingModel("safe");
  const result = await build(fakeSearch([]), model).run(stubItem(6, { chore: "lint" }), context());
  assert.equal(result.pass, false);
  assert.match(result.detail, /^not judged: lint rule \w+ is not on the safe list$/);
});

test("a missing file blocks with missing evidence", async () => {
  const search = fakeSearch([]);
  const { counter, model } = countingModel("safe");
  const item = stubItem(4, { chore: "unused-code", file: "nope.py", symbol: "gone", startLine: 1, endLine: 2 });
  const result = await build(search, model).run(item, context());
  assert.deepEqual({ pass: result.pass, detail: result.detail }, {
    pass: false,
    detail: "missing evidence: cannot read nope.py"
  });
  assert.equal(search.calls.length, 0);
  assert.equal(counter.calls, 0);
});

test("a throwing name search blocks with error", async () => {
  const search = fakeSearch(new Error("ripgrep missing"));
  const { counter, model } = countingModel("safe");
  const result = await build(search, model).run(helperItem(), context());
  assert.equal(result.pass, false);
  assert.equal(result.detail, "error: name search failed: ripgrep missing");
  assert.deepEqual(search.calls, ["unused_helper"]);
  assert.equal(counter.calls, 0);
});

test("a decorated route handler blocks by rule with no model call", async () => {
  const search = fakeSearch([{ file: FILE, line: 7, text: "def health():" }]);
  const { counter, model } = countingModel("safe");
  const result = await build(search, model).run(routeItem(), context());
  assert.equal(result.pass, false);
  assert.equal(result.detail, 'rule decorator: health is registered by @router.get("/health")');
  assert.deepEqual(search.calls, ["health"]);
  assert.equal(counter.calls, 0);
});

test("a plain unused helper reaches the model and passes when it says safe", async () => {
  const search = fakeSearch([{ file: FILE, line: 11, text: "def unused_helper():" }]);
  const { counter, model } = countingModel("safe");
  const result = await build(search, model).run(helperItem(), context());
  assert.deepEqual({ pass: result.pass, detail: result.detail }, { pass: true, detail: "safe: model says safe" });
  assert.equal(counter.calls, 1);
});

test("a plain unused helper blocks when the model says unsafe", async () => {
  const search = fakeSearch([{ file: FILE, line: 11, text: "def unused_helper():" }]);
  const { counter, model } = countingModel("unsafe");
  const result = await build(search, model).run(helperItem(), context());
  assert.deepEqual({ pass: result.pass, detail: result.detail }, { pass: false, detail: "unsafe: model says unsafe" });
  assert.equal(counter.calls, 1);
});

test("a report-mode item is judged the same way", async () => {
  const search = fakeSearch([{ file: FILE, line: 11, text: "def unused_helper():" }]);
  const { counter, model } = countingModel("safe");
  const result = await build(search, model).run({ ...helperItem(), mode: "report" }, context());
  assert.equal(result.pass, true);
  assert.equal(counter.calls, 1);
});

test("a throwing model blocks and the check does not throw", async () => {
  const search = fakeSearch([{ file: FILE, line: 11, text: "def unused_helper():" }]);
  const { counter, model } = countingModel(new Error("model down"));
  const check = build(search, model);
  const result = await check.run(helperItem(), context());
  assert.equal(result.check, "doubted");
  assert.equal(result.pass, false);
  assert.match(result.detail, /^error: .*model down/);
  assert.equal(counter.calls, 1);
});

test("an unexpected error inside the check becomes a block, not a throw", async () => {
  const search = fakeSearch([]);
  const { model } = countingModel("safe");
  const result = await build(search, model).run(null as unknown as ReturnType<typeof helperItem>, context());
  assert.equal(result.pass, false);
  assert.match(result.detail, /^error: /);
});

test("details are at most 300 characters", async () => {
  const search = fakeSearch(new Error("x".repeat(500)));
  const { model } = countingModel("safe");
  const result = await build(search, model).run(helperItem(), context());
  assert.equal(result.detail.length, 300);
});
