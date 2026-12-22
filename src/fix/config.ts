import { realpathSync } from "node:fs";
import { sep } from "node:path";

export interface FixConfig {
  target: { owner: string; repo: string; defaultBranch: string; upstream: string };
  github: { token: string; apiUrl: string };
  sonar: { baseUrl: string; organization: string; projectKey: string; token: string; checkName: string };
  tirion: { bin: string; timeoutSeconds: number; maxModelRequests: number; envNames: string[] };
  commands: { format: string[]; formatCheck: string[]; lint: string[]; test: string[] };
  limits: { maxDeletedLines: number; testTimeoutMs: number; judgeTimeoutMs: number; judgePollMs: number };
  knownFailures: string[];
}

type Env = Record<string, string | undefined>;

const HTTPS_PREFIX = "https://github.com/";
const SSH_PREFIX = "git@github.com:";
const GIT_SUFFIX = ".git";
const NAME_PART = /^[\w.-]+$/;
const WHOLE_NUMBER = /^\d+$/;

/** The trimmed value, or undefined when the variable is missing or only spaces. */
function read(env: Env, name: string): string | undefined {
  const value = env[name]?.trim();
  return value === undefined || value === "" ? undefined : value;
}

function optional(env: Env, name: string, fallback: string): string {
  return read(env, name) ?? fallback;
}

function positiveInt(env: Env, name: string, fallback: number): number {
  const value = read(env, name);
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!WHOLE_NUMBER.test(value) || !Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a whole number above zero`);
  }
  return parsed;
}

function list(env: Env, name: string, fallback: string[]): string[] {
  const value = env[name];
  if (value === undefined) return fallback;
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}

function parseRemote(remote: string): { owner: string; repo: string } {
  let path: string;
  if (remote.startsWith(HTTPS_PREFIX)) {
    path = remote.slice(HTTPS_PREFIX.length);
    if (path.endsWith(GIT_SUFFIX)) path = path.slice(0, -GIT_SUFFIX.length);
  } else if (remote.startsWith(SSH_PREFIX) && remote.endsWith(GIT_SUFFIX)) {
    path = remote.slice(SSH_PREFIX.length, -GIT_SUFFIX.length);
  } else {
    throw new Error("JANITOR_TARGET_REMOTE is not a recognised GitHub remote");
  }
  const parts = path.split("/");
  const [owner, repo] = parts;
  const valid =
    parts.length === 2 &&
    owner !== undefined &&
    repo !== undefined &&
    NAME_PART.test(owner) &&
    NAME_PART.test(repo) &&
    repo !== "." &&
    repo !== "..";
  if (!valid) throw new Error("JANITOR_TARGET_REMOTE is not a recognised GitHub remote");
  return { owner, repo };
}

export function loadFixConfig(env: Env): FixConfig {
  const required = [
    "JANITOR_TARGET_REMOTE",
    "GITHUB_TOKEN",
    "SONAR_ORGANIZATION",
    "SONAR_PROJECT_KEY_TARGET",
    "SONAR_TOKEN",
  ];
  const missing = required.filter((name) => read(env, name) === undefined);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
  const need = (name: string): string => read(env, name) ?? "";

  const { owner, repo } = parseRemote(need("JANITOR_TARGET_REMOTE"));
  const upstream = optional(env, "JANITOR_TARGET_UPSTREAM", "mealie-recipes/mealie");
  if (`${owner}/${repo}`.toLowerCase() === upstream.toLowerCase()) {
    throw new Error("JANITOR_TARGET_REMOTE points at the upstream target; nothing is ever opened against it");
  }

  return {
    target: {
      owner,
      repo,
      defaultBranch: optional(env, "JANITOR_TARGET_BRANCH", "mealie-next"),
      upstream,
    },
    github: {
      token: need("GITHUB_TOKEN"),
      apiUrl: optional(env, "GITHUB_API_URL", "https://api.github.com"),
    },
    sonar: {
      baseUrl: optional(env, "SONAR_HOST_URL", "https://sonarcloud.io"),
      organization: need("SONAR_ORGANIZATION"),
      projectKey: need("SONAR_PROJECT_KEY_TARGET"),
      token: need("SONAR_TOKEN"),
      checkName: optional(env, "JANITOR_SONAR_CHECK_NAME", "SonarCloud Code Analysis"),
    },
    tirion: {
      bin: optional(env, "JANITOR_TIRION_BIN", "tirion"),
      timeoutSeconds: positiveInt(env, "JANITOR_TIRION_TIMEOUT_SECONDS", 300),
      maxModelRequests: positiveInt(env, "JANITOR_TIRION_MAX_REQUESTS", 30),
      envNames: list(env, "JANITOR_TIRION_ENV", ["ANTHROPIC_AUTH_TOKEN"]),
    },
    commands: {
      format: ["uv", "run", "ruff", "format", "{file}"],
      formatCheck: ["uv", "run", "ruff", "format", "--check", "{file}"],
      lint: ["uv", "run", "ruff", "check", "{file}"],
      test: ["uv", "run", "pytest", "-n", "auto", "--dist", "loadfile", "-q"],
    },
    limits: {
      maxDeletedLines: positiveInt(env, "JANITOR_MAX_DELETED_LINES", 200),
      testTimeoutMs: positiveInt(env, "JANITOR_TEST_TIMEOUT_MS", 900000),
      judgeTimeoutMs: positiveInt(env, "JANITOR_JUDGE_TIMEOUT_MS", 600000),
      judgePollMs: positiveInt(env, "JANITOR_JUDGE_POLL_MS", 10000),
    },
    knownFailures: list(env, "JANITOR_KNOWN_FAILURES", []),
  };
}

/**
 * Resolve `path` and return it only if it is `base` or inside it. Both are resolved with
 * realpathSync, so symlinks and `..` cannot escape. A missing path throws.
 */
export function safeRoot(path: string, base: string = process.cwd()): string {
  const resolvedBase = realpathSync(base);
  const resolved = realpathSync(path);
  if (resolved === resolvedBase || resolved.startsWith(resolvedBase + sep)) return resolved;
  throw new Error(`${path} is outside ${base}`);
}
