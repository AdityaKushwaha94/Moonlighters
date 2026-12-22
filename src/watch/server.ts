// The command behind `npm run watch`: serves the live view of a run. It only reads the state folder,
// so watching can never change the run.
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { type Server, type ServerResponse, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { basename, dirname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { PAGE, SCRIPT, STYLE } from "./page.ts";
import { buildWatchState } from "./state.ts";

export interface WatchArgs {
  stateDir: string;
  port: number;
}

const HOST = "127.0.0.1";
const USAGE = "usage: npm run watch -- [--state-dir <path>] [--port <0-65535>]";

const hashOf = (text: string): string => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "content-security-policy": [
    "default-src 'none'",
    `style-src ${hashOf(STYLE)}`,
    `script-src ${hashOf(SCRIPT)}`,
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'"
  ].join("; ")
};

export function parseWatchArgs(argv: readonly string[]): WatchArgs {
  const values = new Map([["--state-dir", "state"], ["--port", "4173"]]);
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (flag === undefined || !values.has(flag) || !value) throw new Error(USAGE);
    values.set(flag, value);
  }
  const port = values.get("--port")!;
  if (!/^\d+$/.test(port) || Number(port) > 65535) {
    throw new Error(`--port must be a whole number from 0 to 65535, got ${port}\n${USAGE}`);
  }
  return { stateDir: resolve(values.get("--state-dir")!), port: Number(port) };
}

/** The path with its symbolic links resolved. The part that does not exist yet is kept as it is. */
function realPathOf(path: string): string {
  try {
    return realpathSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT" || dirname(path) === path) throw error;
    return join(realPathOf(dirname(path)), basename(path));
  }
}

/** The state folder from the command line. It must be inside the folder the command started in. */
export function safeStateDir(path: string, base: string = process.cwd()): string {
  const root = realpathSync(base);
  const real = realPathOf(resolve(root, path));
  if (real !== root && !real.startsWith(root.endsWith(sep) ? root : root + sep)) {
    throw new Error(`${path} is outside ${root}\n${USAGE}`);
  }
  return real;
}

function send(response: ServerResponse, status: number, type: string, body: string, headers: Record<string, string> = {}): void {
  response.writeHead(status, { ...SECURITY_HEADERS, "content-type": `${type}; charset=utf-8`, ...headers });
  response.end(body);
}

function sendState(response: ServerResponse, stateDir: string): void {
  let status = 200;
  let body: string;
  try {
    body = JSON.stringify(buildWatchState(stateDir));
  } catch (error) {
    status = 500;
    body = JSON.stringify({ error: error instanceof Error ? error.message : String(error) });
  }
  send(response, status, "application/json", body, { "cache-control": "no-store" });
}

export function createWatchServer({ stateDir }: { stateDir: string }): Server {
  // The run may not have started yet, so the folder may still be missing.
  const root = realPathOf(resolve(stateDir));
  return createServer((request, response) => {
    if (request.method !== "GET") {
      send(response, 405, "text/plain", "method not allowed\n", { allow: "GET" });
      return;
    }
    switch (request.url?.split("?")[0]) {
      case "/":
        send(response, 200, "text/html", PAGE);
        break;
      case "/api/state":
        sendState(response, root);
        break;
      default:
        send(response, 404, "text/plain", "not found\n");
    }
  });
}

function main(): void {
  let stateDir: string;
  let port: number;
  try {
    const args = parseWatchArgs(process.argv.slice(2));
    stateDir = safeStateDir(args.stateDir);
    port = args.port;
  } catch (error) {
    console.error((error as Error).message);
    process.exit(2);
  }

  const server = createWatchServer({ stateDir });
  server.once("error", (error) => {               // for example, the port is taken
    console.error(error.message);
    process.exit(1);
  });
  server.listen(port, HOST, () => {
    console.log(`watching ${stateDir} at http://${HOST}:${(server.address() as AddressInfo).port}`);
  });
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
