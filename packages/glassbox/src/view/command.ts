// `glassbox view [repo] [--port n] [--no-open]`: checks <repo>/.glassbox/map.yaml, then serves the
// viewer on 127.0.0.1 (server.ts), prints its URL and opens the default browser.
import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import type { Server } from "node:http";
import path from "node:path";
import { loadMap, startViewer } from "./server.ts";

/** The port `view` tries when `--port` isn't given; when it is taken, any free port. */
export const DEFAULT_PORT = 4400;

/** What `viewCommand` does beyond the command line, so tests can stop it and keep the browser shut. */
export interface ViewHooks {
  /** Opens `url` in the default browser. */
  open?: (url: string) => void;
  /** Called once the server listens. */
  started?: (server: Server, url: string) => void;
  /** Called with the exit code when the server can't start. */
  failed?: (code: number) => void;
}

/** Opens `url` in the system's default browser, quietly doing nothing when it can't. */
export function openBrowser(url: string): void {
  const [cmd, args] =
    process.platform === "win32" ? ["cmd", ["/c", "start", '""', url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, args as string[], { stdio: "ignore", detached: true, windowsVerbatimArguments: process.platform === "win32" });
    child.on("error", () => {});
    child.unref();
  } catch {
    // No browser to open: the URL is printed anyway.
  }
}

const VIEW_USAGE = "usage: glassbox view [repo] [--port n] [--no-open]";

/**
 * `glassbox view [repo] [--port n] [--no-open]`. Returns 2 at once for bad usage, no such folder,
 * or a map.yaml that is missing or doesn't fit map.schema.json; else 0, with the server starting.
 * If the server can't start (the port is taken), it prints why and `hooks.failed` gets 1.
 */
export function viewCommand(args: string[], out: (s: string) => void, err: (s: string) => void, hooks: ViewHooks = {}): number {
  const positional: string[] = [];
  let port: string | undefined;
  let open = true;
  let share = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--no-open") open = false;
    else if (a === "--share") share = true;
    else if (a === "--port" && port === undefined && i + 1 < args.length) port = args[++i];
    else if (a.startsWith("--port=") && port === undefined) port = a.slice("--port=".length);
    else if (a.startsWith("--")) return usage(err);
    else positional.push(a);
  }
  if (positional.length > 1) return usage(err);
  let portNumber = DEFAULT_PORT;
  if (port !== undefined) {
    if (!/^\d+$/.test(port) || Number(port) > 65535) {
      err(`glassbox: --port must be a number from 0 to 65535, not ${port}`);
      return 2;
    }
    portNumber = Number(port);
  }
  const given = positional[0] ?? ".";
  const repo = path.resolve(given);
  if (!existsSync(repo) || !statSync(repo).isDirectory()) {
    err(`glassbox: no such folder: ${given}`);
    return 2;
  }
  const loaded = loadMap(repo);
  if ("problem" in loaded) {
    err(`glassbox: ${loaded.message}`);
    return 2;
  }

  const listening = ({ server, url }: { server: Server; url: string }) => {
    out(`glassbox: the map of ${loaded.map.repo} (commit ${loaded.map.commit.slice(0, 7)}) is at ${url}`);
    out("glassbox: re-run `glassbox map` and refresh the page to see a new map; press Ctrl+C to stop");
    if (open) (hooks.open ?? openBrowser)(url);
    hooks.started?.(server, url);
  };
  const fail = (e: NodeJS.ErrnoException) => {
    err(e.code === "EADDRINUSE" ? `glassbox: port ${portNumber} is in use: try another with --port` : `glassbox: can't start the viewer: ${e.message}`);
    if (hooks.failed) hooks.failed(1);
    else process.exitCode = 1;
  };
  startViewer(repo, portNumber, undefined, share).then(listening, (e: NodeJS.ErrnoException) => {
    // The default port is only a preference: when it is taken, take any free one.
    if (port === undefined && e.code === "EADDRINUSE") startViewer(repo, 0, undefined, share).then(listening, fail);
    else fail(e);
  });
  return 0;
}

function usage(err: (s: string) => void): number {
  err(VIEW_USAGE);
  return 2;
}
