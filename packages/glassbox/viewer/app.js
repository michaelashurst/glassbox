// glassbox view: the whole map. Reads map.json from the local server and draws the header, every
// component as a card, every connection as an arrow with its label pill, and the gaps beside it.
// Everything shown comes from the map; the logic lives in lib/ and is tested with Vitest.
import { layout } from "./lib/layout.js";
import {
  STATUSES, STATUS_MARK, cardConnections, componentHref, connectionGroups, countLabels, gapSections,
  needsAttention, pillLines, statusCounts,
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

/** Marks the card or gap the location hash opens. The component panel that opens with it comes later. */
function markOpened() {
  const hash = location.hash;
  for (const a of app.querySelectorAll(".card, .gaps a")) {
    const href = a.getAttribute("href") ?? "";
    const open = hash !== "" && (hash === href || (a.classList.contains("card") && hash.startsWith(`${href}/`)));
    if (open) a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
  }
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
  window.addEventListener("hashchange", markOpened);
  markOpened();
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
  app.replaceChildren(header(map), el("div", { class: "body" }, mapArea(map), gapsList(map)));
  wire();
}

load();
