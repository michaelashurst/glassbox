// Puts the map together from the verified claims, the crawler's facts and the test run
// (docs/recommendation/map-file.md §2): the tests list (every test with its status, covers and the
// behaviours it verifies), the gaps the generator works out (rule 4, and code no test ran) next to
// the claims' stale-evidence and open-question gaps, and file ownership (rule 5): every non-test
// source file is in exactly one component's code or in `unassigned`. A file the claims leave out is
// put in `unassigned` and logged; a file in two components stops the map (exit code 1).
import type { Facts } from "../crawl.ts";
import type { TestResult, TestResults } from "../tests.ts";
import type { ClaimsLogEntry, TestCite } from "./claims.ts";
import { writeMap } from "./map.ts";
import type { GlassboxMap, MapGap, MapTest, MapUnassigned } from "./map.ts";
import type { VerifiedClaims } from "./verify.ts";

/** A file is in more than one component's code (rule 5). Nothing is written; the command exits `exitCode`. */
export class OwnershipError extends Error {
  readonly exitCode = 1;
  /** Each file in two or more components, with those components' ids, sorted. */
  readonly files: { file: string; components: string[] }[];
  constructor(files: { file: string; components: string[] }[]) {
    super(`a file is in more than one component (map-file.md §2, rule 5):\n${files.map((f) => `${f.file} is in ${f.components.join(", ")}`).join("\n")}`);
    this.name = "OwnershipError";
    this.files = files;
  }
}

/** What the map says about where it came from: the repo, the commit and the generator. */
export type MapHeader = Pick<GlassboxMap, "repo" | "commit" | "generator">;

export interface AssembledMap {
  map: GlassboxMap;
  /** The verified claims' log, then a rule 5 entry for each unassigned file dropped or added. */
  log: ClaimsLogEntry[];
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The file a ref or citation names: what comes before `#`. */
const fileOf = (ref: string): string => ref.slice(0, ref.indexOf("#") === -1 ? ref.length : ref.indexOf("#"));

/** Whether `cite`, one of the claims' unlinked tests, names `test`: by its id, or as one of its group. */
const names = (cite: TestCite, test: TestResult): boolean =>
  cite.group !== undefined ? test.file === cite.file && test.name.startsWith(`${cite.group} › `) : test.id === `${cite.file}::${cite.test}`;

/**
 * The map from the verified claims, the facts and the test results:
 *
 * - `tests`: every test in the results, with its status and covers, and `verifies` the behaviours
 *   that kept it in their `verified_by`.
 * - `gaps`: the claims' `stale-evidence` and `open-question` gaps, an `unverified-behaviour` gap for
 *   each behaviour no test verifies, a `test-verifies-nothing-stated` gap for each test that
 *   verifies none, and an `uncovered-code` gap for each declaration in facts.json no test ran.
 * - `unassigned`: the claims' unassigned files, less those a component's code holds, those that are
 *   not a non-test module in facts.json, and repeats (each dropped and logged), plus every module
 *   no component holds and the claims left out (each added and logged).
 *
 * A component holds a file when any ref in its `code` names it. Throws an `OwnershipError` when a
 * file is in two or more components.
 */
export function assembleMap(verified: VerifiedClaims, facts: Pick<Facts, "modules" | "declarations">, results: Pick<TestResults, "tests">, header: MapHeader): AssembledMap {
  const log: ClaimsLogEntry[] = [...verified.log];

  // Rule 5: who holds each file.
  const owners = new Map<string, Set<string>>();
  for (const c of verified.components) for (const ref of c.code) owners.set(fileOf(ref), (owners.get(fileOf(ref)) ?? new Set<string>()).add(c.id));
  const shared = [...owners]
    .filter(([, ids]) => ids.size > 1)
    .map(([file, ids]) => ({ file, components: [...ids].sort(compare) }))
    .sort((a, b) => compare(a.file, b.file));
  if (shared.length > 0) throw new OwnershipError(shared);

  const modules = new Set(facts.modules.map((m) => m.file));
  const unassigned: MapUnassigned[] = [];
  for (const u of verified.unassigned) {
    const drop = (note: string): void => void log.push({ rule: 5, action: "dropped", what: "file", at: "unassigned", ref: u.file, note });
    const owner = owners.get(u.file);
    if (owner) drop(`it is in the component ${[...owner][0]}`);
    else if (!modules.has(u.file)) drop("it is not a non-test source file in facts.json");
    else if (unassigned.some((x) => x.file === u.file)) drop("it is listed as unassigned more than once");
    else unassigned.push({ file: u.file, why: u.why });
  }
  for (const file of [...modules].sort(compare)) {
    if (owners.has(file) || unassigned.some((u) => u.file === file)) continue;
    const why = "No component's code cites this file, and the claims don't list it as unassigned.";
    unassigned.push({ file, why });
    log.push({ rule: 5, action: "added", what: "file", at: "unassigned", ref: file, note: "the claims leave it out" });
  }

  const tests: MapTest[] = results.tests.map((t) => ({
    id: t.id,
    file: t.file,
    name: t.name,
    status: t.status,
    verifies: [...(verified.verifies.get(t.id) ?? [])],
    covers: [...t.covers],
    ...(t.coverage === "per-class" ? { coverage: "per-class" as const } : {}),
  }));

  const gaps: MapGap[] = [...verified.gaps.map((g) => ({ ...g }))];
  for (const c of verified.components) {
    for (const b of c.behaviours) {
      if (b.verified_by.length === 0) gaps.push({ kind: "unverified-behaviour", ref: b.id, note: "No test verifies this behaviour: it is read from the code only." });
    }
  }
  for (const t of results.tests) {
    if ((verified.verifies.get(t.id) ?? []).length > 0) continue;
    const listed = verified.unlinkedTests.some((cite) => names(cite, t));
    const note = listed ? "The claims list this test as checking no behaviour the map states." : "No behaviour in the map is verified by this test.";
    gaps.push({ kind: "test-verifies-nothing-stated", ref: t.id, note });
  }
  const ran = new Set(results.tests.flatMap((t) => t.covers));
  for (const d of facts.declarations) {
    if (!ran.has(d.ref)) gaps.push({ kind: "uncovered-code", ref: d.ref, note: "No test ran this code." });
  }

  return {
    map: {
      glassbox: 1,
      repo: header.repo,
      commit: header.commit,
      generator: { ...header.generator },
      components: verified.components,
      connections: verified.connections,
      tests,
      unassigned,
      gaps,
    },
    log,
  };
}

/**
 * Assembles the map and writes it to `file`, after checking it against map.schema.json. When a
 * file is in two components (`OwnershipError`) or the map doesn't fit the schema, it throws and
 * writes nothing.
 */
export function writeAssembledMap(
  file: string,
  verified: VerifiedClaims,
  facts: Pick<Facts, "modules" | "declarations">,
  results: Pick<TestResults, "tests">,
  header: MapHeader,
): AssembledMap & { text: string } {
  const assembled = assembleMap(verified, facts, results, header);
  return { ...assembled, text: writeMap(file, assembled.map) };
}
