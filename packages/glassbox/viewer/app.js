// glassbox view: the whole map. Reads map.json from the local server and draws the header, every
// component as a card, every connection as an arrow with its label pill, and the gaps beside it.
// The location hash (#/c/<component>) opens a component's panel beside the map.
// Everything shown comes from the map; the logic lives in lib/ and is tested with Vitest.
import { layout } from "./lib/layout.js";
import {
  STATUSES, STATUS_MARK, cardConnections, componentHref, connectionGroups, countLabels, gapSections,
  needsAttention, panelModel, parseRoute, pillLines, statusCounts,
} from "./lib/model.js";

const app = /** @type {HTMLElement} */ (document.getElementById("app"));
const SVG = "http://www.w3.org/2000/svg";

/**
 * @param {string} tag
 * @param {Record<string, string> | null} [attrs]
 * @param {...(Node | string | null | undefined | false)} children
 */
function el(tag, attrs, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) e.setAttribute(k, v);
  for (const c of children) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}

/** @param {string} tag @param {Record<string, string>} attrs */
function svg(tag, attrs) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

const BAR_CLASS = { verified: "bv", failing: "bf", skipped: "bs", unverified: "bu" };

/** A bar of behaviours by status, with the same counts in words for screen readers. */
function statusBar(/** @type {ReturnType<typeof statusCounts>} */ counts, /** @type {string} */ cls, /** @type {"flex" | "width"} */ sizing) {
  const words = STATUSES.filter((s) => counts[s] > 0).map((s) => `${counts[s]} ${STATUS_MARK[s].word}`).join(", ") || "no behaviours";
  const bar = el("div", { class: cls, role: "img", "aria-label": words });
  for (const s of STATUSES) {
    if (counts[s] === 0) continue;
    const i = el("i", { class: BAR_CLASS[s] });
    i.style[sizing === "flex" ? "flex" : "width"] = sizing === "flex" ? String(counts[s]) : `${(100 * counts[s]) / counts.total}%`;
    bar.append(i);
  }
  return bar;
}

const chip = (/** @type {string} */ status, /** @type {string} */ text) => el("span", { class: `chip ${status}` }, text);

function header(/** @type {any} */ map) {
  const counts = statusCounts(map.components.flatMap((/** @type {any} */ c) => c.behaviours));
  const logo = svg("svg", { width: "26", height: "26", viewBox: "0 0 26 26", "aria-hidden": "true" });
  logo.append(
    svg("rect", { x: "3", y: "3", width: "20", height: "20", rx: "6", fill: "var(--accbg)", stroke: "var(--acc)", "stroke-width": "1.8" }),
    svg("path", { d: "M8 17l5-8 5 8", fill: "none", stroke: "var(--acc)", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" }),
  );
  return el(
    "header",
    { class: "top" },
    logo,
    el("span", { class: "nm" }, "glassbox"),
    el("h1", { class: "repo", style: "font:inherit;margin:0" }, map.repo),
    el("span", { class: "sha mono", title: `commit ${map.commit}` }, map.commit.slice(0, 7)),
    el(
      "div",
      { class: "meter" },
      el("span", null, el("b", null, String(counts.verified)), " of ", el("b", null, String(counts.total)), " behaviours verified"),
      statusBar(counts, "track", "width"),
    ),
  );
}

function legend() {
  return el(
    "div",
    { class: "legend" },
    el("span", null, "Each behaviour is marked:"),
    ...STATUSES.map((s) => chip(s, `${STATUS_MARK[s].symbol} ${STATUS_MARK[s].legend}`)),
  );
}

/** A component's card: name, summary, bar by status, counts, and (for the phone and screen readers) its connections. */
function card(/** @type {any} */ c, /** @type {ReturnType<typeof connectionGroups>} */ groups, /** @type {Map<string, string>} */ names) {
  const counts = statusCounts(c.behaviours);
  const labels = countLabels(counts);
  const { sends, usedBy } = cardConnections(groups, c.id);
  const conn = el("ul", { class: "conn" });
  if (usedBy.length > 0) {
    const li = el("li", null, "← Used by ");
    usedBy.forEach((id, i) => li.append(i > 0 ? ", " : "", el("b", null, names.get(id) ?? id)));
    conn.append(li);
  }
  for (const g of sends) {
    const li = el("li", null, "→ Sends to ", el("b", null, names.get(g.to) ?? g.to));
    for (const line of pillLines(g)) li.append(" ", el("span", { class: "c" }, line));
    conn.append(li);
  }
  return el(
    "a",
    { class: `card${needsAttention(counts) ? " warn" : ""}`, href: componentHref(c.id), "data-c": c.id },
    el("h2", { title: c.name }, c.name),
    el("p", { class: "sum", title: c.summary }, c.summary),
    statusBar(counts, "stk", "flex"),
    el("div", { class: "cnt" }, ...(labels.length > 0 ? labels.map((l) => chip(l.status, l.text)) : [chip("skipped", "No behaviours")])),
    conn.childElementCount > 0 ? conn : null,
  );
}

function mapArea(/** @type {any} */ map) {
  const groups = connectionGroups(map);
  const names = new Map(map.components.map((/** @type {any} */ c) => [c.id, c.name]));
  const drawn = layout(map, groups);
  const wrap = el("div", { class: "mapwrap" });
  wrap.style.width = `${drawn.width}px`;
  wrap.style.height = `${drawn.height}px`;

  const lines = svg("svg", { width: String(drawn.width), height: String(drawn.height), viewBox: `0 0 ${drawn.width} ${drawn.height}`, "aria-hidden": "true" });
  const defs = svg("defs", {});
  for (const [id, cls] of [["gb-arrow", "mk"], ["gb-arrow-lit", "mkl"]]) {
    const marker = svg("marker", { id: String(id), viewBox: "0 0 10 10", refX: "8", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto" });
    marker.append(svg("path", { class: String(cls), d: "M0,0L10,5L0,10z" }));
    defs.append(marker);
  }
  lines.append(defs);
  wrap.append(lines);

  for (const edge of drawn.edges) {
    const group = groups.find((g) => g.from === edge.from && g.to === edge.to);
    const many = (group?.connections.length ?? 0) > 1;
    lines.append(svg("path", { class: `ln${many ? " many" : ""}`, d: edge.path, "data-from": edge.from, "data-to": edge.to }));
    const pill = el("span", { class: "pill", "aria-hidden": "true", "data-from": edge.from, "data-to": edge.to });
    pill.style.left = `${edge.label.x}px`;
    pill.style.top = `${edge.label.y}px`;
    for (const line of group ? pillLines(group) : []) pill.append(el("span", null, line));
    wrap.append(pill);
  }

  wrap.append(el("h2", { class: "sec" }, `Components · ${map.components.length}`));
  // Cards in reading order: by layer, then left to right.
  const ordered = [...map.components].sort((a, b) => {
    const pa = /** @type {any} */ (drawn.cards.get(a.id));
    const pb = /** @type {any} */ (drawn.cards.get(b.id));
    return pa.layer - pb.layer || pa.index - pb.index;
  });
  for (const c of ordered) {
    const at = /** @type {any} */ (drawn.cards.get(c.id));
    const node = card(c, groups, /** @type {Map<string, string>} */ (names));
    node.style.left = `${at.x}px`;
    node.style.top = `${at.y}px`;
    wrap.append(node);
  }
  return el("section", { class: "maparea", "aria-label": "Components and their connections" }, wrap, legend());
}

function gapsList(/** @type {any} */ map) {
  const aside = el("aside", { class: "gaps", "aria-label": "Gaps" });
  for (const section of gapSections(map)) {
    const list = el("ul");
    if (section.items.length === 0) list.append(el("li", { class: "empty" }, `None found in ${map.repo}.`));
    for (const item of section.items) {
      const status = item.kind === "unverified-behaviour" ? chip("unverified", `${STATUS_MARK.unverified.symbol} unverified`) : null;
      const link = el(
        "a",
        { href: item.href, ...(item.component === undefined ? {} : { "data-c": item.component }) },
        item.who !== undefined || status ? el("span", { class: "who" }, item.who ?? "", status) : null,
        el("span", { class: item.mono ? "mono" : "" }, item.text),
        item.note ? el("small", { class: item.noteMono ? "mono" : "" }, item.note) : null,
      );
      list.append(el("li", null, link));
    }
    const badge = el("span", { class: `badge${section.warn ? " warn" : ""}` }, String(section.items.length));
    aside.append(el("section", { class: "gp" }, el("h2", null, section.title, badge), list));
  }
  return aside;
}

/** Lights `id`'s card, its arrows and the gaps that name it, and dims what isn't connected to it; null clears. */
function highlight(/** @type {string | null} */ id) {
  const near = new Set(id === null ? [] : [id]);
  if (id !== null) {
    for (const p of app.querySelectorAll(".ln")) {
      const from = p.getAttribute("data-from") ?? "";
      const to = p.getAttribute("data-to") ?? "";
      if (from === id) near.add(to);
      if (to === id) near.add(from);
    }
  }
  for (const c of app.querySelectorAll(".mapwrap .card")) {
    const cid = c.getAttribute("data-c");
    c.classList.toggle("lit", id !== null && cid === id);
    c.classList.toggle("dim", id !== null && !near.has(cid ?? ""));
  }
  for (const e of app.querySelectorAll(".ln, .pill")) {
    const on = id !== null && (e.getAttribute("data-from") === id || e.getAttribute("data-to") === id);
    e.classList.toggle("lit", on);
    e.classList.toggle("dim", id !== null && !on);
  }
  for (const g of app.querySelectorAll(".gaps a")) g.classList.toggle("lit", id !== null && g.getAttribute("data-c") === id);
}

/** Marks the card or gap the location hash opens; the open component's card keeps its accent ring. */
function markOpened(/** @type {string | null} */ open) {
  const hash = location.hash;
  for (const a of app.querySelectorAll(".card, .gaps a")) {
    const href = a.getAttribute("href") ?? "";
    const current = hash !== "" && (hash === href || (a.classList.contains("card") && hash.startsWith(`${href}/`)));
    if (current) a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
    if (a.classList.contains("card")) a.classList.toggle("sel", open !== null && a.getAttribute("data-c") === open);
  }
}

const ARROW = "M2 8h11M9 4l4 4-4 4";
const arrow = () => {
  const s = svg("svg", { width: "16", height: "16", viewBox: "0 0 16 16", "aria-hidden": "true" });
  s.append(svg("path", { d: ARROW, fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" }));
  return s;
};

/** One side of the in → component → out strip. */
function ioBox(/** @type {string} */ title, /** @type {{ name: string, type: string }[]} */ items) {
  const box = el("div", { class: "io" }, el("h4", null, title));
  if (items.length === 0) box.append(el("div", { class: "none" }, "None stated"));
  for (const p of items) box.append(el("div", null, el("b", null, p.name), el("code", null, p.type)));
  return box;
}

/** The component panel: summary, counts, the in → out strip, connections and behaviours with their marks. */
function panel(/** @type {NonNullable<ReturnType<typeof panelModel>>} */ p, /** @type {string | undefined} */ behaviour) {
  const close = el("button", { class: "x", type: "button", "data-close": "" }, "Close ", el("kbd", { class: "kb" }, "Esc"), el("span", { class: "xs", "aria-hidden": "true" }, "✕"));
  const crumb = el("nav", { class: "crumb", "aria-label": "Where you are" }, el("a", { href: "#/", "data-close": "" }, el("span", { class: "back", "aria-hidden": "true" }, "‹ "), "Map"), el("span", { "aria-hidden": "true" }, "›"), el("span", { class: "here", "aria-current": "page" }, p.name), close);

  const conns = el("div", { class: "cxs" });
  if (p.connections.length === 0) conns.append(el("p", { class: "none" }, "No connections to other components."));
  for (const k of p.connections) {
    conns.append(
      el(
        "a",
        { class: "cx", href: k.href, "data-c": k.other, title: k.type },
        el("span", { class: "dir", "aria-hidden": "true" }, k.symbol),
        el("span", null, `${k.verb} `, el("b", null, k.otherName), `: ${k.carries}`),
        el("span", { class: "go", "aria-hidden": "true" }, "›"),
      ),
    );
  }

  const list = el("ul", { class: "behs" });
  for (const b of p.behaviours) {
    const li = el(
      "li",
      { class: `beh ${b.status}${b.attention ? " warn" : ""}`, "data-b": b.id, ...(b.id === behaviour ? { "aria-current": "true" } : {}) },
      el("div", { class: "r" }, chip(b.status, b.label), el("small", null, b.note)),
      b.attention ? el("b", null, b.text) : el("span", null, b.text),
    );
    list.append(li);
  }

  return el(
    "aside",
    { class: "drawer", "aria-labelledby": "panel-title", "data-c": p.id },
    crumb,
    el("h2", { class: "dh", id: "panel-title" }, p.name),
    el("p", { class: "sum" }, p.summary),
    el("div", { class: "cnt" }, ...(p.labels.length > 0 ? p.labels.map((l) => chip(l.status, l.text)) : [chip("skipped", "No behaviours")])),
    statusBar(p.counts, "stk", "flex"),
    el("h3", { class: "sh" }, "Goes in → comes out"),
    el("div", { class: "strip" }, ioBox("In", p.inputs), el("div", { class: "mid" }, arrow(), el("span", null, p.name), arrow()), ioBox("Out", p.outputs)),
    el("h3", { class: "sh" }, "Connections ", el("span", null, String(p.connections.length))),
    conns,
    el("h3", { class: "sh" }, "Behaviours · unverified first ", el("span", null, String(p.behaviours.length))),
    p.behaviours.length > 0 ? list : el("p", { class: "none" }, "No behaviours stated."),
  );
}

/** The page's state: the map, the route the panel shows and the route before it. */
const state = { /** @type {any} */ map: null, /** @type {ReturnType<typeof parseRoute>} */ route: { view: "map" }, fromMap: false, drawn: false };

/** Draws what the location hash opens: the whole map, or the map with a component's panel beside it. */
function render(/** @type {{ focus: boolean }} */ { focus }) {
  const before = state.route;
  const route = parseRoute(location.hash, state.map);
  state.route = route;
  // A link that opens straight to a panel has no map behind it in this tab's history to go back to.
  if (route.view === "component" && (before.view === "map" || before.id !== route.id)) state.fromMap = state.drawn && before.view === "map";
  state.drawn = true;
  const body = /** @type {HTMLElement} */ (app.querySelectorAll(".body")[0]);
  const slot = /** @type {HTMLElement} */ (app.querySelectorAll(".panelslot")[0]);
  const open = route.view === "component" ? route.id : null;
  markOpened(open);
  body.classList.toggle("open", open !== null);
  if (route.view === "map") {
    slot.replaceChildren();
    if (focus && before.view === "component") {
      const card = [...app.querySelectorAll(".mapwrap .card")].find((c) => c.getAttribute("data-c") === before.id);
      /** @type {HTMLElement | undefined} */ (card)?.focus();
    }
    return;
  }
  const next = panel(/** @type {NonNullable<ReturnType<typeof panelModel>>} */ (panelModel(state.map, route.id)), route.behaviour);
  // Moving from one component to another swaps the panel in place; only opening it slides it in.
  next.classList.toggle("still", before.view === "component");
  slot.replaceChildren(next);
  const marked = [...next.querySelectorAll(".beh")].find((b) => b.getAttribute("aria-current") === "true");
  if (marked && typeof marked.scrollIntoView === "function") marked.scrollIntoView({ block: "nearest" });
  if (focus) /** @type {HTMLElement} */ (next.querySelectorAll(".x")[0]).focus();
}

/** Esc, Close and the "Map" link return to the map: one step back when the panel was opened from it. */
function closePanel() {
  if (state.route.view !== "component") return;
  if (state.fromMap) history.back();
  else location.hash = "#/";
}

function wire() {
  const target = (/** @type {Event} */ e) => /** @type {Element | null} */ (e.target instanceof Element ? e.target.closest(".card[data-c], .gaps a") : null);
  const on = (/** @type {Event} */ e) => {
    const t = target(e);
    if (t) highlight(t.getAttribute("data-c"));
  };
  const off = (/** @type {Event} */ e) => {
    const t = target(e);
    const next = /** @type {any} */ (e).relatedTarget;
    if (t && !(next instanceof Element && t.contains(next))) highlight(null);
  };
  app.addEventListener("pointerover", on);
  app.addEventListener("pointerout", off);
  app.addEventListener("focusin", on);
  app.addEventListener("focusout", off);
  window.addEventListener("hashchange", () => render({ focus: true }));
  app.addEventListener("click", (e) => {
    const t = e.target instanceof Element ? e.target.closest("[data-close]") : null;
    if (!t || state.route.view !== "component") return;
    e.preventDefault();
    closePanel();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !e.defaultPrevented) closePanel();
  });
  render({ focus: false });
}

function showMissing(/** @type {string} */ message) {
  const screen = /** @type {DocumentFragment} */ (/** @type {HTMLTemplateElement} */ (document.getElementById("missing")).content.cloneNode(true));
  /** @type {HTMLElement} */ (screen.querySelector("pre")).textContent = message;
  app.replaceChildren(screen);
}

async function load() {
  let res;
  try {
    res = await fetch("map.json", { cache: "no-store" });
  } catch {
    return showMissing("The glassbox view server isn't answering: start it again with `glassbox view`.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return showMissing(body.error ?? `The map can't be loaded (${res.status}).`);
  const map = body;
  document.title = `glassbox · ${map.repo}`;
  state.map = map;
  app.replaceChildren(header(map), el("div", { class: "body" }, mapArea(map), gapsList(map), el("div", { class: "panelslot" })));
  wire();
}

load();
