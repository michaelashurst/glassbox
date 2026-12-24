import { existsSync } from "node:fs";
import path from "node:path";
import { vi } from "vitest";

// No test may start the real `claude`: it is signed in, and spends the person's allowance. A test puts a
// stand-in, a node script named `claude`, first on PATH. Windows can't start a script that way and went on
// to the real claude.exe, hundreds of times a day. So wherever glassbox starts `claude`, node runs the
// stand-in, on every system, and with no stand-in it is an error.
vi.mock("node:child_process", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:child_process")>();
  const redirect = (command: string, args: readonly string[]): [string, readonly string[]] => {
    if (command !== "claude") return [command, args];
    const standIn = path.join((process.env.PATH ?? "").split(path.delimiter)[0] ?? "", "claude");
    if (!path.isAbsolute(standIn) || path.dirname(standIn) === path.dirname(process.execPath) || !existsSync(standIn)) {
      throw new Error("a test started claude with no stand-in first on PATH");
    }
    return [process.execPath, [standIn, ...args]];
  };
  const start = (fn: (...a: any[]) => unknown) => (command: string, args?: unknown, options?: unknown) => {
    if (!Array.isArray(args)) return fn(...redirect(command, []), args ?? options);
    return fn(...redirect(command, args), options);
  };
  const mocked = { ...real, spawn: start(real.spawn), spawnSync: start(real.spawnSync) };
  return { ...mocked, default: mocked };
});
