// Holds Claude's test links to the facts (docs/recommendation/map-file.md §2, Behaviour status):
// each cited test becomes its test-results.json id, each cited `describe` group a `<file>::<group> › *`
// ref expanded to its tests; a behaviour that cites tests but no code gets the component's code its
// tests ran, marked from coverage; a link whose tests never ran the behaviour's code is dropped and
// logged; a behaviour left with no evidence is dropped; and each behaviour's status is worked out
// from the tests it keeps.
import type { TestResult, TestResults } from "../tests.ts";
import type { ClaimsLogEntry, ResolvedBehaviour, ResolvedClaims, TestCite } from "./claims.ts";
import type { BehaviourStatus, EvidenceRef, MapBehaviour, MapComponent, TestRef } from "./map.ts";

/** The resolved claims with every behaviour's tests held to coverage and its status worked out. */
export interface VerifiedClaims extends Omit<ResolvedClaims, "components"> {
  components: MapComponent[];
  /** For each test kept in some behaviour's `verified_by` (itself or through its group): the ids of the behaviours it verifies, sorted. */
  verifies: Map<string, string[]>;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const HASHED = /^(.*)@([0-9a-f]{6})$/;

/** A ref's `path#symbol` (or `path#*`), without its `@hash`. */
const keyOf = (ref: string): string => HASHED.exec(ref)?.[1] ?? ref;

/**
 * Whether the covered ref `cover` is code one of `keys` cites: the same symbol, a member of a cited
 * class (`Box` holds `Box.size`), or anything in a cited file (`path#*`). Hashes are not compared:
 * a stale ref still names the code the test ran.
 */
function within(keys: readonly string[], cover: string): boolean {
  const c = keyOf(cover);
  return keys.some((k) => (k.endsWith("#*") ? c.startsWith(k.slice(0, -1)) : c === k || c.startsWith(`${k}.`)));
}

/** The ref a citation is written as in `verified_by`: the test's id, or `<file>::<group> › *`. */
const citedRef = (cite: TestCite): TestRef => (cite.group !== undefined ? `${cite.file}::${cite.group} › *` : `${cite.file}::${cite.test}`);

/** One test link: the ref `verified_by` holds, and the tests it stands for. */
interface Link {
  ref: TestRef;
  tests: TestResult[];
}

/** The status the §2 table gives a behaviour verified by `tests`. */
export function behaviourStatus(tests: readonly Pick<TestResult, "status">[]): BehaviourStatus {
  if (tests.length === 0) return "unverified";
  if (tests.some((t) => t.status === "failed")) return "failing";
  if (tests.every((t) => t.status === "skipped")) return "skipped";
  return "verified";
}

/**
 * Holds every behaviour's test citations to test-results.json:
 *
 * - A cited test is found by its id, `<file>::<test>` (a `#n` the claims give is kept); a cited group
 *   is written `<file>::<group> › *` and stands for every test in that file whose name starts
 *   `<group> › `. A citation that names no test is dropped and logged (rule 3).
 * - A behaviour with no evidence gets the component's `code` its cited tests ran, from their
 *   `covers`, each marked in `fromCoverage`. One still with none is dropped and logged (rule 2).
 * - A link stays in `verified_by` only if a test in it that ran touches the behaviour's evidence;
 *   otherwise it is dropped and logged (`coverage`). Skipped tests ran nothing, so they are kept
 *   without the check. A kept group counts only its tests that touch the evidence, and its skipped ones.
 * - `status` follows the §2 table over the tests kept.
 */
export function holdTestsToCoverage(resolved: ResolvedClaims, results: Pick<TestResults, "tests">): VerifiedClaims {
  const byId = new Map(results.tests.map((t): [string, TestResult] => [t.id, t]));
  const log: ClaimsLogEntry[] = [...resolved.log];
  const verifies = new Map<string, Set<string>>();

  /** The behaviour's citations as links, each once, logging the ones that name no test. */
  const linksOf = (b: ResolvedBehaviour): Link[] => {
    const links: Link[] = [];
    for (const cite of b.tests) {
      const ref = citedRef(cite);
      if (links.some((l) => l.ref === ref)) continue;
      if (cite.group !== undefined) {
        const prefix = `${cite.group} › `;
        const tests = results.tests.filter((t) => t.file === cite.file && (t.name.startsWith(prefix) || t.name.startsWith(`${cite.group}(`)));
        if (tests.length > 0) links.push({ ref, tests });
        else log.push({ rule: 3, action: "dropped", what: "test", at: b.id, ref, note: `no test in test-results.json is in the group ${cite.group} of ${cite.file}` });
      } else {
        const test = byId.get(ref);
        if (test) links.push({ ref, tests: [test] });
        else log.push({ rule: 3, action: "dropped", what: "test", at: b.id, ref, note: "no test with this id in test-results.json" });
      }
    }
    return links;
  };

  const components = resolved.components.map((c): MapComponent => {
    const codeKeys = c.code.map(keyOf);
    const behaviours: MapBehaviour[] = [];
    for (const b of c.behaviours) {
      const links = linksOf(b);
      let evidence: EvidenceRef[] = [...b.evidence];
      let fromCoverage: EvidenceRef[] | undefined;
      if (evidence.length === 0) {
        const covered = new Set(links.flatMap((l) => l.tests.flatMap((t) => t.covers)).filter((r) => within(codeKeys, r)));
        evidence = [...covered].sort(compare);
        if (evidence.length > 0) fromCoverage = [...evidence];
      }
      if (evidence.length === 0) {
        const why = links.length === 0 ? "cites no code that resolves and no test that ran" : "cites no code that resolves, and its tests ran none of the component's code";
        log.push({ rule: 2, action: "dropped", what: "behaviour", at: b.id, note: `"${b.text}" ${why}` });
        continue;
      }

      const keys = evidence.map(keyOf);
      const kept: Link[] = [];
      for (const link of links) {
        const ran = link.tests.filter((t) => t.status !== "skipped");
        const touching = ran.filter((t) => t.covers.some((r) => within(keys, r)));
        if (ran.length > 0 && touching.length === 0) {
          const n = ran.length;
          const who = link.tests.length === 1 ? "the test" : `the group's ${n} test${n === 1 ? "" : "s"} that ran`;
          log.push({ rule: "coverage", action: "dropped", what: "test", at: b.id, ref: link.ref, note: `${who} ran none of the behaviour's evidence` });
          continue;
        }
        kept.push({ ref: link.ref, tests: [...touching, ...link.tests.filter((t) => t.status === "skipped")] });
      }

      const tests = new Map(kept.flatMap((l) => l.tests).map((t): [string, TestResult] => [t.id, t]));
      for (const id of tests.keys()) verifies.set(id, (verifies.get(id) ?? new Set<string>()).add(b.id));
      const behaviour: MapBehaviour = { id: b.id, text: b.text, evidence, verified_by: kept.map((l) => l.ref), status: behaviourStatus([...tests.values()]) };
      if (fromCoverage) behaviour.fromCoverage = fromCoverage;
      behaviours.push(behaviour);
    }
    return { id: c.id, name: c.name, summary: c.summary, code: [...c.code], inputs: c.inputs, outputs: c.outputs, behaviours };
  });

  return {
    generator: { ...resolved.generator },
    components,
    connections: resolved.connections,
    unassigned: resolved.unassigned,
    unlinkedTests: resolved.unlinkedTests,
    gaps: resolved.gaps,
    log,
    verifies: new Map([...verifies].sort(([a], [b]) => compare(a, b)).map(([id, set]): [string, string[]] => [id, [...set].sort(compare)])),
  };
}
