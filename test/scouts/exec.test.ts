import assert from "node:assert/strict";
import { test } from "node:test";
import { exec } from "../../src/scouts/exec.ts";

test("exec sets UV_FROZEN=1 in the child environment", async () => {
  const output = await exec(["node", "-e", "process.stdout.write(process.env.UV_FROZEN ?? '')"], process.cwd());
  assert.equal(output, "1");
});

test("exec rejects an exit code not in okCodes", async () => {
  await assert.rejects(exec(["node", "-e", "process.exit(3)"], process.cwd()), /failed \(3\)/);
});
