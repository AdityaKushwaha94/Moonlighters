import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { test } from "node:test";
import { createLogger } from "../../src/engine/log.ts";
import { crewFor, parseNightArgs, shiftEnd } from "../../src/engine/night.ts";

const freshDir = (): string => mkdtempSync(join(tmpdir(), "nj-"));

test("--crew stub with defaults resolves state from \"state\" and target from \".\"", () => {
  const before = process.cwd();
  const args = parseNightArgs(["--crew", "stub"], {});
  try {
    assert.equal(args.crew, "stub");
    assert.ok(isAbsolute(args.target));
    assert.equal(args.target, resolve("."));
    assert.equal(args.stateDir, resolve("state"));
    assert.equal(args.items, undefined);
    assert.equal(args.stepDelayMs, undefined);
  } finally {
    assert.equal(process.cwd(), before);
  }
});

test("--target and --state-dir are resolved to absolute paths", () => {
  const dir = freshDir();
  const args = parseNightArgs(["--crew", "stub", "--target", "some/target", "--state-dir", "some/state"], {});
  assert.equal(args.target, resolve("some/target"));
  assert.equal(args.stateDir, resolve("some/state"));
  assert.notEqual(args.target, dir);
});

test("JANITOR_TARGET_PATH from env is used when --target is absent", () => {
  const args = parseNightArgs(["--crew", "stub"], { JANITOR_TARGET_PATH: "env/target" });
  assert.equal(args.target, resolve("env/target"));
});

test("--target wins over JANITOR_TARGET_PATH when both are given", () => {
  const args = parseNightArgs(["--crew", "stub", "--target", "flag/target"], { JANITOR_TARGET_PATH: "env/target" });
  assert.equal(args.target, resolve("flag/target"));
});

test("--items and --step-delay-ms are parsed as whole numbers", () => {
  const args = parseNightArgs(
    ["--crew", "stub", "--items", "3", "--step-delay-ms", "150"],
    {}
  );
  assert.equal(args.items, 3);
  assert.equal(args.stepDelayMs, 150);
});

test("a missing --crew throws", () => {
  assert.throws(() => parseNightArgs([], {}), /--crew must be stub or real/);
});

test("--crew with another value throws", () => {
  assert.throws(() => parseNightArgs(["--crew", "other"], {}), /--crew must be stub or real/);
});

test("a flag with no value throws", () => {
  assert.throws(() => parseNightArgs(["--crew"], {}), /usage:/);
  assert.throws(() => parseNightArgs(["--crew", "stub", "--target"], {}), /usage:/);
});

test("a non-numeric --items throws", () => {
  assert.throws(() => parseNightArgs(["--crew", "stub", "--items", "three"], {}), /--items must be a whole number/);
  assert.throws(() => parseNightArgs(["--crew", "stub", "--items", "2.5"], {}), /--items must be a whole number/);
});

test("--planner defaults to fixed and ignores OMEGA_MODEL", () => {
  for (const argv of [["--crew", "stub"], ["--crew", "stub", "--planner", "fixed"]]) {
    const args = parseNightArgs(argv, { OMEGA_MODEL: "test:model" });
    assert.equal(args.planner, "fixed");
    assert.equal(args.model, undefined);
  }
});

test("--planner agent takes the model from OMEGA_MODEL", () => {
  const args = parseNightArgs(["--crew", "stub", "--planner", "agent"], { OMEGA_MODEL: "test:model" });
  assert.equal(args.planner, "agent");
  assert.equal(args.model, "test:model");
});

test("--planner agent without OMEGA_MODEL throws and names the variable", () => {
  for (const env of [{}, { OMEGA_MODEL: "" }, { OMEGA_MODEL: "  " }]) {
    assert.throws(() => parseNightArgs(["--crew", "stub", "--planner", "agent"], env), /OMEGA_MODEL/);
  }
});

test("--planner with another value throws", () => {
  assert.throws(() => parseNightArgs(["--crew", "stub", "--planner", "other"], {}), /--planner must be fixed or agent/);
});

test("crew stub returns a crew named \"stub\" and respects items", async () => {
  const args = parseNightArgs(["--crew", "stub", "--items", "3"], {});
  const crew = crewFor(args, {});
  assert.equal(crew.name, "stub");
  assert.ok(crew.scouts.length > 0);
  const found = await crew.scouts[0]!.find(freshDir());
  assert.equal(found.length, 3);
});

test("crew real with a complete environment returns a crew named \"real\", without --planner agent", () => {
  const args = parseNightArgs(["--crew", "real"], {});
  assert.equal(args.planner, "fixed");
  const crew = crewFor(args, {
    OMEGA_MODEL: "test:model",
    JANITOR_TARGET_REMOTE: "https://github.com/night-fork/mealie.git",
    GITHUB_TOKEN: "fake-github-token",
    SONAR_ORGANIZATION: "night-org",
    SONAR_PROJECT_KEY_TARGET: "night-org_mealie",
    SONAR_TOKEN: "fake-sonar-token"
  });
  assert.equal(crew.name, "real");
});

test("crew real with an empty environment throws", () => {
  const args = parseNightArgs(["--crew", "real"], {});
  assert.throws(() => crewFor(args, {}), /OMEGA_MODEL/);
});

test("--hours takes a number above zero, fractions allowed", () => {
  assert.equal(parseNightArgs(["--crew", "stub", "--hours", "7.5"], {}).hours, 7.5);
  assert.equal(parseNightArgs(["--crew", "stub"], {}).hours, undefined);
});

test("--hours 0, a negative number and a non-number throw", () => {
  for (const value of ["0", "-1", "x", "Infinity"]) {
    assert.throws(() => parseNightArgs(["--crew", "stub", "--hours", value], {}), /--hours must be a number above zero[\s\S]*usage:/, value);
  }
});

test("shiftEnd on an empty state folder is now plus the hours", () => {
  const now = new Date("2026-12-22T22:00:00.000Z");
  assert.equal(shiftEnd(freshDir(), 7.5, now).toISOString(), "2026-12-23T05:30:00.000Z");
});

test("shiftEnd starts at the first event of the run log, so a restart keeps the same end", () => {
  const stateDir = freshDir();
  const first = new Date("2026-12-22T20:00:00.000Z");
  const logger = createLogger({ stateDir, runId: "run-1", clock: () => first });
  logger.log({ kind: "process.started" });
  createLogger({ stateDir, runId: "run-1", clock: () => new Date("2026-12-22T23:00:00.000Z") }).log({ kind: "process.started" });
  assert.equal(shiftEnd(stateDir, 8, new Date("2026-12-23T01:00:00.000Z")).toISOString(), "2026-12-23T04:00:00.000Z");
});
