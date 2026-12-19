// `glassbox map <repo> --claims <file>`: the generator end to end (docs/recommendation/map-file.md
// §2). Reads the crawl's .glassbox/facts.json and test-results.json and a claims file, holds the
// claims to them (claims.ts, verify.ts, assemble.ts), and writes .glassbox/map.yaml and, beside it,
// .glassbox/map-log.json: every claim dropped, kept stale or file added, with the rule it is about.
// When an input is missing or bad nothing is written and the command exits 2; when the claims put a
// file in two components, or the map doesn't fit map.schema.json, nothing is written and it exits 1.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stableJsonText } from "../crawl.ts";
import type { Facts } from "../crawl.ts";
import type { TestResults } from "../tests.ts";
import { writeAssembledMap } from "./assemble.ts";
import type { AssembledMap, MapHeader } from "./assemble.ts";
import { ClaimsError, readClaims, resolveClaims } from "./claims.ts";
import type { Claims, ClaimsLogEntry } from "./claims.ts";
import { holdTestsToCoverage } from "./verify.ts";

/** An input is missing or not what the command reads. Nothing is written; the command exits 2. */
export class MapInputError extends Error {
  readonly exitCode = 2;
  constructor(message: string) {
    super(message);
    this.name = "MapInputError";
  }
}

/** The shape of map-log.json. */
export interface MapLog {
  format: 1;
  /** The commit the map describes. */
  commit: string;
  /** What each action did, counted, so a reader sees at once whether anything was dropped. */
  counts: { dropped: number; kept: number; added: number };
  /** Every log entry, in the order the generator made them: claims (rules 1 to 3), coverage, then rule 5. */
  entries: ClaimsLogEntry[];
  /** `map --claude` only: calls between components that no connection covers, each with why. */
  uncoveredCalls?: { ref: string; from: string; to: string; fromComponent: string; toComponent: string; reason: string }[];
}

/** What `mapToFiles` wrote. */
export interface MapRun extends AssembledMap {
  file: string;
  logFile: string;
  text: string;
  mapLog: MapLog;
}

/** Reads `<repo>/.glassbox/<name>` as JSON, or throws a `MapInputError` saying what is wrong. */
function readInput(dir: string, name: string): unknown {
  const file = path.join(dir, name);
  if (!existsSync(file)) throw new MapInputError(`no ${name} in ${dir}: run \`glassbox crawl\` on the repo first`);
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new MapInputError(`${name} is not JSON: ${(e as Error).message}`);
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** `owner/name` from package.json's `repository` (a string, `github:owner/name`, a URL, or `{ url }`), else undefined. */
function repositoryName(repository: unknown): string | undefined {
  const raw = typeof repository === "string" ? repository : isObj(repository) && typeof repository.url === "string" ? repository.url : undefined;
  if (raw === undefined) return undefined;
  const short = /^(?:github:|gitlab:|bitbucket:)?([\w.-]+\/[\w.-]+)$/.exec(raw);
  if (short) return short[1];
  const url = /^(?:git\+)?(?:https?|ssh|git):\/\/(?:[^@/]+@)?[^/]+\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(raw) ?? /^git@[^:]+:([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(raw);
  return url?.[1];
}

/** The repo's name for the map: package.json's `repository` as `owner/name`, else its `name`, else the folder's name. */
export function repoName(repo: string): string {
  const pkgFile = path.join(repo, "package.json");
  if (existsSync(pkgFile)) {
    try {
      const pkg: unknown = JSON.parse(readFileSync(pkgFile, "utf8"));
      if (isObj(pkg)) {
        const fromRepository = repositoryName(pkg.repository);
        if (fromRepository) return fromRepository;
        if (typeof pkg.name === "string" && pkg.name !== "") return pkg.name;
      }
    } catch {
      // An unreadable package.json names nothing: fall back to the folder.
    }
  }
  return path.basename(path.resolve(repo));
}

/** map.yaml's header: the repo, the commit facts.json describes, and what made the map. */
export function mapHeader(repo: string, facts: Pick<Facts, "commit" | "crawler">, results: Pick<TestResults, "runner">, claims: Pick<Claims, "generator">): MapHeader {
  return {
    repo: repoName(repo),
    commit: facts.commit!,
    generator: {
      crawler: `glassbox ${facts.crawler.version} (${facts.crawler.roslyn !== undefined ? `roslyn ${facts.crawler.roslyn}` : `typescript ${facts.crawler.typescript}`}, ${results.runner.name} ${results.runner.version})`,
      model: claims.generator?.model || "unknown",
      prompt: claims.generator?.prompt || "unknown",
    },
  };
}

/** map-log.json's text for `log`: sorted keys, two-space JSON, `\n` line ends, no times. */
export function mapLogText(mapLog: MapLog): string {
  return stableJsonText(mapLog);
}

/**
 * Reads `<repo>/.glassbox/facts.json` and `test-results.json` and the claims file, and writes
 * `<repo>/.glassbox/map.yaml` and `map-log.json`. Throws a `MapInputError` (exit 2) when an input
 * is missing or bad, facts.json has no commit, or the two files are for different commits; an
 * `OwnershipError` (exit 1) when a file is in two components; and an `Error` when the map doesn't
 * fit map.schema.json. Whatever it throws, it writes nothing.
 */
export function mapToFiles(repo: string, claimsFile: string, uncoveredCalls?: MapLog["uncoveredCalls"]): MapRun {
  const dir = path.join(path.resolve(repo), ".glassbox");
  const facts = readInput(dir, "facts.json");
  const results = readInput(dir, "test-results.json");
  if (!isObj(facts) || facts.format !== 1 || !Array.isArray(facts.modules) || !Array.isArray(facts.declarations) || !isObj(facts.crawler)) {
    throw new MapInputError("facts.json is not the shape glassbox crawl writes (format 1)");
  }
  if (!isObj(results) || results.format !== 1 || !Array.isArray(results.tests) || !isObj(results.runner)) {
    throw new MapInputError("test-results.json is not the shape glassbox crawl writes (format 1)");
  }
  if (typeof facts.commit !== "string") throw new MapInputError("facts.json has no commit: the map describes a commit, so the repo must be in git");
  if (results.commit !== facts.commit) {
    throw new MapInputError(`test-results.json is for commit ${String(results.commit)}, facts.json for ${facts.commit}: run \`glassbox crawl\` again`);
  }
  if (!existsSync(claimsFile)) throw new MapInputError(`no claims file: ${claimsFile}`);
  let claims: Claims;
  try {
    claims = readClaims(claimsFile);
  } catch (e) {
    if (e instanceof ClaimsError) throw new MapInputError(e.message);
    throw e;
  }

  const f = facts as unknown as Facts;
  const r = results as unknown as TestResults;
  const verified = holdTestsToCoverage(resolveClaims(claims, f), r);
  const file = path.join(dir, "map.yaml");
  const assembled = writeAssembledMap(file, verified, f, r, mapHeader(repo, f, r, claims));
  const count = (action: ClaimsLogEntry["action"]): number => assembled.log.filter((l) => l.action === action).length;
  const mapLog: MapLog = { format: 1, commit: f.commit!, counts: { dropped: count("dropped"), kept: count("kept"), added: count("added") }, entries: assembled.log };
  if (uncoveredCalls) mapLog.uncoveredCalls = uncoveredCalls;
  const logFile = path.join(dir, "map-log.json");
  writeFileSync(logFile, mapLogText(mapLog));
  return { ...assembled, file, logFile, mapLog };
}
