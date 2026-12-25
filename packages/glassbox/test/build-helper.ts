import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Builds the C# reader once, before any test. Each crawl starts it with `dotnet run`, which builds it when
// needed, and test files that did so at the same moment failed on each other's files ("CS2012: Cannot open
// glassbox-dotnet.dll for writing"). With no .NET SDK the C# tests are skipped, so there is nothing to build.
export default function buildHelper(): void {
  const sdks = spawnSync("dotnet", ["--list-sdks"], { encoding: "utf8" });
  if (sdks.error || sdks.status !== 0 || !sdks.stdout.split("\n").some((l) => Number.parseInt(l, 10) >= 8)) return;
  const project = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "glassbox-dotnet");
  const r = spawnSync("dotnet", ["build", "-c", "Release", "--verbosity", "quiet"], {
    cwd: project,
    encoding: "utf8",
    env: { ...process.env, DOTNET_NOLOGO: "1", DOTNET_CLI_TELEMETRY_OPTOUT: "1" },
  });
  if (r.error || r.status !== 0) throw new Error(`the C# reader could not be built:\n${r.error?.message ?? `${r.stdout}\n${r.stderr}`.trim()}`);
}
