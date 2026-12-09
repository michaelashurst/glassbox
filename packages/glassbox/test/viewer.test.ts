// The whole-map page's logic (viewer/lib/), on the fixture maps: counts by status, connections grouped
// by pair, the gaps by kind, and a layout that is the same on every load. The page itself is not run here.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseMapText } from "../src/map/map.ts";
import type { GlassboxMap, MapComponent } from "../src/map/map.ts";
import { SIZE, layers, layout } from "../viewer/lib/layout.js";
import {
  cardConnections, connectionGroups, countLabels, gapComponent, gapSections, needsAttention, panelModel, parseRoute, pillLines, refName, statusCounts,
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
  });
});

describe("component panel", () => {
  it("gives a component's summary, counts, inputs and outputs by plain name and type", () => {
    const p = panelModel(ufo, "query-strings")!;
    expect(p.summary).toBe("Converts between query strings and key-value objects.");
    expect(p.labels.map((l) => l.text)).toEqual(["✓ 5 verified", "! 1 unverified"]);
    expect(p.inputs.map((i) => `${i.name}: ${i.type}`)).toEqual(["Query object: QueryObject = Record<string, QueryValue | QueryValue[]>", 'Query string: string (optional, default "")']);
    expect(p.outputs.map((i) => i.name)).toEqual(["Query values by key", "Encoded query string"]);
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
    expect(p.behaviours.map((b) => `${b.label} · ${b.note} · ${b.id}`)).toEqual([
      "! Unverified · No test checks this behaviour · query-strings/drops-prototype-keys",
      "✓ Verified · 2 tests · query-strings/bare-key-and-undefined-values",
      "✓ Verified · 1 test · query-strings/builtin-names-are-plain-keys",
      "✓ Verified · 2 tests · query-strings/list-value-repeats-key",
      "✓ Verified · 4 tests · query-strings/repeated-key-becomes-list",
      "✓ Verified · 4 tests · query-strings/writes-values-as-text",
    ]);
    const g = panelModel(geometry, "geometry")!;
    expect(g.behaviours.map((b) => b.status)).toEqual(["unverified", "failing", "skipped", "verified", "verified", "verified"]);
    expect(g.behaviours.map((b) => b.label.split(" ")[0])).toEqual(["!", "✗", "–", "✓", "✓", "✓"]);
    expect(g.behaviours.filter((b) => b.attention).map((b) => b.status)).toEqual(["unverified", "failing"]);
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
    const all = sections.filter((s) => s.kind !== "unassigned").flatMap((s) => s.items.map((i) => i.index));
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
    expect(tests!.items[0]).toMatchObject({ text: "test/geometry.test.ts › snapshot", component: undefined, href: "#/gap/2" });
    expect(code!.items.map((i) => i.text)).toEqual(["src/geometry.ts#Box.constructor", "src/geometry.ts#Box.size(set)", "src/geometry.ts#pick"]);
    expect(code!.items.every((i) => i.component === "geometry" && i.mono)).toBe(true);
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
