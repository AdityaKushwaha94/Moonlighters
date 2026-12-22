// Tests for the live view's server and page. Every server listens on a free port of its own.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, symlinkSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type TestContext, test } from "node:test";
import { Script } from "node:vm";
import { logPath } from "../../src/engine/log.ts";
import { runNight } from "../../src/engine/loop.ts";
import { createStubCrew, stubItemId } from "../../src/engine/stubs.ts";
import { SCRIPT } from "../../src/watch/page.ts";
import { createWatchServer, parseWatchArgs, safeStateDir } from "../../src/watch/server.ts";
import type { WatchState } from "../../src/watch/state.ts";

const SERVER = resolve("src/watch/server.ts");
const freshDir = (): string => realpathSync(mkdtempSync(join(tmpdir(), "nj-watch-")));

/** Starts a server for one test, and returns its address. */
async function serve(t: TestContext, stateDir: string): Promise<string> {
  const server = createWatchServer({ stateDir });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function assertSecurityHeaders(response: Response): void {
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  const policy = response.headers.get("content-security-policy") ?? "";
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /connect-src 'self'/);
  assert.doesNotMatch(policy, /unsafe/);
}

const stubNight = (stateDir: string) =>
  runNight({
    stateDir,
    targetRoot: stateDir,
    crew: createStubCrew({ items: 4, reportItems: 2, failAt: { [stubItemId(1)]: "doubted", [stubItemId(2)]: "proven" } })
  });

test("/ returns the page, and the policy allows exactly its own style and script", async (t) => {
  const response = await fetch(`${await serve(t, freshDir())}/`);
  const page = await response.text();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
  assertSecurityHeaders(response);
  const policy = response.headers.get("content-security-policy") ?? "";
  for (const tag of ["style", "script"]) {
    const parts = page.split(`<${tag}>`);
    assert.equal(parts.length, 2, `one inline ${tag}`);
    const inline = parts[1]!.split(`</${tag}>`)[0]!;
    assert.ok(policy.includes(`${tag}-src 'sha256-${createHash("sha256").update(inline).digest("base64")}'`));
  }
});

test("the page refers to nothing external, never uses innerHTML, and its script parses", async (t) => {
  const page = await (await fetch(`${await serve(t, freshDir())}/`)).text();

  for (const banned of ["http://", "https://", "innerHTML"]) assert.ok(!page.includes(banned), banned);
  assert.ok(page.includes('fetch("/api/state"'));
  assert.doesNotThrow(() => new Script(SCRIPT));
});

test("/api/state is waiting for an empty folder and for one that does not exist yet", async (t) => {
  const empty = freshDir();
  for (const stateDir of [empty, join(empty, "not", "yet")]) {
    const response = await fetch(`${await serve(t, stateDir)}/api/state`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assertSecurityHeaders(response);
    assert.equal(((await response.json()) as WatchState).status, "waiting");
  }
  assert.deepEqual(readdirSync(empty), [], "nothing is written");
});

test("/api/state follows a run that starts after the server, to its final counts", async (t) => {
  const stateDir = join(freshDir(), "state");
  const url = await serve(t, stateDir);
  const { runId } = await stubNight(stateDir);

  const state = (await (await fetch(`${url}/api/state?now`)).json()) as WatchState;

  assert.equal(state.status, "finished");
  assert.equal(state.runId, runId);
  assert.deepEqual(state.counts, { queued: 0, in_progress: 0, merged: 2, undone: 1, skipped: 1, reported: 2 });
  assert.equal(state.savedBySkeptic, 1);
  assert.equal(state.streak.goalSeconds, 21600);
  assert.deepEqual(state.map.map((entry) => entry.state), ["saved", "undone", "merged", "merged", "reported", "reported"]);
  assert.deepEqual(state.crew.map((worker) => worker.name), ["Scout", "Planner", "Skeptic", "Tirion", "Checker", "SonarQube", "Merger"]);
});

test("the page has a card for every worker of the crew, and an element for every id its script uses", async (t) => {
  const url = await serve(t, freshDir());
  const page = await (await fetch(`${url}/`)).text();
  const { crew } = (await (await fetch(`${url}/api/state`)).json()) as WatchState;

  assert.deepEqual([...page.matchAll(/data-worker="(\w+)"/g)].map((match) => match[1]), crew.map((worker) => worker.name));
  const used = [...SCRIPT.matchAll(/(?:byId|put|renderList)\("([\w-]+)"/g)].map((match) => match[1]);
  assert.ok(used.length > 10);
  for (const id of used) assert.ok(page.includes(`id="${id}"`), id);
});

test("a state that cannot be built is a 500 with the message, and the server keeps answering", async (t) => {
  const stateDir = freshDir();
  mkdirSync(logPath(stateDir));               // a folder where the log should be
  const url = await serve(t, stateDir);

  const response = await fetch(`${url}/api/state`);

  assert.equal(response.status, 500);
  assertSecurityHeaders(response);
  assert.match(((await response.json()) as { error: string }).error, /EISDIR/);
  assert.equal((await fetch(`${url}/`)).status, 200);
});

test("another path is 404 and another method is 405", async (t) => {
  const url = await serve(t, freshDir());
  for (const path of ["/other", "/api", "/api/state/x", "/run.log.jsonl", "/%2e%2e/package.json"]) {
    const response = await fetch(url + path);
    assert.equal(response.status, 404, path);
    assertSecurityHeaders(response);
  }
  for (const [method, path] of [["POST", "/"], ["POST", "/api/state"], ["DELETE", "/other"], ["HEAD", "/"]] as const) {
    const response = await fetch(url + path, { method });
    assert.equal(response.status, 405, `${method} ${path}`);
    assert.equal(response.headers.get("allow"), "GET");
    assertSecurityHeaders(response);
  }
});

test("parseWatchArgs: defaults and values", () => {
  assert.deepEqual(parseWatchArgs([]), { stateDir: resolve("state"), port: 4173 });
  assert.deepEqual(parseWatchArgs(["--port", "0", "--state-dir", "state/night-1"]), { stateDir: resolve("state/night-1"), port: 0 });
  assert.equal(parseWatchArgs(["--port", "65535"]).port, 65535);
});

test("parseWatchArgs: an unknown flag, a missing value and a bad port throw the usage", () => {
  for (const argv of [["--host", "0.0.0.0"], ["state"], ["--port"], ["--state-dir", ""]]) {
    assert.throws(() => parseWatchArgs(argv), /^Error: usage:/, argv.join(" "));
  }
  for (const port of ["65536", "-1", "1.5", "web", "1e3", " "]) {
    assert.throws(() => parseWatchArgs(["--port", port]), /--port must be a whole number[^]*usage:/, port);
  }
});

test("safeStateDir keeps the state folder inside the start folder, also through a link", () => {
  const base = freshDir();
  const outside = freshDir();
  mkdirSync(join(base, "state"));
  symlinkSync(outside, join(base, "link"));

  assert.equal(safeStateDir(base, base), base);
  assert.equal(safeStateDir("state", base), join(base, "state"));
  assert.equal(safeStateDir("state/not/yet", base), join(base, "state", "not", "yet"));
  for (const path of [outside, "..", `${base}-sibling`, "link", "link/not-yet"]) {
    assert.throws(() => safeStateDir(path, base), /is outside/, path);
  }
});

test("the command prints where it listens and serves the page", async (t) => {
  const cwd = freshDir();
  const child = spawn(process.execPath, [SERVER, "--port", "0"], { cwd, stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => child.kill());

  const [line] = (await once(child.stdout, "data")) as [Buffer];

  const [, folder, url] = /^watching (.+) at (http:\/\/127\.0\.0\.1:\d+)\n$/.exec(line.toString()) ?? [];
  assert.equal(folder, join(cwd, "state"));
  assert.equal((await fetch(url!)).status, 200);
});

test("the command exits 2 with the usage on bad arguments", () => {
  for (const argv of [["--port", "web"], ["--nope", "1"], ["--state-dir", ".."]]) {
    const { status, stderr } = spawnSync(process.execPath, [SERVER, ...argv], { cwd: freshDir(), encoding: "utf8", timeout: 10_000 });
    assert.equal(status, 2, argv.join(" "));
    assert.match(stderr, /usage: npm run watch/);
  }
});
