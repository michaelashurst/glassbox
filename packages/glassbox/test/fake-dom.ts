// A small stand-in for the browser's DOM, enough to run viewer/app.js under Vitest (no DOM library
// is installed), and a way to load app.js on a given map with /code answered from a table.
import { vi } from "vitest";

/** Just enough of an element for app.js: attributes, classes, children, text and a simple querySelectorAll. */
export class FakeElement {
  static focused: FakeElement | null = null;
  attrs = new Map<string, string>();
  children: (FakeElement | string)[] = [];
  style: Record<string, string> = {};
  tag: string;
  constructor(tag: string) {
    this.tag = tag;
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v));
  }
  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }
  hasAttribute(k: string) {
    return this.attrs.has(k);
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
      add: (c: string) => set([...new Set([...list(), c])]),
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
    FakeElement.focused = this;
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

/** What the stand-in server answers for `/code?ref=<ref>`: a status and a JSON body, or `"down"` for no answer. */
export type CodeAnswer = { status: number; body: unknown } | "down";

/** The page's globals stubbed: the DOM, location, history and fetch (map.json, and /code from `code`). */
export function stubPage(map: unknown, code: (ref: string) => CodeAnswer, hash: string) {
  const app = new FakeElement("main");
  const listeners: Record<string, (e: unknown) => void> = {};
  const location = { hash };
  const history = { back: vi.fn() };
  const codeAsked: string[] = [];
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
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "map.json") return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(map)) };
    const m = /^code\?ref=(.*)$/.exec(url);
    if (!m) return { ok: false, status: 404, json: async () => ({}) };
    const ref = decodeURIComponent(m[1]!);
    codeAsked.push(ref);
    const answer = code(ref);
    if (answer === "down") throw new TypeError("Failed to fetch");
    return { ok: answer.status >= 200 && answer.status < 300, status: answer.status, json: async () => answer.body };
  });
  /** The browser moving to `hash`, as a link, Back or a typed URL does. */
  const go = (to: string) => {
    location.hash = to;
    listeners.hashchange!({});
  };
  const pressEsc = () => listeners.keydown!({ key: "Escape", defaultPrevented: false });
  return { app, listeners, location, history, codeAsked, go, pressEsc };
}
