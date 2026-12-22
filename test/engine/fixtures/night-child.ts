// Child process for the pull-the-plug test: runs one night against the stub crew, then exits.
import { runNight } from "../../../src/engine/loop.ts";
import { createStubCrew } from "../../../src/engine/stubs.ts";

const [stateDir, effectsFile] = process.argv.slice(2);
if (stateDir === undefined || effectsFile === undefined) {
  console.error("usage: node night-child.ts <stateDir> <effectsFile>");
  process.exit(2);
}

await runNight({
  stateDir,
  targetRoot: stateDir,
  crew: createStubCrew({ items: 6, reportItems: 1, stepDelayMs: 15, effectsFile }),
  heartbeatMs: 50
});
process.exit(0);
