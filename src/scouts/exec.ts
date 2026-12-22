import { execFile } from "node:child_process";
import { config } from "./config.ts";

// The night run never waits: a hung tool is an error.
const TIMEOUT_MS = 5 * 60 * 1000;

/** Runs a command without a shell and returns stdout. Rejects on any exit code not in okCodes. */
export function exec(command: string[], cwd: string, okCodes: number[] = [0]): Promise<string> {
  const [file = "", ...args] = command.map((part) => part.replaceAll("{source}", config.sourceDir));
  return new Promise((resolve, reject) => {
    const child = execFile(
      file,
      args,
      // UV_FROZEN stops `uv run` from rewriting the target's uv.lock.
      { cwd, env: { ...process.env, UV_FROZEN: "1" }, timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const code = error ? error.code : 0;
        if (typeof code === "number" && okCodes.includes(code)) resolve(stdout);
        else reject(new Error(`${file} failed (${code ?? error?.signal}): ${stderr.trim() || error?.message}`));
      }
    );
    child.stdin?.end();
  });
}
