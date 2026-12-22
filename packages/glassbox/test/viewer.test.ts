// The whole-map page's logic (viewer/lib/), on the fixture maps: counts by status, connections grouped
// by pair, the gaps by kind, and a layout that is the same on every load. The page itself is not run here.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseMapText } from "../src/map/map.ts";
import type { GlassboxMap, MapComponent } from "../src/map/map.ts";
import { colourLines, lineSpan, tokenize, tokenizeCsharp } from "../viewer/lib/code.js";
import { LABEL_HALF_HEIGHT, LABEL_HALF_WIDTH, SIZE, layers, layout, separateLabels } from "../viewer/lib/layout.js";
import {
  behaviourModel, cardConnections, codeProblem, connectionGroups, countLabels, gapComponent, gapSections, needsAttention, panelModel, parseRoute,
  pillLines, refName, statusCounts, testEntries, testHref, testModel,
} from "../viewer/lib/model.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const readMap = (name: string): GlassboxMap => parseMapText(readFileSync(path.join(here, "fixtures", "map", name), "utf8"));
const geometry = readMap("geometry.map.yaml");

const stub = (id: string, name: string): MapComponent => ({ id, name, summary: `${name}.`, code: [`src/${id}.ts#*@000000`], inputs: [], outputs: [], behaviours: [] });
/** The §3 worked example with the three components its connections name, so every connection has both ends. */
const ufo: GlassboxMap = (() => {
  const map = readMap("ufo-query-strings.map.yaml");
  map.components.push(stub("text-encoding", "Text encoding"), stub("url-helpers", "URL helpers"), stub("url-object", "URL object"));
  return map;
})();

/** The same map with every list reversed: the order map.json happens to give must not matter. */
function reversed(map: GlassboxMap): GlassboxMap {
  return { ...map, components: [...map.components].reverse(), connections: [...map.connections].reverse() };
}

describe("counts by status", () => {
  it("counts each status and words each count with its symbol", () => {
    const counts = statusCounts(geometry.components[0]!.behaviours);
    expect(counts).toEqual({ verified: 3, failing: 1, skipped: 1, unverified: 1, total: 6 });
    expect(countLabels(counts).map((l) => l.text)).toEqual(["✓ 3 verified", "✗ 1 failing", "– 1 skipped", "! 1 unverified"]);
  });

  it("marks a component for attention when a behaviour is unverified or failing, and only then", () => {
    expect(needsAttention(statusCounts([{ status: "verified" }, { status: "skipped" }]))).toBe(false);
    expect(needsAttention(statusCounts([{ status: "verified" }, { status: "unverified" }]))).toBe(true);
    expect(needsAttention(statusCounts([{ status: "failing" }]))).toBe(true);
    expect(countLabels(statusCounts([{ status: "verified" }, { status: "verified" }]))).toEqual([{ status: "verified", text: "✓ 2 verified" }]);
  });
});

describe("connections", () => {
  it("puts several connections between the same pair on one arrow, listing what each carries", () => {
    const groups = connectionGroups(ufo);
    expect(groups.map((g) => `${g.from}>${g.to}`)).toEqual(["query-strings>text-encoding", "url-helpers>query-strings", "url-object>query-strings"]);
    expect(pillLines(groups[0]!)).toEqual(["Each query key and value to be decoded", "Each query key and value to be escaped"]);
    expect(groups.flatMap((g) => g.connections).length).toBe(ufo.connections.length);
    expect(connectionGroups(reversed(ufo))).toEqual(groups);
  });

  it("leaves out a connection to a component the map doesn't have", () => {
    expect(connectionGroups(readMap("ufo-query-strings.map.yaml"))).toEqual([]);
  });

  it("lists who each component sends to and is used by", () => {
    const groups = connectionGroups(ufo);
    const q = cardConnections(groups, "query-strings");
    expect(q.usedBy).toEqual(["url-helpers", "url-object"]);
    expect(q.sends.map((g) => g.to)).toEqual(["text-encoding"]);
  });
});

describe("connection labels", () => {
  it("are kept apart: pills that sit on one spot are pushed up and down until none overlap", () => {
    const labels = [{ x: 100, y: 100 }, { x: 110, y: 100 }, { x: 105, y: 110 }, { x: 900, y: 100 }];
    separateLabels(labels);
    for (let i = 0; i < labels.length; i++)
      for (let j = i + 1; j < labels.length; j++) {
        const apart = Math.abs(labels[i]!.x - labels[j]!.x) >= LABEL_HALF_WIDTH * 2 || Math.abs(labels[i]!.y - labels[j]!.y) >= LABEL_HALF_HEIGHT * 2;
        expect(apart).toBe(true);
      }
    // A pill nothing touches stays where it was.
    expect(labels[3]).toEqual({ x: 900, y: 100 });
  });
});

describe("layout", () => {
  const { width: W, height: H } = SIZE;

  it("puts each component below every component that sends to it", () => {
    const drawn = layout(ufo, connectionGroups(ufo));
    const layer = (id: string) => drawn.cards.get(id)!.layer;
    expect([layer("url-helpers"), layer("url-object"), layer("query-strings"), layer("text-encoding")]).toEqual([0, 0, 1, 2]);
    for (const g of connectionGroups(ufo)) expect(drawn.cards.get(g.to)!.y).toBeGreaterThan(drawn.cards.get(g.from)!.y);
  });

  it("is the same on every load, whatever order the map lists things in", () => {
    const a = layout(ufo, connectionGroups(ufo));
    const b = layout(reversed(ufo), connectionGroups(reversed(ufo)));
    expect(b).toEqual(a);
    expect(JSON.stringify([...b.cards])).toBe(JSON.stringify([...a.cards]));
  });

  it("draws one curved arrow per pair, inside the drawing, and no two cards overlap", () => {
    const groups = connectionGroups(ufo);
    const drawn = layout(ufo, groups);
    expect(drawn.edges.map((e) => `${e.from}>${e.to}`)).toEqual(groups.map((g) => `${g.from}>${g.to}`));
    for (const e of drawn.edges) {
      expect(e.path).toMatch(/^M[\d.]+,[\d.]+ C[\d.]+,[\d.]+ [\d.]+,[\d.]+ [\d.]+,[\d.]+$/);
      expect(e.label.x).toBeGreaterThan(0);
      expect(e.label.x).toBeLessThan(drawn.width);
      expect(e.label.y).toBeGreaterThan(0);
      expect(e.label.y).toBeLessThan(drawn.height);
    }
    const boxes = [...drawn.cards.values()];
    for (const c of boxes) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.x + W).toBeLessThanOrEqual(drawn.width);
      expect(c.y + H).toBeLessThanOrEqual(drawn.height);
    }
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) expect(a.x + W <= b.x || b.x + W <= a.x || a.y + H <= b.y || b.y + H <= a.y).toBe(true);
    }
  });

  it("breaks a cycle by id and still draws both arrows, and places a map with no connections", () => {
    const ids = ["a", "b", "c"];
    const edges = [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "c", to: "a" }];
    expect(Object.fromEntries(layers(ids, edges))).toEqual({ a: 0, b: 1, c: 2 });
    const map = { components: ids.map((id) => ({ id })) };
    const drawn = layout(map, edges);
    expect(drawn.edges.map((e) => `${e.from}>${e.to}`)).toEqual(["a>b", "b>c", "c>a"]);
    expect(layout(map, [...edges].reverse())).toEqual(drawn);
    const alone = layout(geometry, connectionGroups(geometry));
    expect([...alone.cards.keys()]).toEqual(["geometry"]);
    expect(alone.edges).toEqual([]);
  });
});

describe("routes", () => {
  it("opens a component's panel from #/c/<id>, with the behaviour #/c/<id>/b/<b> names, and the map otherwise", () => {
    expect(parseRoute("", ufo)).toEqual({ view: "map" });
    expect(parseRoute("#/", ufo)).toEqual({ view: "map" });
    expect(parseRoute("#/gap/0", ufo)).toEqual({ view: "map" });
    expect(parseRoute("#/c/query-strings", ufo)).toEqual({ view: "component", id: "query-strings" });
    expect(parseRoute("#/c/query-strings/b/query-strings%2Fdrops-prototype-keys", ufo)).toEqual({
      view: "component",
      id: "query-strings",
      behaviour: "query-strings/drops-prototype-keys",
    });
    expect(parseRoute("#/c/no-such-component", ufo)).toEqual({ view: "map" });
    expect(parseRoute("#/c/%E0%A4%A", ufo)).toEqual({ view: "map" });
    // A behaviour the component doesn't have opens the component.
    expect(parseRoute("#/c/query-strings/b/geometry%2Fadds-two-numbers", ufo)).toEqual({ view: "component", id: "query-strings" });
  });

  it("opens a test's detail from #/t/<test id>, and the map for a test the map doesn't have", () => {
    expect(parseRoute(testHref("test/geometry.test.ts::snapshot"), geometry)).toEqual({ view: "test", id: "test/geometry.test.ts::snapshot" });
    expect(parseRoute("#/t/test%2Fnothing", geometry)).toEqual({ view: "map" });
    expect(parseRoute("#/t/%E0%A4%A", geometry)).toEqual({ view: "map" });
  });
});

describe("behaviour detail", () => {
  it("gives a behaviour's component for the breadcrumb, its words, its headline mark and its evidence refs, marked from coverage", () => {
    const b = behaviourModel(geometry, "geometry", "geometry/multiplies-width-by-height")!;
    expect(b.component).toEqual({ id: "geometry", name: "Geometry", href: "#/c/geometry" });
    expect(b.text).toBe("Multiplies width by height.");
    expect(b.headline).toBe("✓ Verified: every test that checks it passes");
    expect(b.evidence).toEqual([
      { ref: "src/geometry.ts#Box.size@9d53dc", path: "src/geometry.ts", symbol: "Box.size", fromCoverage: true },
      { ref: "src/geometry.ts#area@0e3ce0", path: "src/geometry.ts", symbol: "area", fromCoverage: true },
    ]);
    expect(b.fromCoverage).toBe(true);
    const plain = behaviourModel(geometry, "geometry", "geometry/adds-two-numbers")!;
    expect(plain.evidence.map((e: { fromCoverage: boolean }) => e.fromCoverage)).toEqual([false]);
    expect(plain.fromCoverage).toBe(false);
    expect(behaviourModel(geometry, "geometry", "nothing")).toBeUndefined();
    expect(behaviourModel(geometry, "nothing", "geometry/adds-two-numbers")).toBeUndefined();
  });

  it("expands a group to its cases from the map's tests, with how many it holds and how many passed, failed and skipped", () => {
    const [group, single] = behaviourModel(geometry, "geometry", "geometry/multiplies-width-by-height")!.tests as any[];
    expect(group.kind).toBe("group");
    expect(group.ref).toBe("test/geometry.test.ts::area › *");
    expect(group.size).toBe("group · 2 cases");
    expect(group.counts).toEqual({ passed: 2, failed: 0, skipped: 0 });
    expect(group.summary.map((s: any) => s.text)).toEqual(["✓ 2 passed", "0 failed", "0 skipped"]);
    expect(group.cases.map((c: any) => `${c.symbol} ${c.word} ${c.name}`)).toEqual(["✓ Passed area › squares", "✓ Passed area › zero"]);
    expect(single).toMatchObject({ kind: "test", name: "box › size", symbol: "✓", word: "Passed", status: "verified" });
  });

  it("marks failed and skipped tests in word, symbol and colour, and a group with them heads its cases and summary with them", () => {
    expect(behaviourModel(geometry, "geometry", "geometry/fails-on-purpose")!.tests).toMatchObject([{ kind: "test", symbol: "✗", word: "Failed", status: "failing" }]);
    expect(behaviourModel(geometry, "geometry", "geometry/fails-on-purpose")!.headline).toBe("✗ Failing: a test fails");
    expect(behaviourModel(geometry, "geometry", "geometry/is-not-written-yet")!.tests).toMatchObject([{ kind: "test", symbol: "–", word: "Skipped", status: "skipped" }]);
    expect(behaviourModel(geometry, "geometry", "geometry/is-not-written-yet")!.headline).toBe("– Skipped: every test that checks it is skipped");

    const mixed = {
      ...geometry,
      tests: [
        ...geometry.tests,
        { id: "test/geometry.test.ts::area › negative", file: "test/geometry.test.ts", name: "area › negative", status: "failed", verifies: [], covers: [] },
        { id: "test/geometry.test.ts::area › huge", file: "test/geometry.test.ts", name: "area › huge", status: "skipped", verifies: [], covers: [] },
        // Another file's test with the same group name is not in the group.
        { id: "test/other.test.ts::area › squares", file: "test/other.test.ts", name: "area › squares", status: "failed", verifies: [], covers: [] },
      ],
    };
    const [group] = testEntries(mixed, ["test/geometry.test.ts::area › *"]) as any[];
    expect(group.size).toBe("group · 4 cases");
    expect(group.status).toBe("failing");
    expect(group.summary).toEqual([
      { status: "failing", text: "✗ 1 failed" },
      { status: "verified", text: "✓ 2 passed" },
      { status: "skipped", text: "– 1 skipped" },
    ]);
    expect(group.cases.map((c: any) => `${c.word} ${c.name}`)).toEqual(["Failed area › negative", "Skipped area › huge", "Passed area › squares", "Passed area › zero"]);
  });

  it("says a test with per-class coverage links weakly, and one without does not (c3)", () => {
    const map = {
      tests: [
        { id: "A.cs::T › a", file: "A.cs", name: "T › a", status: "passed", verifies: [], covers: [], coverage: "per-class" },
        { id: "A.cs::T › b", file: "A.cs", name: "T › b", status: "passed", verifies: [], covers: [] },
      ],
    };
    const [weak, exact] = testEntries(map, ["A.cs::T › a", "A.cs::T › b"]) as any[];
    expect(weak.word).toContain("class-wide coverage");
    expect(weak.weak).toBe(true);
    expect(exact.word).not.toContain("class-wide coverage");
    expect(exact.weak).toBeUndefined();
  });

  it("says an unverified behaviour has no tests, and marks a test ref the map's tests don't hold", () => {
    expect(behaviourModel(geometry, "geometry", "geometry/picks-a-value")!.tests).toEqual([]);
    expect(behaviourModel(geometry, "geometry", "geometry/picks-a-value")!.headline).toBe("! Unverified: no test checks it");
    expect(testEntries(geometry, ["test/geometry.test.ts::gone"])).toMatchObject([{ kind: "test", word: "Not in the map's tests", result: "missing" }]);
    expect(testEntries(geometry, ["test/geometry.test.ts::gone › *"])).toMatchObject([{ kind: "group", size: "group · 0 cases", status: "unverified" }]);
  });

  it("gives a test's name, status, what it verifies and the code it covers", () => {
    const t = testModel(geometry, "test/geometry.test.ts::snapshot")!;
    expect(t).toMatchObject({ name: "snapshot", file: "test/geometry.test.ts", symbol: "✓", word: "Passed", status: "verified", verifies: [] });
    expect(t.covers).toEqual([{ ref: "src/geometry.ts#add@fb598a", path: "src/geometry.ts", symbol: "add", fromCoverage: false }]);
    expect(testModel(geometry, "test/geometry.test.ts::box › broken")!.verifies).toEqual([
      { id: "geometry/fails-on-purpose", text: "Fails on purpose.", href: "#/c/geometry/b/geometry%2Ffails-on-purpose" },
    ]);
    expect(testModel(geometry, "nothing")).toBeUndefined();
  });

  it("words why code can't be shown from /code's answer", () => {
    expect(codeProblem(410, { error: "The code can't be loaded: src/a.ts is not in the working copy any more." })).toBe("src/a.ts is not in the working copy any more.");
    expect(codeProblem(404, { error: "The map doesn't cite src/a.ts#b@000000." })).toBe("The map doesn't cite src/a.ts#b@000000.");
    expect(codeProblem(500, undefined)).toBe("The server answered 500.");
    expect(codeProblem(undefined, undefined)).toMatch(/isn't answering/);
  });
});

describe("code colouring", () => {
  const coloured = (text: string) => tokenize(text).filter((t) => t.c !== "").map((t) => `${t.c}:${t.t}`);

  it("gives the text back unchanged, token by token", () => {
    const text = readFileSync(path.join(here, "..", "viewer", "lib", "code.js"), "utf8");
    expect(tokenize(text).map((t) => t.t).join("")).toBe(text);
    expect(colourLines(text).length).toBe(text.split("\n").length);
  });

  it("colours keywords, strings, numbers, comments and called names, not property names", () => {
    expect(coloured('export const a = f(1, "x") + b.type; // done')).toEqual(["k:export", "k:const", "f:f", "m:1", 's:"x"', "c:// done"]);
    expect(coloured("if (s.length < 2) return 'y';")).toEqual(["k:if", "m:2", "k:return", "s:'y'"]);
    expect(coloured("const t = `a ${b}`; /* c */")).toEqual(["k:const", "s:`a ${b}`", "c:/* c */"]);
  });

  it("tells a regex literal from a division", () => {
    expect(coloured('const s = p.match(/([^=]+)=?(.*)/) || [];')).toEqual(["k:const", "f:match", "s:/([^=]+)=?(.*)/"]);
    expect(coloured("const h = a / 2 / b;")).toEqual(["k:const", "m:2"]);
    expect(coloured('x.replace(/"/g, "")')).toEqual(["f:replace", 's:/"/g', 's:""']);
  });

  it("splits a comment over several lines at each line end, keeping its colour", () => {
    expect(colourLines("/* a\nb */\nx").map((l) => l.map((t) => `${t.c}:${t.t}`))).toEqual([["c:/* a"], ["c:b */"], [":x"]]);
    expect(lineSpan(3, 3)).toBe("line 3");
    expect(lineSpan(47, 72)).toBe("lines 47–72");
  });
});

describe("C# colouring", () => {
  const coloured = (text: string) => tokenizeCsharp(text).filter((t) => t.c !== "").map((t) => `${t.c}:${t.t}`);

  it("colours keywords, numbers, comments and called names (proves c1)", () => {
    expect(coloured("public void Add(Money m) { total += 1.5m; } // done")).toEqual([
      "k:public", "k:void", "f:Add", "m:1.5m", "c:// done",
    ]);
    expect(coloured("var x = new List<int>(0x1F);")).toEqual(["k:var", "k:new", "f:List", "k:int", "m:0x1F"]);
  });

  it("colours regular, verbatim, interpolated and raw strings, and chars (proves c1)", () => {
    expect(coloured('var a = "x\\"y";')).toEqual(["k:var", 's:"x\\"y"']);
    expect(coloured('var p = @"C:\\dir ""q"" \nmore";')).toEqual(["k:var", 's:@"C:\\dir ""q"" \nmore"']);
    expect(coloured('var s = $"hi {name} {{ {f("a}")} }}"; int n;')).toEqual(["k:var", 's:$"hi {name} {{ {f("a}")} }}"', "k:int"]);
    expect(coloured('var v = $@"a\n{b}";')).toEqual(["k:var", 's:$@"a\n{b}"']);
    expect(coloured('var r = """a "quoted" b""";')).toEqual(["k:var", 's:"""a "quoted" b"""']);
    expect(coloured("var c = 'x' + '\\n';")).toEqual(["k:var", "s:'x'", "s:'\\n'"]);
  });

  it("picks C# by the file's extension and splits multi-line strings and comments by line (proves c1)", () => {
    const text = 'var p = @"a\nb"; /* c\nd */';
    expect(tokenizeCsharp(text).map((t) => t.t).join("")).toBe(text);
    expect(colourLines(text, "src/A.cs").map((l) => l.map((t) => `${t.c}:${t.t}`))).toEqual([
      ["k:var", ": p = ", 's:@"a'],
      ['s:b"', ":; ", "c:/* c"],
      ["c:d */"],
    ]);
    // A TypeScript file still uses the TypeScript colours: `in` is a keyword there but not `foreach`.
    expect(colourLines("foreach", "a.ts")[0]).toEqual([{ c: "", t: "foreach" }]);
    expect(colourLines("foreach", "a.cs")[0]).toEqual([{ c: "k", t: "foreach" }]);
  });
});

describe("component panel", () => {
  it("gives a component's summary, counts, inputs and outputs by plain name and type", () => {
    const p = panelModel(ufo, "query-strings")!;
    expect(p.summary).toBe("Converts between query strings and key-value objects.");
    expect(p.labels.map((l) => l.text)).toEqual(["✓ 5 verified", "! 1 unverified"]);
    expect(p.inputs.map((i: { name: string; type: string }) => `${i.name}: ${i.type}`)).toEqual(["Query object: QueryObject = Record<string, QueryValue | QueryValue[]>", 'Query string: string (optional, default "")']);
    expect(p.outputs.map((i: { name: string }) => i.name)).toEqual(["Query values by key", "Encoded query string"]);
    expect(panelModel(ufo, "nothing")).toBeUndefined();
  });

  it("lists every connection in and out with what it carries, sends first, each linking to the other component", () => {
    const p = panelModel(ufo, "query-strings")!;
    expect(p.connections.map((k) => `${k.symbol} ${k.verb} ${k.otherName}: ${k.carries} ${k.href}`)).toEqual([
      "→ Sends to Text encoding: each query key and value to be decoded #/c/text-encoding",
      "→ Sends to Text encoding: each query key and value to be escaped #/c/text-encoding",
      "← Used by URL helpers: a URL's query to read as an object, and an object to write back as a query #/c/url-helpers",
      "← Used by URL object: the URL's query, read when the object is made and written back for its search text #/c/url-object",
    ]);
    expect(panelModel(ufo, "text-encoding")!.connections.map((k) => `${k.dir} ${k.other}`)).toEqual(["in query-strings", "in query-strings"]);
    // A connection to a component the map doesn't have is left out, as on the map.
    expect(panelModel(readMap("ufo-query-strings.map.yaml"), "query-strings")!.connections).toEqual([]);
  });

  it("marks every behaviour in words and symbol, unverified, failing and skipped before verified, map order within each", () => {
    const p = panelModel(ufo, "query-strings")!;
    expect(p.behaviours.map((b: { label: string; note: string; id: string }) => `${b.label} · ${b.note} · ${b.id}`)).toEqual([
      "! Unverified · No test checks this behaviour · query-strings/drops-prototype-keys",
      "✓ Verified · 2 tests · query-strings/bare-key-and-undefined-values",
      "✓ Verified · 1 test · query-strings/builtin-names-are-plain-keys",
      "✓ Verified · 2 tests · query-strings/list-value-repeats-key",
      "✓ Verified · 4 tests · query-strings/repeated-key-becomes-list",
      "✓ Verified · 4 tests · query-strings/writes-values-as-text",
    ]);
    const g = panelModel(geometry, "geometry")!;
    expect(g.behaviours.map((b: { status: string }) => b.status)).toEqual(["unverified", "failing", "skipped", "verified", "verified", "verified"]);
    expect(g.behaviours.map((b: { label: string }) => b.label.split(" ")[0])).toEqual(["!", "✗", "–", "✓", "✓", "✓"]);
    expect(g.behaviours.filter((b: { attention: boolean }) => b.attention).map((b: { status: string }) => b.status)).toEqual(["unverified", "failing"]);
  });
});

describe("gaps", () => {
  it("lists every gap by kind in plain words, unverified behaviours and tests that verify nothing stated first, then unassigned files", () => {
    const sections = gapSections(geometry);
    expect(sections.map((s) => [s.title, s.items.length])).toEqual([
      ["Behaviours no test checks", 1],
      ["Tests that verify nothing stated", 1],
      ["Code no test runs", 3],
      ["Evidence whose code has changed", 1],
      ["Open questions", 1],
      ["Files in no component", 1],
    ]);
    const all = sections.filter((s) => s.kind !== "unassigned").flatMap((s) => s.items.map((i: { index: number }) => i.index));
    expect(all.sort((a, b) => a - b)).toEqual(geometry.gaps.map((_, i) => i));
  });

  it("words each gap from the map, and links it to what it opens", () => {
    const [behaviours, tests, code, stale, questions, files] = gapSections(geometry);
    expect(behaviours!.items[0]).toMatchObject({
      who: "Geometry",
      text: "Picks a value.",
      note: "No test verifies this behaviour: it is read from the code only.",
      component: "geometry",
      href: "#/c/geometry/b/geometry%2Fpicks-a-value",
    });
    expect(tests!.items[0]).toMatchObject({ text: "test/geometry.test.ts › snapshot", component: undefined, href: "#/t/test%2Fgeometry.test.ts%3A%3Asnapshot" });
    expect(code!.items.map((i: { text: string }) => i.text)).toEqual(["src/geometry.ts#Box.constructor", "src/geometry.ts#Box.size(set)", "src/geometry.ts#pick"]);
    expect(code!.items.every((i: { component?: string; mono?: boolean }) => i.component === "geometry" && i.mono)).toBe(true);
    expect(stale!.items[0]).toMatchObject({ text: "src/geometry.ts#area", component: "geometry", href: "#/c/geometry" });
    expect(questions!.items[0]).toMatchObject({ text: "Is the setter for a box's size tested anywhere?", component: undefined, href: "#/gap/0" });
    expect(files!.items[0]).toMatchObject({ text: "src/index.ts", note: geometry.unassigned[0]!.why, mono: true });
  });

  it("always shows the first two kinds, empty or not, and leaves out other kinds with nothing in them", () => {
    const none = gapSections({ ...geometry, gaps: [], unassigned: [] });
    expect(none.map((s) => [s.title, s.items.length, s.warn])).toEqual([
      ["Behaviours no test checks", 0, false],
      ["Tests that verify nothing stated", 0, false],
      ["Files in no component", 0, false],
    ]);
  });

  it("finds the card a gap names: a behaviour's owner, or the component whose code holds the ref", () => {
    expect(gapComponent(ufo, { kind: "unverified-behaviour", ref: "query-strings/drops-prototype-keys" })).toBe("query-strings");
    expect(gapComponent(ufo, { kind: "uncovered-code", ref: "src/query.ts#parseQuery@0331a7" })).toBe("query-strings");
    expect(gapComponent(ufo, { kind: "uncovered-code", ref: "src/text-encoding.ts#encode@123456" })).toBe("text-encoding");
    expect(gapComponent(ufo, { kind: "open-question", ref: "test/types.test-d.ts" })).toBeUndefined();
    expect(gapComponent(ufo, { kind: "open-question" })).toBeUndefined();
    expect(refName("src/a.ts#b@0a1b2c")).toBe("src/a.ts#b");
  });
});
