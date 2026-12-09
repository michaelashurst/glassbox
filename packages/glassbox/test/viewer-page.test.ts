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

const app = new FakeElement("main");
beforeAll(async () => {
  vi.stubGlobal("document", {
    title: "",
    getElementById: (id: string) => (id === "app" ? app : null),
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
  });
  vi.stubGlobal("window", { addEventListener() {} });
  vi.stubGlobal("location", { hash: "#/c/query-strings" });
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
