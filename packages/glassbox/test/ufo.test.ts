// glassbox crawl on unjs/ufo at f06c800, checked against the crawler trial's output
// (modules.json, call-graph.json, boundary.json), then glassbox map with the Claude trial's output.json.
// It needs the gitignored clone in .trial/ufo at the top of this repo, and is skipped without it:
//   git clone https://github.com/unjs/ufo .trial/ufo && git -C .trial/ufo checkout f06c800
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { crawlToFile } from "../src/crawl.ts";
import type { CrawlTiming, Facts } from "../src/crawl.ts";
import { main } from "../src/main.ts";
import type { Claims } from "../src/map/claims.ts";
import type { MapLog } from "../src/map/command.ts";
import { parseMapText, validateMap } from "../src/map/map.ts";
import type { GlassboxMap } from "../src/map/map.ts";
import type { ImportedName } from "../src/modules.ts";
import { findVitest, testsFromReport, testsToFile } from "../src/tests.ts";
import type { TestResults } from "../src/tests.ts";
import { readCitedCode } from "../src/view/code.ts";
import { citedRefs } from "../src/view/server.ts";
import { layout } from "../viewer/lib/layout.js";
import { behaviourHref, behaviourModel, connectionGroups, gapSections, panelModel, parseRoute, testModel } from "../viewer/lib/model.js";

const top = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const ufo = path.join(top, ".trial", "ufo");
const trialDir = path.join(top, "docs", "research", "map-approach", "crawler-trial");
const COMMIT = "f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6";
const readTrial = (name: string) => JSON.parse(readFileSync(path.join(trialDir, name), "utf8"));

interface TrialModule {
  file: string;
  lines: number;
  imports: { kind: string; specifier: string; resolved: string | null; external: boolean; names: string[]; typeOnly: boolean; at: string }[];
  exports: { name: string; kind: string; declaredAt: string | null; reExported: boolean }[];
}
interface TrialEdge {
  from: string;
  to: string;
  kind: string;
  at: string;
}
interface TrialParam {
  name: string;
  declared: string | null;
  type: string;
  optional: boolean;
  rest: boolean;
  default: string | null;
}
interface TrialSignature {
  deprecated?: true;
  params: TrialParam[];
  returns: { declared: string | null; type: string };
  typeParameters: string[];
}
interface TrialExport {
  name: string;
  declaredAt: string;
  summary: string | null;
  tags: string[];
  kind: string;
  signatures?: TrialSignature[];
  constructor?: TrialSignature[];
  members?: { name: string; kind: string; type: string | null }[];
  written?: string | null;
  properties?: { name: string; type: string; optional: boolean }[];
  throws?: { what: string; at: string }[];
}

// The trial wrote names as local names, "* as ns" for a namespace and "*" for `export *`.
const trialName = (n: ImportedName): string => (n.name === "*" ? (n.as ? `* as ${n.as}` : "*") : (n.as ?? n.name));
const isInternal = (to: string): boolean => !to.startsWith("lib:") && !to.startsWith("unresolved:");

describe.skipIf(!existsSync(path.join(ufo, "package.json")))("glassbox crawl on unjs/ufo", () => {
  let facts: Facts;
  let firstText: string;
  // Crawled here, not in the describe body, so a missing clone skips the suite instead of failing it.
  beforeAll(() => {
    const { facts: got, file } = crawlToFile(ufo);
    facts = got;
    firstText = readFileSync(file, "utf8");
  });

  it("is at the trial's commit", () => {
    expect(facts.commit).toBe(COMMIT);
  });

  it("writes a byte-identical facts.json on a second crawl, and its hash to crawl-timing.json", () => {
    const { file, timing } = crawlToFile(ufo);
    expect(readFileSync(file, "utf8")).toBe(firstText);
    expect(timing.factsSha256).toBe(createHash("sha256").update(firstText).digest("hex"));
  });

  describe("modules", () => {
    const trial: TrialModule[] = readTrial("modules.json").files.filter((m: TrialModule) => m.file.startsWith("src/"));

    it("lists the same source files as the trial, and no tests", () => {
      expect(facts.modules.map((m) => m.file)).toEqual(trial.map((m) => m.file));
    });

    it("finds the trial's imports and exports in every file", () => {
      for (const want of trial) {
        const got = facts.modules.find((m) => m.file === want.file)!;
        expect(got.lines, want.file).toBe(want.lines);
        expect(
          got.imports.map((i) => ({
            kind: i.kind,
            specifier: i.specifier,
            resolved: i.resolved,
            external: i.external,
            names: i.names.map(trialName),
            typeOnly: i.typeOnly,
            at: `${want.file}:${i.line}`,
          })),
          want.file,
        ).toEqual(want.imports);
        expect(
          got.exports.map((e) => ({
            name: e.name,
            kind: e.kind,
            declaredAt: e.file === null ? null : `${e.file}:${e.line}`,
            reExported: e.reExported,
          })),
          want.file,
        ).toEqual(want.exports);
      }
    });

    it("resolves the 60 public exports of src/index.ts through export *", () => {
      const index = facts.modules.find((m) => m.file === "src/index.ts")!;
      expect(index.exports).toHaveLength(60);
      expect(index.exports.every((e) => e.reExported && e.file !== null && e.line !== null)).toBe(true);
    });
  });

  describe("call graph", () => {
    const trial: { nodes: { key: string; lines: [number, number]; exported: boolean }[]; edges: TrialEdge[] } = readTrial("call-graph.json");

    it("finds the trial's 71 declarations, at the same lines", () => {
      expect(facts.declarations).toHaveLength(71);
      expect(facts.declarations.map((d) => [d.key, d.line, d.endLine, d.exported])).toEqual(
        trial.nodes.map((n) => [n.key, n.lines[0], n.lines[1], n.exported]),
      );
    });

    it("has the trial's counts: 277 edges, 133 between ufo's own declarations, 135 into libraries, 9 unresolved", () => {
      const internal = facts.calls.filter((c) => isInternal(c.to));
      expect(facts.calls).toHaveLength(277);
      expect(internal).toHaveLength(133);
      expect(new Set(internal.map((c) => `${c.from}>${c.to}`)).size).toBe(107);
      expect(facts.calls.filter((c) => c.to.startsWith("lib:"))).toHaveLength(135);
      expect(facts.calls.filter((c) => c.to.startsWith("unresolved:"))).toHaveLength(9);
      const byKind = (k: string) => internal.filter((c) => c.kind === k).length;
      expect([byKind("call"), byKind("new"), byKind("getter"), byKind("reference")]).toEqual([122, 1, 10, 0]);
    });

    it("marks the 9 unresolved edges and the trial's 11 edges to callbacks or aliased library functions as loose", () => {
      const loose = facts.calls.filter((c) => c.loose);
      expect(loose).toHaveLength(20);
      expect([...new Set(loose.filter((c) => isInternal(c.to)).map((c) => c.to))].sort()).toEqual([
        "src/punycode.ts#e",
        "src/punycode.ts#r",
        "src/punycode.ts#t<Parameter:31>",
        "src/utils.ts#predicate<Parameter:368>",
      ]);
    });

    it("gives every declaration an evidence ref, and cites every edge that has a repo callee by it", () => {
      const refs = new Set(facts.declarations.map((d) => d.ref));
      expect(facts.declarations.every((d) => /^[^@]+@[0-9a-f]{6}$/.test(d.ref) && d.ref.startsWith(`${d.key}@`))).toBe(true);
      expect(facts.calls.filter((c) => c.toRef !== null).every((c) => refs.has(c.toRef!) || c.toRef!.startsWith(`${c.to}@`))).toBe(true);
      expect(facts.calls.filter((c) => !c.loose && isInternal(c.to)).every((c) => c.toRef !== null)).toBe(true);
      expect(facts.calls.every((c) => refs.has(c.fromRef) || c.fromRef.startsWith(`${c.file}#*@`))).toBe(true);
    });

    it("finds the trial's edges, at the same call sites", () => {
      // The trial cited a getter read at the start of `obj.prop`; glassbox cites `prop`'s own line.
      const edge = (from: string, to: string, kind: string, line: number) => `${from} ${to} ${kind}${kind === "getter" ? "" : ` :${line}`}`;
      const got = facts.calls.map((c) => edge(c.from, c.to, c.kind, c.line)).sort();
      const want = trial.edges.map((e) => edge(e.from, e.to, e.kind, Number(e.at.split(":").at(-1)))).sort();
      expect(got).toEqual(want);
    });
  });

  describe("public boundary", () => {
    const trial: { exports: TrialExport[] } = readTrial("boundary.json");
    const params = (s: TrialSignature) => ({ ...(s.deprecated ? { deprecated: true } : {}), params: s.params, returns: s.returns, typeParameters: s.typeParameters });

    it("takes src/index.ts as the entry and finds its 60 exports", () => {
      expect(facts.boundary.entries).toEqual(["src/index.ts"]);
      expect(facts.boundary.exports.map((e) => e.name)).toEqual(trial.exports.map((e) => e.name));
    });

    it("reads the trial's signatures, docs and throws for every export", () => {
      for (const want of trial.exports) {
        const got = facts.boundary.exports.find((e) => e.name === want.name)!;
        expect(`${got.file}:${got.line}`, want.name).toBe(want.declaredAt);
        expect(got.summary, want.name).toBe(want.summary?.trim() || null);
        expect(got.tags.map((t) => t.name), want.name).toEqual(want.tags);
        if (want.signatures) expect(got.signatures?.map(params), want.name).toEqual(want.signatures.map(params));
        if (want.constructor && Array.isArray(want.constructor)) {
          expect(got.constructors?.map(params), want.name).toEqual(want.constructor.map(params));
          expect(got.members?.map((m) => [m.name, m.type]), want.name).toEqual(want.members!.map((m) => [m.name, m.type]));
        }
        if (want.written !== undefined && want.written !== null) expect(got.written, want.name).toBe(want.written);
        for (const p of want.properties ?? []) {
          expect(got.members, want.name).toContainEqual({ name: p.name, kind: "property", type: p.type, optional: p.optional });
        }
        expect(
          got.throws.map((t) => `${t.what} ${got.file}:${t.line}`),
          want.name,
        ).toEqual((want.throws ?? []).map((t) => `${t.what} ${t.at}`));
      }
    });

    it("finds no runtime-schema imports, as the trial didn't", () => {
      expect(facts.boundary.exports.every((e) => e.schemaImports.length === 0)).toBe(true);
    });
  });

  // Runs the Vitest the crawl finds from ufo: its own after `pnpm install` in .trial/ufo, else this workspace's.
  describe.skipIf("reason" in findVitest(ufo))("test results", () => {
    let results: TestResults;
    let unplaced: string[];
    let resultsText: string;
    beforeAll(() => {
      const run = testsToFile(ufo, facts.declarations);
      if (!run.results) throw new Error(run.reason);
      results = run.results;
      unplaced = run.unplaced;
      resultsText = readFileSync(run.file!, "utf8");
    }, 300_000);

    it("writes a byte-identical test-results.json on a second crawl, and the test run's time to crawl-timing.json", () => {
      const again = crawlToFile(ufo);
      expect(readFileSync(again.file, "utf8")).toBe(firstText);
      const run = testsToFile(ufo, again.facts.declarations);
      if (!run.results) throw new Error(run.reason);
      expect(readFileSync(run.file!, "utf8")).toBe(resultsText);
      const timing: CrawlTiming = JSON.parse(readFileSync(again.timingFile, "utf8"));
      expect(timing.tests).toEqual({ vitest: run.results.runner.version, ...run.times });
      expect(timing.tests!.run).toBeGreaterThan(0);
    }, 300_000);

    it("lists ufo's 489 tests with the statuses in the trial's Vitest JSON report", () => {
      const report: { testResults: { name: string; assertionResults: { ancestorTitles: string[]; title: string; status: string }[] }[] } =
        readTrial("vitest-results.json");
      const want = testsFromReport(report, ufo);
      expect(results.commit).toBe(COMMIT);
      expect(results.runner.name).toBe("vitest");
      expect(results.tests).toHaveLength(489);
      expect(results.tests.map((t) => [t.id, t.status])).toEqual(want.map((t) => [t.id, t.status]));
    });

    it("gives the 2 repeated full names #2 ids", () => {
      // Compared with `file::name`, not matched on `#n`: a resolveURL case's own name ends in `#123`.
      const repeated = results.tests.filter((t) => t.id !== `${t.file}::${t.name}`).map((t) => t.id);
      expect(repeated).toEqual([
        "test/query.test.ts::withQuery › /?test with {}#2",
        "test/utilities.test.ts::stringifyParsedURL › [object Object]#2",
      ]);
    });

    it("covers 69 of the 71 declarations, all but punycode's s and createURL, as in the trial", () => {
      const covered = new Set(results.tests.flatMap((t) => t.covers));
      const refs = new Set(facts.declarations.map((d) => d.ref));
      expect([...covered].every((r) => refs.has(r))).toBe(true);
      expect(covered.size).toBe(69);
      expect(facts.declarations.filter((d) => !covered.has(d.ref)).map((d) => d.key)).toEqual(readTrial("checks.json").perTestCoverage.declarationsNeverRun);
      expect(facts.declarations.filter((d) => !covered.has(d.ref)).map((d) => d.key)).toEqual(["src/punycode.ts#s", "src/url.ts#createURL"]);
    });

    it("gives withBase › \"/\" + \"/\" exactly isEmptyURL and withBase", () => {
      const ref = (key: string) => facts.declarations.find((d) => d.key === key)!.ref;
      const test = results.tests.find((t) => t.id === 'test/base.test.ts::withBase › "/" + "/"')!;
      expect(test.covers).toEqual([ref("src/utils.ts#isEmptyURL"), ref("src/utils.ts#withBase")].sort());
    });

    it("places every anonymous function a test ran in a declaration, through the source maps", () => {
      // The trial's per-test records had "(anonymous)" entries it couldn't place; none is left.
      expect(unplaced.filter((u) => u.endsWith(" (anonymous)"))).toEqual([]);
    });

    it("gives $URL › constructor errors › null throw only $URL's declarations, its constructor among them", () => {
      // The trial's "(anonymous)" here was Vite's export getter for $URL: it is dropped, not counted.
      const test = results.tests.find((t) => t.id === "test/url.test.ts::$URL › constructor errors › null throw")!;
      const ref = (key: string) => facts.declarations.find((d) => d.key === key)!.ref;
      expect(test.covers).toContain(ref("src/url.ts#$URL.constructor"));
      expect(test.covers.every((r) => r.startsWith("src/url.ts#$URL."))).toBe(true);
    });

    it("lists each test's covers sorted, and only for tests that ran", () => {
      expect(results.tests.every((t) => t.covers.join("\n") === [...t.covers].sort().join("\n"))).toBe(true);
      expect(results.tests.filter((t) => t.status === "skipped").every((t) => t.covers.length === 0)).toBe(true);
    });

    // After the crawl and test run above: glassbox map with the Claude trial's output.json as the claims.
    describe("glassbox map --claims with the Claude trial's output.json", () => {
      const claimsFile = path.join(top, "docs", "research", "map-approach", "claude-trial", "output.json");
      const claims: Claims = JSON.parse(readFileSync(claimsFile, "utf8"));
      const mapFile = path.join(ufo, ".glassbox", "map.yaml");
      const logFile = path.join(ufo, ".glassbox", "map-log.json");
      const unhashed = (ref: string): string => ref.replace(/@[0-9a-f]{6}$/, "");
      let text: string;
      let logText: string;
      let map: GlassboxMap;
      let log: MapLog;
      beforeAll(() => {
        const err: string[] = [];
        const code = main(["map", ufo, "--claims", claimsFile], () => {}, (s) => err.push(s));
        if (code !== 0) throw new Error(`glassbox map exited ${code}: ${err.join("\n")}`);
        text = readFileSync(mapFile, "utf8");
        logText = readFileSync(logFile, "utf8");
        map = parseMapText(text);
        log = JSON.parse(logText);
      });

      it("writes a map.yaml of ufo at f06c800 that fits map.schema.json", () => {
        expect(map.commit).toBe(COMMIT);
        expect(log.commit).toBe(COMMIT);
        expect(validateMap(JSON.parse(JSON.stringify(map, (k, v) => (k === "fromCoverage" ? undefined : v))))).toEqual([]);
        expect(map.tests).toHaveLength(489);
      });

      it("writes byte-identical map.yaml and map-log.json on a second run", () => {
        expect(main(["map", ufo, "--claims", claimsFile], () => {}, () => {})).toBe(0);
        expect(readFileSync(mapFile, "utf8")).toBe(text);
        expect(readFileSync(logFile, "utf8")).toBe(logText);
      });

      it("puts every non-test source file in exactly one component or unassigned", () => {
        const owned = map.components.flatMap((c) => [...new Set(c.code.map((r) => r.slice(0, r.indexOf("#"))))]);
        expect([...owned, ...map.unassigned.map((u) => u.file)].sort()).toEqual(facts.modules.map((m) => m.file).sort());
      });

      it("logs every claim it dropped: each component, behaviour, code citation and test link the map doesn't hold", () => {
        const logged = (what: string, at: string | undefined, test: (e: MapLog["entries"][number]) => boolean): boolean =>
          log.entries.some((e) => e.action === "dropped" && e.what === what && (at === undefined || e.at === at) && test(e));
        const missing: string[] = [];
        const need = (ok: boolean, what: string): void => void (ok || missing.push(what));
        for (const c of claims.components) {
          const component = map.components.find((m) => m.name === c.name);
          if (!component) {
            need(logged("component", undefined, (e) => e.note.startsWith(`"${c.name}"`)), `component ${c.name}`);
            continue;
          }
          const code = new Set(component.code.map(unhashed));
          for (const cite of [...c.files, ...c.symbols]) {
            if (!code.has(cite.includes("#") ? unhashed(cite) : `${cite}#*`)) need(logged("ref", component.id, (e) => e.ref === cite), `${component.id} code ${cite}`);
          }
          for (const b of c.behaviours) {
            const behaviour = component.behaviours.find((x) => x.text === b.text);
            if (!behaviour) {
              need(logged("behaviour", undefined, (e) => e.note.startsWith(`"${b.text}"`)), `behaviour ${b.text}`);
              continue;
            }
            const evidence = new Set(behaviour.evidence.map(unhashed));
            for (const cite of b.code) {
              if (!evidence.has(cite.includes("#") ? unhashed(cite) : `${cite}#*`)) need(logged("ref", behaviour.id, (e) => e.ref === cite), `${behaviour.id} code ${cite}`);
            }
            for (const t of b.tests) {
              const ref = t.group !== undefined ? `${t.file}::${t.group} › *` : `${t.file}::${t.test}`;
              if (!behaviour.verified_by.includes(ref)) need(logged("test", behaviour.id, (e) => e.ref === ref), `${behaviour.id} test ${ref}`);
            }
          }
        }
        expect(missing).toEqual([]);
        expect(log.counts.dropped).toBe(log.entries.filter((e) => e.action === "dropped").length);
      });
    });

    // The Claude run whose prompt also asks for inputs, outputs and connections (tools/claude-trial).
    const claimsFile = path.join(top, "docs", "research", "map-approach", "claude-claims", "claims.json");
    describe.skipIf(!existsSync(claimsFile))("glassbox map --claims with claude-claims/claims.json (inputs, outputs, connections)", () => {
      const mapFile = path.join(ufo, ".glassbox", "map.yaml");
      const logFile = path.join(ufo, ".glassbox", "map-log.json");
      let map: GlassboxMap;
      let log: MapLog;
      let refs: Set<string>;
      beforeAll(() => {
        const err: string[] = [];
        const code = main(["map", ufo, "--claims", claimsFile], () => {}, (s) => err.push(s));
        if (code !== 0) throw new Error(`glassbox map exited ${code}: ${err.join("\n")}`);
        map = parseMapText(readFileSync(mapFile, "utf8"));
        log = JSON.parse(readFileSync(logFile, "utf8"));
        refs = new Set([
          ...facts.modules.flatMap((m) => [m.ref, ...m.exports.map((e) => e.ref)]),
          ...facts.declarations.map((d) => d.ref),
          ...facts.boundary.exports.map((e) => e.ref),
        ].filter((r): r is string => typeof r === "string"));
      });

      it("writes a map.yaml of ufo at f06c800 that fits map.schema.json, naming the model and prompt", () => {
        expect(map.commit).toBe(COMMIT);
        expect(validateMap(JSON.parse(JSON.stringify(map, (k, v) => (k === "fromCoverage" ? undefined : v))))).toEqual([]);
        expect(map.generator.model).not.toBe("unknown");
        expect(map.generator.prompt).toMatch(/^[0-9a-f]{16}$/);
      });

      it("gives every component at least one input and one output, each with a type and resolved refs", () => {
        expect(map.components.length).toBeGreaterThan(0);
        for (const c of map.components) {
          expect(c.inputs.length, `${c.id} inputs`).toBeGreaterThan(0);
          expect(c.outputs.length, `${c.id} outputs`).toBeGreaterThan(0);
          for (const p of [...c.inputs, ...c.outputs]) {
            expect(p.name && p.type, `${c.id} ${p.id}`).toBeTruthy();
            expect(p.evidence.length, `${c.id} ${p.id}`).toBeGreaterThan(0);
            expect(p.evidence.filter((r) => !refs.has(r)), `${c.id} ${p.id}`).toEqual([]);
          }
        }
      });

      it("gives every connection from, to, carries, type, kind and resolved evidence, between kept components", () => {
        const ids = new Set(map.components.map((c) => c.id));
        expect(map.connections.length).toBeGreaterThan(0);
        for (const k of map.connections) {
          expect(ids.has(k.from) && ids.has(k.to), k.id).toBe(true);
          expect(k.carries && k.type && k.kind, k.id).toBeTruthy();
          expect(k.evidence.length, k.id).toBeGreaterThan(0);
          expect(k.evidence.filter((r) => !refs.has(r)), k.id).toEqual([]);
        }
      });

      it("logs every input, output and connection it dropped", () => {
        const claims: Claims = JSON.parse(readFileSync(claimsFile, "utf8"));
        const given = (claims.connections ?? []).length;
        const dropped = (what: string) => log.entries.filter((e) => e.action === "dropped" && e.what === what).length;
        expect(map.connections.length + dropped("connection")).toBe(given);
        for (const side of ["inputs", "outputs"] as const) {
          const kept = map.components.flatMap((c) => c[side]).length;
          const claimed = claims.components.filter((c) => map.components.some((m) => m.name === c.name)).flatMap((c) => c[side] ?? []).length;
          expect(kept + log.entries.filter((e) => e.action === "dropped" && e.what === side.slice(0, -1) && map.components.some((m) => e.at.startsWith(`${m.id}/`))).length, side).toBe(claimed);
        }
      });

      it("gives the viewer's whole map a card for every component, an arrow for every connection and an entry for every gap", () => {
        const groups = connectionGroups(map);
        const drawn = layout(map, groups);
        expect([...drawn.cards.keys()].sort()).toEqual(map.components.map((c) => c.id).sort());
        expect(groups.flatMap((g) => g.connections.map((c) => c.id)).sort()).toEqual(map.connections.map((c) => c.id).sort());
        expect(drawn.edges.map((e) => `${e.from}>${e.to}`)).toEqual(groups.filter((g) => g.from !== g.to).map((g) => `${g.from}>${g.to}`));
        const sections = gapSections(map);
        const gapIndexes = sections.filter((s) => s.kind !== "unassigned").flatMap((s) => s.items.map((i: { index: number }) => i.index));
        expect(gapIndexes.sort((a, b) => a - b)).toEqual(map.gaps.map((_, i) => i));
        expect(sections.find((s) => s.kind === "unassigned")?.items.map((i: { text: string }) => i.text)).toEqual(map.unassigned.map((u) => u.file));
        for (const item of sections.find((s) => s.kind === "unverified-behaviour")?.items ?? []) expect(item.component, item.text).toBeDefined();
        expect(layout(map, groups)).toEqual(drawn);
      });

      it("gives Query strings' panel its behaviours from map.yaml, the prototype-keys one first and unverified, and every connection in and out", () => {
        const q = map.components.find((c) => c.name === "Query strings")!;
        expect(parseRoute(`#/c/${encodeURIComponent(q.id)}`, map)).toEqual({ view: "component", id: q.id });
        const p = panelModel(map, q.id)!;
        expect(p.summary).toBe(q.summary);
        expect(p.behaviours.map((b: { id: string }) => b.id).sort()).toEqual(q.behaviours.map((b) => b.id).sort());
        expect(p.behaviours[0]!.status).toBe("unverified");
        expect(p.behaviours[0]!.text).toMatch(/__proto__/);
        expect(p.behaviours[0]!.label).toBe("! Unverified");
        expect(p.inputs.map((i: { name: string }) => i.name)).toEqual(q.inputs.map((i) => i.name));
        expect(p.outputs.map((o: { name: string }) => o.name)).toEqual(q.outputs.map((o) => o.name));
        expect(p.connections.map((k) => k.id).sort()).toEqual(map.connections.filter((k) => k.from === q.id || k.to === q.id).map((k) => k.id).sort());
      });

      it("loads every behaviour's detail: each cited ref's code from the working copy, unchanged, and each test or group from the map's tests", () => {
        const served = citedRefs(map);
        for (const c of map.components) {
          for (const b of c.behaviours) {
            expect(parseRoute(behaviourHref(c.id, b.id), map), b.id).toEqual({ view: "component", id: c.id, behaviour: b.id });
            const detail = behaviourModel(map, c.id, b.id)!;
            expect(detail.evidence.length, b.id).toBeGreaterThan(0);
            for (const e of detail.evidence) {
              expect(served.has(e.ref), `${b.id} ${e.ref}`).toBe(true);
              const got = readCitedCode(ufo, e.ref);
              expect(got.stale, `${b.id} ${e.ref}`).toBe(false);
              expect(got.text.length, `${b.id} ${e.ref}`).toBeGreaterThan(0);
            }
            expect(detail.tests.length, b.id).toBe(b.verified_by.length);
            for (const t of detail.tests) {
              if (t.kind === "group") expect((t as { cases: unknown[] }).cases.length, `${b.id} ${t.ref}`).toBeGreaterThan(0);
              else expect((t as { result: string }).result, `${b.id} ${t.ref}`).not.toBe("missing");
            }
          }
        }
        for (const gap of map.gaps.filter((g) => g.kind === "test-verifies-nothing-stated")) {
          const t = testModel(map, gap.ref!)!;
          expect(t, gap.ref).toBeDefined();
          for (const e of t.covers) expect(readCitedCode(ufo, e.ref).stale, `${gap.ref} ${e.ref}`).toBe(false);
        }
      });
    });
  });

  describe("clusters", () => {
    const saved = JSON.parse(readFileSync(path.join(top, "docs", "research", "map-approach", "clusters", "clusters.json"), "utf8"));

    it("puts each of the 71 declarations in exactly one cluster", () => {
      const members = facts.clusters.flatMap((c) => c.members);
      expect(members).toHaveLength(71);
      expect([...members].sort()).toEqual(facts.declarations.map((d) => d.ref).sort());
    });

    it("gives the clusters saved in docs/research/map-approach/clusters/", () => {
      expect(saved.commit).toBe(COMMIT);
      expect(facts.clusters).toEqual(saved.clusters);
    });
  });
});
