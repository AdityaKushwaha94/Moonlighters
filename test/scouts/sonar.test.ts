import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import { config } from "../../src/scouts/config.ts";
import { rescan, scouts } from "../../src/scouts/index.ts";
import { parseSonarIssues, sonarScout } from "../../src/scouts/sonar.ts";

const fixture = readFileSync(new URL("../fixtures/sonar-issues.json", import.meta.url), "utf8");

const saved = { ...process.env };
beforeEach(() => {
  process.env.SONAR_TOKEN = "secret-token";
  process.env.SONAR_PROJECT_KEY_TARGET = "org_repo";
});
afterEach(() => {
  process.env = { ...saved };
});

test("every finding is report only while fixRules is empty", () => {
  const items = parseSonarIssues(fixture, []);

  assert.equal(items.length, 8);
  assert.ok(items.every((item) => item.mode === "report"));
});

test("only a rule in fixRules is fixed", () => {
  const fixes = parseSonarIssues(fixture, ["python:S7502"]).filter((item) => item.mode === "fix");

  assert.equal(fixes.length, 1);
});

test("an issue becomes an item with its path and line", () => {
  const item = parseSonarIssues(fixture, []).find((each) => each.source.rule === "python:S7502");

  assert.equal(item?.id, "AaKdMRn0UyEmVBY8X4La");
  assert.equal(item?.file, "mealie/routes/recipe/recipe_crud_routes.py");
  assert.equal(item?.startLine, 353);
  assert.equal(item?.source.message, "MAJOR: Save this task in a variable to prevent premature garbage collection.");
});

test("lines fall back to line, then to 1", () => {
  const issue = { key: "k", rule: "r", severity: "MINOR", component: "p:a.py", message: "m" };
  const page = JSON.stringify({ issues: [{ ...issue, line: 7 }, issue] });

  assert.deepEqual(parseSonarIssues(page, []).map((item) => [item.startLine, item.endLine]), [[7, 7], [1, 1]]);
});

const issues = (JSON.parse(fixture) as { issues: unknown[] }).issues;

test("reads page after page until it holds the total", async () => {
  const urls: string[] = [];
  const fake: typeof fetch = async (url, init) => {
    urls.push(String(url));
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer secret-token");
    const start = (urls.length - 1) * 2;
    return Response.json({ paging: { total: 3 }, issues: issues.slice(start, Math.min(start + 2, 3)) });
  };

  const items = await sonarScout(fake).find("/target");

  assert.equal(items.length, 3);
  assert.equal(urls.length, 2);
  assert.equal(
    urls[1],
    `https://sonarcloud.io/api/issues/search?componentKeys=org_repo&resolved=false&ps=${config.sonar.pageSize}&p=2`
  );
});

test("an empty page before the total is an error", async () => {
  const fake: typeof fetch = async () => Response.json({ paging: { total: 3 }, issues: [] });

  await assert.rejects(sonarScout(fake).find("/target"), /0 of 3/);
});

test("a missing variable is named", async () => {
  for (const name of ["SONAR_TOKEN", "SONAR_PROJECT_KEY_TARGET"]) {
    const value = process.env[name];
    delete process.env[name];
    await assert.rejects(sonarScout(async () => assert.fail("no request")).find("/target"), new RegExp(name));
    process.env[name] = value;
  }
});

test("a failed request reports the status and never the token", async () => {
  const unauthorized: typeof fetch = async () => new Response("", { status: 401 });
  const leaky: typeof fetch = async () => {
    throw new TypeError("invalid header value: Bearer secret-token");
  };

  for (const [fake, expected] of [[unauthorized, /401/], [leaky, /invalid header/]] as const) {
    await assert.rejects(sonarScout(fake).find("/target"), (error: Error) => {
      assert.match(error.message, expected);
      assert.doesNotMatch(error.message, /secret-token/);
      return true;
    });
  }
});

test("rescan does not call the SonarQube scout", async (t) => {
  const sonar = scouts.find((scout) => scout.chore === "sonar-finding");
  assert.ok(sonar);
  const find = t.mock.method(sonar, "find", async () => []);
  const nothing = [process.execPath, "-e", "process.stdout.write('[]')"];
  config.commentedCode.command = nothing;
  config.unusedCode.command = nothing;
  config.lint.command = nothing;

  await rescan("a.py", process.cwd());

  assert.equal(find.mock.callCount(), 0);
});
