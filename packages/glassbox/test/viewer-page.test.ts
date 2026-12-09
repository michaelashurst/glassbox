// viewer/app.js run once against a small stand-in for the browser's DOM (no DOM library is installed),
// on the §3 worked example with the components its connections name: it draws every component,
// connection and gap the map holds, with the words and counts from the map.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { parseMapText } from "../src/map/map.ts";
import type { GlassboxMap, MapComponent } from "../src/map/map.ts";
import { FakeElement, stubPage } from "./fake-dom.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

const stub = (id: string, name: string): MapComponent => ({ id, name, summary: `${name} summary.`, code: [`src/${id}.ts#*@000000`], inputs: [], outputs: [], behaviours: [] });
const map: GlassboxMap = parseMapText(readFileSync(path.join(here, "fixtures", "map", "ufo-query-strings.map.yaml"), "utf8"));
map.components.push(stub("text-encoding", "Text encoding"), stub("url-helpers", "URL helpers"), stub("url-object", "URL object"));

/** parseQuery as ufo has it at f06c800, cut short: 14 lines from line 47. */
const PARSE_QUERY = [
  "export function parseQuery<T extends ParsedQuery = ParsedQuery>(",
  '  parametersString = "",',
  "): T {",
  "  const object: ParsedQuery = {};",
  '  if (parametersString[0] === "?") {',
  "    parametersString = parametersString.slice(1);",
  "  }",
  '  for (const parameter of parametersString.split("&")) {',
  "    // split key=value",
  "    const s = parameter.match(/([^=]+)=?(.*)/) || [];",
  "    if (s.length < 2) {",
  "      continue;",
  "    }",
  "  }",
].join("\n");
const { app, history, codeAsked, go, pressEsc, location, listeners } = stubPage(
  map,
  (ref) =>
    ref === "src/query.ts#parseQuery@0331a7"
      ? { status: 200, body: { ref, path: "src/query.ts", startLine: 47, endLine: 60, text: PARSE_QUERY, hash: "0331a7", stale: false } }
      : { status: 410, body: { ref, error: `The code can't be loaded: src/query.ts no longer declares ${ref.split("#")[1]!.split("@")[0]}.` } },
  "#/c/query-strings",
);
const focused = () => FakeElement.focused;
const panel = () => app.querySelectorAll(".drawer")[0];
const card = (id: string) => app.querySelectorAll(".mapwrap .card").find((e) => e.getAttribute("data-c") === id)!;

beforeAll(async () => {
  await import("../viewer/app.js");
  await vi.waitFor(() => expect(app.querySelectorAll("header").length).toBe(1));
});
afterAll(() => vi.unstubAllGlobals());

describe("viewer/app.js on a map", () => {
  it("opens on a header with the repo, the commit and n of m behaviours verified", () => {
    const header = app.querySelectorAll("header")[0]!;
    expect(header.textContent).toContain("unjs/ufo");
    expect(header.textContent).toContain("f06c800");
    expect(header.textContent).toContain("5 of 6 behaviours verified");
    expect(header.querySelectorAll(".track")[0]!.getAttribute("aria-label")).toBe("5 verified, 1 unverified");
  });

  it("draws every component as a card with its name, summary, a bar by status and its counts in words", () => {
    const cards = app.querySelectorAll(".mapwrap .card");
    expect(cards.map((c) => c.getAttribute("data-c")).sort()).toEqual(map.components.map((c) => c.id).sort());
    for (const c of map.components) {
      const card = cards.find((e) => e.getAttribute("data-c") === c.id)!;
      expect(card.textContent).toContain(c.name);
      expect(card.textContent).toContain(c.summary);
      expect(card.getAttribute("href")).toBe(`#/c/${c.id}`);
    }
    const q = cards.find((e) => e.getAttribute("data-c") === "query-strings")!;
    expect(q.classList.contains("warn")).toBe(true);
    expect(q.querySelectorAll(".chip").map((e) => e.textContent)).toEqual(["✓ 5 verified", "! 1 unverified"]);
    expect(q.querySelectorAll(".stk")[0]!.getAttribute("aria-label")).toBe("5 verified, 1 unverified");
    expect(q.getAttribute("aria-current")).toBe("true");
    expect(cards.find((e) => e.getAttribute("data-c") === "url-helpers")!.classList.contains("warn")).toBe(false);
  });

  it("draws one arrow per pair, with a label pill listing what each connection carries", () => {
    expect(app.querySelectorAll(".ln").map((e) => `${e.getAttribute("data-from")}>${e.getAttribute("data-to")}`)).toEqual([
      "query-strings>text-encoding",
      "url-helpers>query-strings",
      "url-object>query-strings",
    ]);
    const pills = app.querySelectorAll(".pill").map((e) => e.textContent);
    for (const c of map.connections) expect(pills.some((p) => p.includes(c.carries)), c.id).toBe(true);
  });

  it("lists every gap and unassigned file beside the map, each a link", () => {
    const gaps = app.querySelectorAll(".gaps")[0]!;
    expect(gaps.querySelectorAll("h2").map((h) => h.textContent)).toEqual([
      "Behaviours no test checks1",
      "Tests that verify nothing stated0",
      "Open questions1",
      "Files in no component1",
    ]);
    const links = gaps.querySelectorAll("a");
    expect(links.length).toBe(map.gaps.length + map.unassigned.length);
    expect(links[0]!.textContent).toContain("Drops the special keys '__proto__' and 'constructor'");
    expect(links[0]!.getAttribute("data-c")).toBe("query-strings");
    expect(gaps.textContent).toContain("None found in unjs/ufo.");
    expect(gaps.textContent).toContain("src/index.ts");
  });
});

describe("viewer/app.js's component panel", () => {
  it("opens straight to Query strings from a link, beside the map, with its card highlighted", () => {
    const p = panel()!;
    expect(p.getAttribute("data-c")).toBe("query-strings");
    expect(app.querySelectorAll(".body")[0]!.classList.contains("open")).toBe(true);
    expect(card("query-strings").classList.contains("sel")).toBe(true);
    expect(card("url-helpers").classList.contains("sel")).toBe(false);
    expect(p.querySelectorAll("h2")[0]!.textContent).toBe("Query strings");
    expect(p.querySelectorAll(".sum")[0]!.textContent).toBe("Converts between query strings and key-value objects.");
    expect(p.querySelectorAll(".cnt")[0]!.textContent).toBe("✓ 5 verified! 1 unverified");
  });

  it("draws the inputs and outputs as an in → component → out strip, by plain name and type", () => {
    const [inBox, mid, outBox] = panel()!.querySelectorAll(".strip")[0]!.children as FakeElement[];
    expect(inBox!.textContent).toBe("InQuery objectQueryObject = Record<string, QueryValue | QueryValue[]>Query stringstring (optional, default \"\")");
    expect(mid!.textContent).toBe("Query strings");
    expect(outBox!.textContent).toBe("OutQuery values by keyT extends ParsedQuery = Record<string, string | string[]>Encoded query stringstring");
  });

  it("lists its connections in and out with what they carry, each a link to that component", () => {
    const links = panel()!.querySelectorAll(".cx");
    expect(links.map((a) => [a.getAttribute("href"), a.textContent])).toEqual([
      ["#/c/text-encoding", "→Sends to Text encoding: each query key and value to be decoded›"],
      ["#/c/text-encoding", "→Sends to Text encoding: each query key and value to be escaped›"],
      ["#/c/url-helpers", "←Used by URL helpers: a URL's query to read as an object, and an object to write back as a query›"],
      ["#/c/url-object", "←Used by URL object: the URL's query, read when the object is made and written back for its search text›"],
    ]);
  });

  it("lists every behaviour from the map with its mark in words, symbol and colour, the prototype-keys one first and unverified", () => {
    const items = panel()!.querySelectorAll(".beh");
    expect(items.length).toBe(6);
    expect(items[0]!.getAttribute("data-b")).toBe("query-strings/drops-prototype-keys");
    expect(items[0]!.className).toBe("beh unverified warn");
    expect(items[0]!.querySelectorAll(".chip")[0]!.className).toBe("chip unverified");
    expect(items[0]!.textContent).toBe("! UnverifiedNo test checks this behaviourDrops the special keys '__proto__' and 'constructor' to prevent prototype pollution.");
    for (const b of items.slice(1)) expect(b.querySelectorAll(".chip")[0]!.textContent).toBe("✓ Verified");
  });

  it("moves to another component from a connection, and Esc goes to the map when the panel was opened by a link", () => {
    go("#/c/text-encoding");
    expect(panel()!.getAttribute("data-c")).toBe("text-encoding");
    expect(panel()!.classList.contains("still")).toBe(true);
    expect(card("text-encoding").classList.contains("sel")).toBe(true);
    expect(card("query-strings").classList.contains("sel")).toBe(false);
    expect(focused()?.className).toBe("x");
    pressEsc();
    expect(history.back).not.toHaveBeenCalled();
    expect(location.hash).toBe("#/");
    listeners.hashchange!({});
    expect(panel()).toBeUndefined();
    expect(app.querySelectorAll(".body")[0]!.classList.contains("open")).toBe(false);
    expect(app.querySelectorAll(".card").some((c) => c.classList.contains("sel"))).toBe(false);
    expect(focused()?.getAttribute("data-c")).toBe("text-encoding");
  });

  it("opens from a card on the map, and Esc steps back to it; an unknown component opens the map", () => {
    go("#/c/url-helpers");
    expect(panel()!.getAttribute("data-c")).toBe("url-helpers");
    expect(panel()!.classList.contains("still")).toBe(false);
    pressEsc();
    expect(history.back).toHaveBeenCalledTimes(1);
    go("#/");
    expect(panel()).toBeUndefined();
    pressEsc();
    expect(history.back).toHaveBeenCalledTimes(1);
    go("#/c/no-such-component");
    expect(panel()).toBeUndefined();
  });
});

describe("viewer/app.js's behaviour detail", () => {
  const block = (ref: string) => panel()!.querySelectorAll(".refslot").find((e) => e.getAttribute("data-ref") === ref)!;

  it("links every behaviour row in the component panel to its detail", () => {
    go("#/c/query-strings");
    const links = panel()!.querySelectorAll(".bl");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(
      ["drops-prototype-keys", "bare-key-and-undefined-values", "builtin-names-are-plain-keys", "list-value-repeats-key", "repeated-key-becomes-list", "writes-values-as-text"].map(
        (b) => `#/c/query-strings/b/query-strings%2F${b}`,
      ),
    );
  });

  it("opens a behaviour from its URL in the panel, with a breadcrumb to its component and the map, its card still marked", async () => {
    go("#/c/query-strings/b/query-strings%2Fbuiltin-names-are-plain-keys");
    const p = panel()!;
    expect(p.getAttribute("data-b")).toBe("query-strings/builtin-names-are-plain-keys");
    expect(p.classList.contains("still")).toBe(true);
    expect(card("query-strings").classList.contains("sel")).toBe(true);
    expect(card("query-strings").getAttribute("aria-current")).toBe("true");
    const crumb = p.querySelectorAll(".crumb")[0]!;
    expect(crumb.querySelectorAll("a").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["‹ Map", "#/"],
      ["‹ Query strings", "#/c/query-strings"],
    ]);
    expect(crumb.querySelectorAll(".here")[0]!.textContent).toBe("Keys that share a name with built-in object properties, such as toString, are stored as ordinary entries.");
    expect(p.querySelectorAll(".chip")[0]!.textContent).toBe("✓ Verified: every test that checks it passes");
    expect(focused()?.className).toBe("x");
  });

  it("shows each cited ref's code from /code with its file and lines, coloured in the page, marked from coverage", async () => {
    const ref = "src/query.ts#parseQuery@0331a7";
    expect(codeAsked).toContain(ref);
    await vi.waitFor(() => expect(block(ref).querySelectorAll("pre").length).toBe(1));
    const b = block(ref);
    expect(b.querySelectorAll("header")[0]!.textContent).toBe("src/query.tslines 47–60·parseQueryfrom coverage");
    const pre = b.querySelectorAll("pre")[0]!;
    expect(pre.classList.contains("code")).toBe(true);
    const lines = pre.querySelectorAll(".l");
    expect(lines.length).toBe(14);
    expect(lines.map((l) => l.querySelectorAll(".t")[0]!.textContent).join("\n")).toBe(PARSE_QUERY);
    expect(lines[0]!.querySelectorAll(".n")[0]!.textContent).toBe("47");
    expect(lines[0]!.querySelectorAll(".k").map((e) => e.textContent)).toEqual(["export", "function", "extends"]);
    expect(lines[1]!.querySelectorAll(".s").map((e) => e.textContent)).toEqual(['""']);
    expect(lines[8]!.querySelectorAll(".c").map((e) => e.textContent)).toEqual(["// split key=value"]);
    expect(lines.slice(12).every((l) => l.classList.contains("rest"))).toBe(true);
    expect(pre.querySelectorAll(".more")[0]!.textContent).toBe("… 2 more lines (59–60)");
    expect(panel()!.querySelectorAll(".note")[0]!.textContent).toMatch(/^From coverage: the map does not say this code checks the behaviour/);
  });

  it("lists the test that checks it with its status as a word, symbol and colour", () => {
    const rows = panel()!.querySelectorAll(".trow");
    expect(rows.map((r) => r.textContent)).toEqual(["✓test/query.test.ts::getQuery › http://foo.com/?toString=fooPassed"]);
    expect(rows[0]!.querySelectorAll(".dot")[0]!.className).toBe("dot verified");
    expect(rows[0]!.querySelectorAll(".st")[0]!.className).toBe("st verified");
  });

  it("says plainly when a ref's code can't be loaded, and that no test checks an unverified behaviour", async () => {
    go("#/c/query-strings/b/query-strings%2Fbare-key-and-undefined-values");
    const ref = "src/query.ts#stringifyQuery@3d1a9c";
    await vi.waitFor(() => expect(block(ref).querySelectorAll(".cant").length).toBe(1));
    expect(block(ref).textContent).toBe(
      "Can't show this code. src/query.ts#stringifyQuery: src/query.ts no longer declares stringifyQuery. The tests below are still the map's record. Check the repo is the one the map was made from.",
    );
    // The fixture's tests hold only the second: the first says so rather than guessing.
    expect(panel()!.querySelectorAll(".st").map((e) => e.textContent)).toEqual(["Not in the map's tests", "Passed"]);

    go("#/c/query-strings/b/query-strings%2Fdrops-prototype-keys");
    expect(panel()!.querySelectorAll(".chip")[0]!.textContent).toBe("! Unverified: no test checks it");
    expect(panel()!.querySelectorAll(".nobox")[0]!.textContent).toMatch(/^No test checks this behaviour\./);
    expect(panel()!.querySelectorAll(".trow").length).toBe(0);
  });

  it("goes back to its component with the behaviour marked and focused, and Esc goes to the map", () => {
    go("#/c/query-strings");
    const marked = panel()!.querySelectorAll(".beh").filter((b) => b.getAttribute("aria-current") === "true");
    expect(marked.map((b) => b.getAttribute("data-b"))).toEqual(["query-strings/drops-prototype-keys"]);
    expect(focused()?.getAttribute("href")).toBe("#/c/query-strings/b/query-strings%2Fdrops-prototype-keys");
    go("#/c/query-strings/b/query-strings%2Fdrops-prototype-keys");
    pressEsc();
    expect(location.hash).toBe("#/");
    go("#/");
    expect(panel()).toBeUndefined();
  });

  it("opens the component when the behaviour in the URL isn't one of its own", () => {
    go("#/c/query-strings/b/nothing");
    expect(panel()!.getAttribute("data-b")).toBeNull();
    expect(panel()!.querySelectorAll(".beh").length).toBe(6);
  });
});
