import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadFixConfig, safeRoot } from "../../src/fix/config.ts";

const SECRET = "s3cr3t-value";

function fullEnv(extra: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return {
    JANITOR_TARGET_REMOTE: "https://github.com/night-fork/mealie.git",
    GITHUB_TOKEN: SECRET,
    SONAR_ORGANIZATION: "night-org",
    SONAR_PROJECT_KEY_TARGET: "night-org_mealie",
    SONAR_TOKEN: SECRET,
    ...extra,
  };
}

test("a complete environment gives the typed object with defaults", () => {
  assert.deepEqual(loadFixConfig(fullEnv()), {
    target: { owner: "night-fork", repo: "mealie", defaultBranch: "mealie-next", upstream: "mealie-recipes/mealie" },
    github: { token: SECRET, apiUrl: "https://api.github.com" },
    sonar: {
      baseUrl: "https://sonarcloud.io",
      organization: "night-org",
      projectKey: "night-org_mealie",
      token: SECRET,
      checkName: "SonarCloud Code Analysis",
    },
    tirion: { bin: "tirion", timeoutSeconds: 300, maxModelRequests: 30, envNames: ["ANTHROPIC_AUTH_TOKEN"] },
    commands: {
      format: ["uv", "run", "ruff", "format", "{file}"],
      formatCheck: ["uv", "run", "ruff", "format", "--check", "{file}"],
      lint: ["uv", "run", "ruff", "check", "{file}"],
      test: ["uv", "run", "pytest", "-n", "auto", "--dist", "loadfile", "-q"],
    },
    limits: { maxDeletedLines: 200, testTimeoutMs: 900000, judgeTimeoutMs: 600000, judgePollMs: 10000 },
    knownFailures: [],
  });
});

test("overrides are read and trimmed", () => {
  const config = loadFixConfig(
    fullEnv({
      JANITOR_TARGET_BRANCH: " main ",
      GITHUB_API_URL: "https://ghe.example/api",
      SONAR_HOST_URL: "https://sonar.example",
      JANITOR_SONAR_CHECK_NAME: "Sonar",
      JANITOR_TIRION_BIN: "/opt/tirion",
      JANITOR_TIRION_TIMEOUT_SECONDS: "60",
      JANITOR_TIRION_MAX_REQUESTS: "5",
      JANITOR_MAX_DELETED_LINES: "10",
      JANITOR_TEST_TIMEOUT_MS: "1000",
      JANITOR_JUDGE_TIMEOUT_MS: "2000",
      JANITOR_JUDGE_POLL_MS: "50",
      JANITOR_KNOWN_FAILURES: "tests/a.py::t1, tests/b.py::t2,",
    }),
  );
  assert.equal(config.target.defaultBranch, "main");
  assert.equal(config.github.apiUrl, "https://ghe.example/api");
  assert.equal(config.sonar.baseUrl, "https://sonar.example");
  assert.equal(config.sonar.checkName, "Sonar");
  assert.equal(config.tirion.bin, "/opt/tirion");
  assert.equal(config.tirion.timeoutSeconds, 60);
  assert.equal(config.tirion.maxModelRequests, 5);
  assert.deepEqual(config.limits, { maxDeletedLines: 10, testTimeoutMs: 1000, judgeTimeoutMs: 2000, judgePollMs: 50 });
  assert.deepEqual(config.knownFailures, ["tests/a.py::t1", "tests/b.py::t2"]);
});

test("all three remote forms parse", () => {
  for (const remote of [
    "https://github.com/night-fork/mealie.git",
    "https://github.com/night-fork/mealie",
    "git@github.com:night-fork/mealie.git",
  ]) {
    const { target } = loadFixConfig(fullEnv({ JANITOR_TARGET_REMOTE: remote }));
    assert.equal(target.owner, "night-fork", remote);
    assert.equal(target.repo, "mealie", remote);
  }
});

test("other remote forms throw without echoing the value", () => {
  for (const remote of [
    "https://gitlab.com/night-fork/mealie.git",
    "git@github.com:night-fork/mealie",
    "https://github.com/night-fork",
    "https://github.com/night-fork/mealie/extra",
    "https://github.com//mealie",
    "https://github.com/night fork/mealie",
    "https://github.com/night-fork/..",
    "night-fork/mealie",
  ]) {
    assert.throws(
      () => loadFixConfig(fullEnv({ JANITOR_TARGET_REMOTE: remote })),
      (error: Error) => error.message.includes("JANITOR_TARGET_REMOTE") && !error.message.includes(remote),
      remote,
    );
  }
});

test("two missing variables are both named in one error and no value appears", () => {
  assert.throws(
    () => loadFixConfig(fullEnv({ GITHUB_TOKEN: undefined, SONAR_TOKEN: "   " })),
    (error: Error) =>
      error.message.includes("GITHUB_TOKEN") &&
      error.message.includes("SONAR_TOKEN") &&
      !error.message.includes(SECRET) &&
      !error.message.includes("night-org"),
  );
});

test("an empty environment lists every required name", () => {
  assert.throws(
    () => loadFixConfig({}),
    (error: Error) =>
      ["JANITOR_TARGET_REMOTE", "GITHUB_TOKEN", "SONAR_ORGANIZATION", "SONAR_PROJECT_KEY_TARGET", "SONAR_TOKEN"].every(
        (name) => error.message.includes(name),
      ),
  );
});

test("blank optional values fall back to the default", () => {
  const config = loadFixConfig(fullEnv({ JANITOR_TARGET_BRANCH: "  ", JANITOR_TIRION_MAX_REQUESTS: "" }));
  assert.equal(config.target.defaultBranch, "mealie-next");
  assert.equal(config.tirion.maxModelRequests, 30);
});

test("the upstream as target throws, ignoring case", () => {
  for (const remote of ["https://github.com/mealie-recipes/mealie.git", "git@github.com:Mealie-Recipes/Mealie.git"]) {
    assert.throws(() => loadFixConfig(fullEnv({ JANITOR_TARGET_REMOTE: remote })), /upstream/);
  }
  assert.throws(
    () => loadFixConfig(fullEnv({ JANITOR_TARGET_UPSTREAM: "NIGHT-FORK/Mealie" })),
    /upstream/,
  );
});

test("JANITOR_TIRION_ENV drops empty entries and trims", () => {
  assert.deepEqual(loadFixConfig(fullEnv({ JANITOR_TIRION_ENV: "A, B,," })).tirion.envNames, ["A", "B"]);
});

test("a bad number throws and names the variable", () => {
  for (const bad of ["0", "-1", "1.5", "abc", "1e3", "0x10", "99999999999999999999"]) {
    assert.throws(
      () => loadFixConfig(fullEnv({ JANITOR_TIRION_TIMEOUT_SECONDS: bad })),
      (error: Error) => error.message.includes("JANITOR_TIRION_TIMEOUT_SECONDS") && !error.message.includes(bad),
      bad,
    );
  }
  assert.throws(() => loadFixConfig(fullEnv({ JANITOR_MAX_DELETED_LINES: "x" })), /JANITOR_MAX_DELETED_LINES/);
  assert.throws(() => loadFixConfig(fullEnv({ JANITOR_JUDGE_POLL_MS: "0" })), /JANITOR_JUDGE_POLL_MS/);
});

test("safeRoot", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "config-test-")));
  try {
    const base = join(root, "base");
    const inside = join(base, "inside");
    const sibling = join(root, "sibling");
    mkdirSync(inside, { recursive: true });
    mkdirSync(sibling);

    assert.equal(safeRoot(base, base), base);
    assert.equal(safeRoot(inside, base), inside);
    assert.throws(() => safeRoot(sibling, base), /is outside/);
    assert.throws(() => safeRoot(join(inside, "..", ".."), base), /is outside/);
    assert.throws(() => safeRoot(join(root, "base-evil-prefix"), base));
    assert.throws(() => safeRoot(join(base, "missing"), base));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("safeRoot rejects a sibling whose name starts with the base name", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "config-test-")));
  try {
    const base = join(root, "base");
    const lookalike = join(root, "base-two");
    mkdirSync(base);
    mkdirSync(lookalike);
    assert.throws(() => safeRoot(lookalike, base), /is outside/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("safeRoot defaults the base to the current directory", () => {
  assert.equal(safeRoot("."), realpathSync(process.cwd()));
});
