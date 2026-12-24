// The .NET reader: picks it for a repo with a solution, and runs the Roslyn helper in
// packages/glassbox-dotnet (architecture note §1–2). The helper prints the files and declarations
// as one line of JSON; this turns them into the same facts the TypeScript reader gives.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { BoundaryExport, BoundaryFact, MemberFact, ThrowFact } from "./boundary.ts";
import type { CallFact, DeclarationFact, ImportUse } from "./calls.ts";
import { generatedByAttributes, inGeneratedFolder } from "./generated.ts";
import type { ExportFact, ModuleFact } from "./modules.ts";

/** The crawl can't go on for a reason the person can fix: `main` says it and exits with `exitCode`. */
export class CrawlInputError extends Error {
  readonly exitCode = 2;
}

const helperProject = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "glassbox-dotnet");
const MIN_SDK = 8;

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The solution or project a crawl of `repo` reads with the .NET reader, as an absolute path; null when
 * the TypeScript reader is to read it. `solution` is `--solution <path>`: it always picks the .NET reader.
 * Otherwise a `.sln` or `.slnx` at the top of the repo, or failing that a `.csproj`, does.
 */
export function pickDotnetEntry(repo: string, solution?: string): string | null {
  if (solution !== undefined) {
    const entry = [path.resolve(solution), path.resolve(repo, solution)].find((p) => existsSync(p) && statSync(p).isFile());
    if (!entry) throw new CrawlInputError(`glassbox: no such solution or project: ${solution}`);
    if (!/\.(sln|slnx|csproj)$/i.test(entry)) throw new CrawlInputError(`glassbox: --solution wants a .sln, .slnx or .csproj file: ${solution}`);
    return entry;
  }
  const top = readdirSync(repo, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort(compare);
  const solutions = top.filter((n) => /\.(sln|slnx)$/i.test(n));
  if (solutions.length > 1) {
    throw new CrawlInputError(`glassbox: more than one solution at the top of the repo (${solutions.join(", ")}): name one with --solution <path>`);
  }
  if (solutions.length === 1) return path.join(repo, solutions[0]!);
  const projects = top.filter((n) => /\.csproj$/i.test(n));
  if (projects.length > 1) {
    throw new CrawlInputError(`glassbox: more than one project at the top of the repo (${projects.join(", ")}): name one with --solution <path>`);
  }
  return projects.length === 1 ? path.join(repo, projects[0]!) : null;
}

const NEEDS_SDK = "glassbox: reading C# needs the .NET SDK (8 or later), and `dotnet` is not on PATH with one installed. Install it from https://dotnet.microsoft.com/download and run the crawl again.";

/** Throws a `CrawlInputError` that says the .NET SDK is needed, when `dotnet` is missing or has no SDK of 8 or later. */
export function requireDotnetSdk(): void {
  if (sdkChecked) return;
  const r = spawnSync("dotnet", ["--list-sdks"], { encoding: "utf8" });
  if (r.error || r.status !== 0) throw new CrawlInputError(NEEDS_SDK);
  const majors = r.stdout.split(/\r?\n/).map((l) => Number.parseInt(l.trim(), 10)).filter((n) => Number.isFinite(n));
  if (!majors.some((m) => m >= MIN_SDK)) throw new CrawlInputError(NEEDS_SDK);
  sdkChecked = true;
}

// A passed SDK check is kept for the process, and once the helper has been built by a run, later span reads skip the build step:
// a page that cites many files would otherwise pay `dotnet --list-sdks` and a build check for each one.
let sdkChecked = false;
let helperBuilt = false;

/** An HTTP endpoint of an ASP.NET project: a controller action or a minimal-API `Map{Get,Post,Put,Delete,Patch}`. */
export interface EndpointFact {
  kind: "route";
  /** `GET`, `POST`, `PUT`, `DELETE` or `PATCH`. */
  method: string;
  /** The route from `/`: the controller's route and the action's, or a minimal API's with its `MapGroup` prefixes. */
  path: string;
  /** The evidence ref of the method that handles it (of the method that registers it, or of its file, for a lambda). */
  handler: string;
}

interface HelperMember {
  name: string;
  kind: MemberFact["kind"];
  type: string | null;
  optional: boolean;
  signature: string;
  summary: string | null;
  line: number;
  ref: string | null;
  throws: ThrowFact[];
}

interface HelperExport {
  entry: string;
  name: string;
  kind: BoundaryExport["kind"];
  file: string;
  line: number;
  ref: string;
  summary: string | null;
  signature: string;
  extends: string[];
  implements: string[];
  members: HelperMember[];
  throws: ThrowFact[];
}

interface HelperOutput {
  roslyn: string;
  files: { file: string; lines: number; ref: string; generated?: true; types?: { name: string; kind: ExportFact["kind"]; line: number; ref: string }[] }[];
  declarations: DeclarationFact[];
  calls: CallFact[];
  imports: ImportUse[];
  entryPoints: EndpointFact[];
  boundary: { entries: string[]; exports: HelperExport[] };
}

/** What the C# reader found in a repo. */
export interface DotnetRead {
  roslyn: string;
  modules: ModuleFact[];
  declarations: DeclarationFact[];
  calls: CallFact[];
  /** The HTTP endpoints, sorted by path, method, handler. */
  entryPoints: EndpointFact[];
  /** The public types and members of the class libraries, with signatures, doc summaries and `throw`s. */
  boundary: BoundaryFact;
  /** The types each declaration uses (`file#Type` in the repo, `Namespace#Type` outside): what `clusters.ts` reads as imports. */
  uses: ImportUse[];
}

/** What the helper says about one C# file in the working copy now: its ref and lines, and each declaration's ref and span. */
export interface DotnetSpans {
  file: { lines: number; ref: string };
  declarations: DeclarationFact[];
}

const spansCache = new Map<string, { stamp: string; spans: DotnetSpans | undefined }>();

/**
 * Asks the Roslyn helper (`--spans`) about `file` (repo-relative) in `repo`'s working copy; undefined when
 * the file isn't there. The answer is kept while the file's size and modified time stay the same, so a
 * page that cites many methods of one file runs the helper once.
 */
export function readDotnetSpans(repo: string, file: string): DotnetSpans | undefined {
  const full = path.resolve(repo, file);
  if (!existsSync(full)) return undefined;
  const st = statSync(full);
  const stamp = `${st.size}:${st.mtimeMs}`;
  const key = full;
  const hit = spansCache.get(key);
  if (hit && hit.stamp === stamp) return hit.spans;

  requireDotnetSdk();
  const r = spawnSync("dotnet", ["run", "-c", "Release", ...(helperBuilt ? ["--no-build"] : []), "--project", helperProject, "--", "--spans", path.resolve(repo), file], {
    cwd: helperProject,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, DOTNET_NOLOGO: "1", DOTNET_CLI_TELEMETRY_OPTOUT: "1" },
  });
  const line = r.error ? undefined : r.stdout.split(/\r?\n/).filter((l) => l.startsWith("{")).pop();
  if (r.error || r.status !== 0 || line === undefined) {
    const detail = r.error ? r.error.message : `${r.stdout.trim()}\n${r.stderr.trim()}`.trim().split(/\r?\n/).slice(-10).join("\n");
    throw new Error(`the C# reader failed (exit ${r.status}):\n${detail}`);
  }
  helperBuilt = true;
  const out = JSON.parse(line) as HelperOutput;
  const f = out.files[0];
  const spans = f ? { file: { lines: f.lines, ref: f.ref }, declarations: out.declarations } : undefined;
  spansCache.set(key, { stamp, spans });
  return spans;
}

/** The error for a failed helper run: "the .NET SDK is needed" when no MSBuild was found, else its last output lines. */
export function helperFailure(status: number | null, stdout: string, stderr: string): Error {
  const all = `${stdout.trim()}\n${stderr.trim()}`.trim();
  if (/No instances of MSBuild/i.test(all)) return new CrawlInputError(NEEDS_SDK);
  return new Error(`the C# reader failed (exit ${status}):\n${all.split(/\r?\n/).slice(-25).join("\n")}`);
}

/** Runs the Roslyn helper over `entry` (a .sln, .slnx or .csproj) in `repo`. */
export function readDotnet(repo: string, entry: string): DotnetRead {
  requireDotnetSdk();
  // The semantic model needs what a restore writes (package assets; the implicit `using`s come from it), or calls
  // through `List<T>` and the like don't resolve. Best effort: a project that can't restore is read as far as it goes.
  spawnSync("dotnet", ["restore", entry, "--verbosity", "quiet"], { cwd: repo, encoding: "utf8", maxBuffer: 1024 * 1024 * 64, env: { ...process.env, DOTNET_NOLOGO: "1", DOTNET_CLI_TELEMETRY_OPTOUT: "1" } });
  // Run from the helper's folder, so that a global.json in the repo doesn't pick the SDK that builds it.
  const r = spawnSync(
    "dotnet",
    ["run", "-c", "Release", "--project", helperProject, "--", repo, entry],
    { cwd: helperProject, encoding: "utf8", maxBuffer: 1024 * 1024 * 1024, env: { ...process.env, DOTNET_NOLOGO: "1", DOTNET_CLI_TELEMETRY_OPTOUT: "1" } },
  );
  if (r.error) throw new CrawlInputError(NEEDS_SDK);
  // The JSON is the last line; a build prints its own lines before it.
  const line = r.stdout.split(/\r?\n/).filter((l) => l.startsWith("{")).pop();
  if (r.status !== 0 || line === undefined) {
    // A failed build lists its errors on stdout; a failed run says why on stderr.
    throw helperFailure(r.status, r.stdout, r.stderr);
  }
  const out = JSON.parse(line) as HelperOutput;

  const byAttributes = generatedByAttributes(repo, out.files.map((f) => f.file));
  const modules: ModuleFact[] = out.files
    .map((f) => {
      const generated = f.generated === true || inGeneratedFolder(f.file) || byAttributes(f.file);
      return {
        file: f.file,
        ref: f.ref,
        lines: f.lines,
        ...(generated ? { generated: true as const } : {}),
        imports: [],
        // The types the file declares: what lets a citation of a type with no method bodies resolve to something real.
        exports: (f.types ?? []).map((t) => ({
          name: t.name,
          kind: t.kind,
          typeOnly: false,
          file: f.file,
          line: t.line,
          reExported: false,
          external: false,
          ref: t.ref,
        })),
      };
    })
    .sort((a, b) => compare(a.file, b.file));
  const declarations = out.declarations.slice().sort((a, b) => compare(a.key, b.key) || a.line - b.line);
  const calls = out.calls
    .slice()
    .sort((a, b) => compare(a.from, b.from) || compare(a.to, b.to) || compare(a.file, b.file) || a.line - b.line || compare(a.kind, b.kind));
  const uses = out.imports.slice().sort((a, b) => compare(a.from, b.from) || compare(a.name, b.name));
  const entryPoints = out.entryPoints
    .map((e) => ({ kind: e.kind, method: e.method, path: e.path, handler: e.handler }))
    .sort((a, b) => compare(a.path, b.path) || compare(a.method, b.method) || compare(a.handler, b.handler));
  const exports: BoundaryExport[] = out.boundary.exports
    .map((e) => ({
      entry: e.entry,
      name: e.name,
      kind: e.kind,
      file: e.file,
      line: e.line,
      ref: e.ref,
      summary: e.summary,
      tags: [],
      signature: e.signature,
      ...(e.extends.length > 0 ? { extends: e.extends } : {}),
      ...(e.implements.length > 0 ? { implements: e.implements } : {}),
      members: e.members.map((m) => ({
        name: m.name,
        kind: m.kind,
        type: m.type,
        optional: m.optional,
        signature: m.signature,
        summary: m.summary,
        line: m.line,
        ref: m.ref,
        throws: m.throws,
      })),
      throws: e.throws,
      schemaImports: [],
    }))
    .sort((a, b) => compare(a.entry, b.entry) || compare(a.name, b.name) || a.line - b.line);
  const boundary: BoundaryFact = { entries: out.boundary.entries.slice().sort(compare), exports };
  return { roslyn: out.roslyn, modules, declarations, calls, entryPoints, boundary, uses };
}
