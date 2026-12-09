// viewer/app.js run once against a small stand-in for the browser's DOM (no DOM library is installed),
// on the §3 worked example with the components its connections name: it draws every component,
// connection and gap the map holds, with the words and counts from the map.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { parseMapText } from "../src/map/map.ts";
import type { GlassboxMap, MapComponent } from "../src/map/map.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Just enough of an element for app.js: attributes, classes, children, text and a simple querySelectorAll. */
class FakeElement {
  attrs = new Map<string, string>();
  children: (FakeElement | string)[] = [];
  style: Record<string, string> = {};
  constructor(public tag: string) {}
  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v));
  }
  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
  }
  get className() {
    return this.attrs.get("class") ?? "";
  }
  get classList() {
    const list = () => this.className.split(/\s+/).filter(Boolean);
    const set = (l: string[]) => this.attrs.set("class", l.join(" "));
    return {
      contains: (c: string) => list().includes(c),
      toggle: (c: string, on: boolean) => set(on ? [...new Set([...list(), c])] : list().filter((x) => x !== c)),
    };
  }
  append(...nodes: (FakeElement | string)[]) {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: (FakeElement | string)[]) {
    this.children = nodes;
  }
  get childElementCount() {
    return this.children.filter((c) => typeof c !== "string").length;
  }
  set textContent(t: string) {
    this.children = [t];
  }
  get textContent(): string {
    return this.children.map((c) => (typeof c === "string" ? c : c.textContent)).join("");
  }
  addEventListener() {}
  focus() {
    focused = this;
  }
  get all(): FakeElement[] {
    return this.children.flatMap((c) => (typeof c === "string" ? [] : [c, ...c.all]));
  }
  /** Selectors: comma lists of `.class`, `tag` or `.a .b` (descendant). */
  querySelectorAll(selector: string): FakeElement[] {
    const simple = (e: FakeElement, s: string) => (s.startsWith(".") ? e.classList.contains(s.slice(1)) : e.tag === s);
    const out = new Set<FakeElement>();
    for (const part of selector.split(",").map((s) => s.trim())) {
      const [outer, inner] = part.split(/\s+/);
      if (inner === undefined) this.all.filter((e) => simple(e, outer!)).forEach((e) => out.add(e));
      else this.all.filter((e) => simple(e, outer!)).forEach((o) => o.all.filter((e) => simple(e, inner)).forEach((e) => out.add(e)));
    }
    return [...out];
  }
}

const stub = (id: string, name: string): MapComponent => ({ id, name, summary: `${name} summary.`, code: [`src/${id}.ts#*@000000`], inputs: [], outputs: [], behaviours: [] });
const map: GlassboxMap = parseMapText(readFileSync(path.join(here, "fixtures", "map", "ufo-query-strings.map.yaml"), "utf8"));
map.components.push(stub("text-encoding", "Text encoding"), stub("url-helpers", "URL helpers"), stub("url-object", "URL object"));

let focused: FakeElement | null = null;
const app = new FakeElement("main");
const listeners: Record<string, (e: unknown) => void> = {};
const location = { hash: "#/c/query-strings" };
const history = { back: vi.fn() };
/** The browser moving to `hash`, as a link, Back or a typed URL does. */
const go = (hash: string) => {
  location.hash = hash;
  listeners.hashchange!({});
};
const pressEsc = () => listeners.keydown!({ key: "Escape", defaultPrevented: false });
const panel = () => app.querySelectorAll(".drawer")[0];
const card = (id: string) => app.querySelectorAll(".mapwrap .card").find((e) => e.getAttribute("data-c") === id)!;

beforeAll(async () => {
  vi.stubGlobal("document", {
    title: "",
    getElementById: (id: string) => (id === "app" ? app : null),
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    addEventListener: (type: string, f: (e: unknown) => void) => (listeners[type] = f),
  });
  vi.stubGlobal("window", { addEventListener: (type: string, f: (e: unknown) => void) => (listeners[type] = f) });
  vi.stubGlobal("location", location);
  vi.stubGlobal("history", history);
  vi.stubGlobal("Element", FakeElement);
  vi.stubGlobal("fetch", async () => ({ ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(map)) }));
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
    expect(focused?.className).toBe("x");
    pressEsc();
    expect(history.back).not.toHaveBeenCalled();
    expect(location.hash).toBe("#/");
    listeners.hashchange!({});
    expect(panel()).toBeUndefined();
    expect(app.querySelectorAll(".body")[0]!.classList.contains("open")).toBe(false);
    expect(app.querySelectorAll(".card").some((c) => c.classList.contains("sel"))).toBe(false);
    expect(focused?.getAttribute("data-c")).toBe("text-encoding");
  });

  it("opens from a card on the map, and Esc steps back to it; a behaviour gap opens its component with that behaviour marked", () => {
    go("#/c/url-helpers");
    expect(panel()!.getAttribute("data-c")).toBe("url-helpers");
    expect(panel()!.classList.contains("still")).toBe(false);
    pressEsc();
    expect(history.back).toHaveBeenCalledTimes(1);
    go("#/");
    expect(panel()).toBeUndefined();
    pressEsc();
    expect(history.back).toHaveBeenCalledTimes(1);

    go("#/c/query-strings/b/query-strings%2Fdrops-prototype-keys");
    expect(panel()!.getAttribute("data-c")).toBe("query-strings");
    const marked = panel()!.querySelectorAll(".beh").filter((b) => b.getAttribute("aria-current") === "true");
    expect(marked.map((b) => b.getAttribute("data-b"))).toEqual(["query-strings/drops-prototype-keys"]);
    go("#/c/no-such-component");
    expect(panel()).toBeUndefined();
  });
});
