import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTirion, runTirionOnce, tirionArgs, tirionEnv } from "../../src/fix/tirion.ts";
import type { TirionOptions } from "../../src/fix/tirion.ts";
import type { Exec } from "../../src/fix/exec.ts";

const SCRIPT = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const mode = process.env.FAKE_MODE;
if (mode === "ok") {
  console.log(JSON.stringify({ ok: true }));
} else if (mode === "echo") {
  console.log(JSON.stringify({ args: process.argv.slice(2), env: process.env, cwd: process.cwd() }));
} else if (mode === "exit1") {
  console.error("stopped");
  process.exit(1);
} else if (mode === "exit75") {
  console.error("offline");
  process.exit(75);
} else if (mode === "exit143") {
  process.exit(143);
} else if (mode === "sleep") {
  setTimeout(() => {}, 60000);
} else if (mode === "flaky") {
  const counter = path.join(__dirname, "counter");
  const n = fs.existsSync(counter) ? Number(fs.readFileSync(counter, "utf8")) : 0;
  fs.writeFileSync(counter, String(n + 1));
  if (n === 0) process.exit(75);
  console.log(JSON.stringify({ attempt: n + 1 }));
} else if (mode === "plain") {
  console.log("x".repeat(3000));
} else if (mode === "noisy") {
  console.log("out-only");
  process.exit(2);
}
`;

let dir = "";
let bin = "";
const instruction = "/tmp/instruction.md";
const workingCopy = "/tmp";

before(() => {
  dir = mkdtempSync(join(tmpdir(), "tirion-test-"));
  bin = join(dir, "fake-tirion.js");
  writeFileSync(bin, SCRIPT);
  chmodSync(bin, 0o755);
});

after(() => {
  rmSync(dir, { recursive: true, force: true });
});

function options(mode: string, extra: Partial<TirionOptions> = {}): TirionOptions {
  return {
    bin,
    timeoutSeconds: 30,
    maxModelRequests: 5,
    envNames: ["FAKE_MODE"],
    source: { PATH: process.env.PATH, HOME: process.env.HOME, FAKE_MODE: mode },
    ...extra,
  };
}

test("exit 0 with JSON is completed with the parsed result", async () => {
  const outcome = await runTirionOnce(instruction, workingCopy, options("ok"));
  assert.equal(outcome.kind, "completed");
  assert.deepEqual(outcome.kind === "completed" ? outcome.result : null, { ok: true });
});

test("exit 0 with non-JSON keeps the last 2000 characters as raw", async () => {
  const outcome = await runTirionOnce(instruction, workingCopy, options("plain"));
  assert.equal(outcome.kind, "completed");
  const result = outcome.kind === "completed" ? (outcome.result as { raw: string }) : { raw: "" };
  assert.equal(result.raw.length, 2000);
});

test("arguments and environment are exactly what the contract says", async () => {
  const source = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    FAKE_MODE: "echo",
    SONAR_TOKEN: "s",
    GITHUB_TOKEN: "g",
    ANTHROPIC_BASE_URL: "http://x",
  };
  const opts = options("echo", { source });
  const outcome = await runTirionOnce(instruction, workingCopy, opts);
  assert.equal(outcome.kind, "completed");
  const seen = (outcome.kind === "completed" ? outcome.result : {}) as {
    args: string[];
    env: Record<string, string>;
  };
  assert.deepEqual(seen.args, tirionArgs(instruction, workingCopy, opts));
  assert.equal(seen.env.FAKE_MODE, "echo");
  assert.equal(seen.env.SONAR_TOKEN, undefined);
  assert.equal(seen.env.GITHUB_TOKEN, undefined);
  assert.equal(seen.env.ANTHROPIC_BASE_URL, undefined);
});

test("tirionArgs returns the exact argument list", () => {
  assert.deepEqual(tirionArgs("/a/i.md", "/b/c", options("ok", { timeoutSeconds: 90, maxModelRequests: 7 })), [
    "--prompt",
    "@/a/i.md",
    "-C",
    "/b/c",
    "--format",
    "result-json",
    "--prompt-permission-mode",
    "fail-on-ask",
    "--timeout",
    "90",
    "--max-model-requests",
    "7",
    "--no-subagents",
  ]);
});

test("tirionEnv skips names that are not set in the source", () => {
  const env = tirionEnv(options("ok", { envNames: ["FAKE_MODE", "MISSING"] }));
  assert.equal(env.FAKE_MODE, "ok");
  assert.equal("MISSING" in env, false);
  assert.equal(env.UV_FROZEN, "1");
});

test("exit 1 is refused, with stderr as detail", async () => {
  const outcome = await runTirionOnce(instruction, workingCopy, options("exit1"));
  assert.equal(outcome.kind, "refused");
  assert.equal(outcome.kind === "refused" ? outcome.exitCode : 0, 1);
  assert.equal(outcome.kind === "refused" ? outcome.detail.trim() : "", "stopped");
});

test("detail falls back to stdout when stderr is empty", async () => {
  const outcome = await runTirionOnce(instruction, workingCopy, options("noisy"));
  assert.equal(outcome.kind, "refused");
  assert.equal(outcome.kind === "refused" ? outcome.detail.trim() : "", "out-only");
});

test("exit 75 is connection-lost", async () => {
  const outcome = await runTirionOnce(instruction, workingCopy, options("exit75"));
  assert.equal(outcome.kind, "connection-lost");
  assert.equal(outcome.exitCode, 75);
});

test("exit 143 is timeout", async () => {
  const outcome = await runTirionOnce(instruction, workingCopy, options("exit143"));
  assert.equal(outcome.kind, "timeout");
});

test("a sleeping process is killed after the timeout plus grace", async () => {
  const started = Date.now();
  const outcome = await runTirionOnce(
    instruction,
    workingCopy,
    options("sleep", { timeoutSeconds: 1, graceMs: 200 }),
  );
  assert.equal(outcome.kind, "timeout");
  assert.ok(Date.now() - started < 10000);
});

test("runTirion retries once after connection-lost, runTirionOnce does not", async () => {
  const once = await runTirionOnce(instruction, workingCopy, options("flaky"));
  assert.equal(once.kind, "connection-lost");
  // The counter now says one call has happened, so the next call succeeds.
  const retried = await runTirion(instruction, workingCopy, options("flaky"));
  assert.equal(retried.kind, "completed");
});

test("runTirion retries a connection-lost first call", async () => {
  const calls: number[] = [];
  const fake: Exec = async () => {
    calls.push(calls.length);
    const code = calls.length === 1 ? 75 : 0;
    return { code, signal: null, stdout: "{}", stderr: "", timedOut: false, seconds: 0 };
  };
  const outcome = await runTirion(instruction, workingCopy, options("ok", { exec: fake }));
  assert.equal(outcome.kind, "completed");
  assert.equal(calls.length, 2);
});

test("runTirion does not retry other failures", async () => {
  let count = 0;
  const fake: Exec = async () => {
    count += 1;
    return { code: 1, signal: null, stdout: "", stderr: "no", timedOut: false, seconds: 0 };
  };
  const outcome = await runTirion(instruction, workingCopy, options("ok", { exec: fake }));
  assert.equal(outcome.kind, "refused");
  assert.equal(count, 1);
});

test("a process that cannot start is refused with the error message", async () => {
  const outcome = await runTirionOnce(instruction, workingCopy, options("ok", { bin: join(dir, "does-not-exist") }));
  assert.equal(outcome.kind, "refused");
  assert.equal(outcome.exitCode, null);
  assert.ok(outcome.kind === "refused" && outcome.detail.length > 0);
});

test("a forbidden env name throws", () => {
  for (const name of ["ANTHROPIC_BASE_URL", "SONAR_TOKEN", "GITHUB_TOKEN"]) {
    assert.throws(() => tirionEnv(options("ok", { envNames: [name] })));
  }
});

test("relative paths throw", async () => {
  assert.throws(() => tirionArgs("instruction.md", workingCopy, options("ok")));
  assert.throws(() => tirionArgs(instruction, "work", options("ok")));
  await assert.rejects(runTirionOnce("instruction.md", workingCopy, options("ok")));
});
