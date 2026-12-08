// `glassbox crawl <repo>`: reads a TypeScript repo and writes its facts to .glassbox/facts.json.
// Facts only, no names or descriptions, and the same commit always gives the same file.
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Project, ts } from "ts-morph";
import { readBoundary } from "./boundary.ts";
import type { BoundaryFact } from "./boundary.ts";
import { readCalls } from "./calls.ts";
import type { CallFact, DeclarationFact } from "./calls.ts";
import { readClusters } from "./clusters.ts";
import type { ClusterFact } from "./clusters.ts";
import { relativeTo } from "./files.ts";
import { headCommit } from "./git.ts";
import { readModules } from "./modules.ts";
import type { DiagnosticFact, ModuleFact } from "./modules.ts";
import { version } from "./version.ts";

/** The shape of facts.json. Bump `format` when it changes in a way readers must know about. */
export interface Facts {
  format: 1;
  /** The commit checked out in the repo, or null outside git. */
  commit: string | null;
  crawler: { name: "glassbox"; version: string; typescript: string };
  /** Every non-test source file, sorted by path. */
  modules: ModuleFact[];
  /** Type errors in those files. The crawl carries on past them. */
  diagnostics: DiagnosticFact[];
  /** Every module-level function, function const and class member in those files, sorted by key. */
  declarations: DeclarationFact[];
  /** Every call, `new`, getter read and function reference in those files, with loose edges marked. */
  calls: CallFact[];
  /** The public exports of the entry modules, with their signatures, docs and `throw`s. */
  boundary: BoundaryFact;
  /** Proposed groups of declarations, from the call graph and shared imports: each declaration is in exactly one. */
  clusters: ClusterFact[];
}

function loadProject(repo: string): Project {
  const tsconfig = path.join(repo, "tsconfig.json");
  if (existsSync(tsconfig)) return new Project({ tsConfigFilePath: tsconfig });
  // No tsconfig: take every TypeScript file, as a bundler-style ES module project would.
  const project = new Project({
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      allowImportingTsExtensions: true,
      noEmit: true,
      strict: true,
    },
  });
  const root = repo.split(path.sep).join("/");
  project.addSourceFilesAtPaths([
    `${root}/**/*.{ts,tsx,mts,cts}`,
    `!${root}/**/node_modules/**`,
    `!${root}/**/dist/**`,
    `!${root}/.glassbox/**`,
  ]);
  return project;
}

/** Reads the repo at `repoDir` and returns its facts. */
export function crawl(repoDir: string): Facts {
  const repo = realpathSync(path.resolve(repoDir));
  const project = loadProject(repo);
  const program = project.getProgram().compilerObject;
  const { modules, diagnostics } = readModules(program, repo);
  const listed = new Set(modules.map((m) => m.file));
  const sources = project.getSourceFiles().filter((sf) => {
    const rel = relativeTo(repo, sf.getFilePath());
    return rel !== null && listed.has(rel);
  });
  const { declarations, calls, uses } = readCalls(sources, repo, listed);
  return {
    format: 1,
    commit: headCommit(repo),
    crawler: { name: "glassbox", version, typescript: ts.version },
    modules,
    diagnostics,
    declarations,
    calls,
    boundary: readBoundary(project, repo, listed),
    clusters: readClusters(declarations, calls, uses),
  };
}

/** facts.json's text: two-space JSON with a final newline, the same on every OS. */
export function factsText(facts: Facts): string {
  return JSON.stringify(facts, null, 2) + "\n";
}

/** Crawls the repo and writes `<repo>/.glassbox/facts.json`. Returns the facts and the file written. */
export function crawlToFile(repoDir: string): { facts: Facts; file: string } {
  const facts = crawl(repoDir);
  const dir = path.join(path.resolve(repoDir), ".glassbox");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "facts.json");
  writeFileSync(file, factsText(facts));
  return { facts, file };
}
