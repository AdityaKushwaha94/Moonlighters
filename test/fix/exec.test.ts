import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanEnv, exec } from "../../src/fix/exec.ts";

const cwd = process.cwd();

test("stdout and exit code 0 are returned", async () => {
  const result = await exec([process.execPath, "-e", "console.log('hello')"], { cwd });
  assert.equal(result.code, 0);
  assert.equal(result.stdout.trim(), "hello");
  assert.equal(result.timedOut, false);
});

test("a non-zero exit code resolves with that code and stderr", async () => {
  const result = await exec([process.execPath, "-e", "console.error('bad'); process.exit(3)"], { cwd });
  assert.equal(result.code, 3);
  assert.equal(result.stderr.trim(), "bad");
});

test("the child sees the clean environment and not ours", async () => {
  process.env.SONAR_TOKEN = "must-not-leak";
  try {
    const result = await exec([process.execPath, "-e", "console.log(JSON.stringify(process.env))"], { cwd });
    const seen = JSON.parse(result.stdout) as Record<string, string>;
    assert.equal(seen.UV_FROZEN, "1");
    assert.equal(seen.GIT_TERMINAL_PROMPT, "0");
    assert.equal(seen.SONAR_TOKEN, undefined);
  } finally {
    delete process.env.SONAR_TOKEN;
  }
});

test("an explicit env replaces the clean one", async () => {
  const result = await exec([process.execPath, "-e", "console.log(process.env.ONLY)"], {
    cwd,
    env: { ONLY: "yes" },
  });
  assert.equal(result.stdout.trim(), "yes");
});

test("cleanEnv copies the allowed names, adds the fixed ones and extra, drops undefined", () => {
  assert.deepEqual(cleanEnv({ A: "1", B: undefined }, { PATH: "/bin", SECRET: "x" }), {
    PATH: "/bin",
    UV_FROZEN: "1",
    GIT_TERMINAL_PROMPT: "0",
    A: "1",
  });
});

test("cleanEnv reads process.env by default", () => {
  const env = cleanEnv();
  assert.equal(env.PATH, process.env.PATH);
  assert.equal(env.UV_FROZEN, "1");
});

test("a child that outlives the timeout is killed", async () => {
  const result = await exec([process.execPath, "-e", "setTimeout(() => {}, 60000)"], { cwd, timeoutMs: 200 });
  assert.equal(result.timedOut, true);
  assert.ok(result.seconds < 5);
});

test("a command that does not exist rejects", async () => {
  await assert.rejects(exec(["definitely-not-a-command-xyz"], { cwd }));
});

test("an empty command throws", async () => {
  await assert.rejects(exec([], { cwd }), /empty command/);
});
