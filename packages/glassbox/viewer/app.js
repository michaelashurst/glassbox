// glassbox view: the whole map. Reads map.json from the local server and draws the header, every
// component as a card, every connection as an arrow with its label pill, and the gaps beside it.
// The location hash opens a panel beside the map: a component's (#/c/<component>), a behaviour's
// detail with its cited code and tests (#/c/<component>/b/<behaviour>), or a test's (#/t/<test>).
// Everything shown comes from the map and /code; the logic lives in lib/ and is tested with Vitest.
import { SHOWN_LINES, colourLines, lineSpan } from "./lib/code.js";
import { layout } from "./lib/layout.js";
import {
  STATUSES, STATUS_MARK, behaviourModel, cardConnections, codeProblem, componentHref, connectionGroups, countLabels, gapSections,
  needsAttention, panelModel, parseRoute, pillLines, statusCounts, testEntries, testModel,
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

/** Marks the card or gap the location hash opens; the open component's card keeps its accent ring (a behaviour's too). */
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
      el(
        "a",
        { class: "bl", href: b.href },
        el("span", { class: "r" }, chip(b.status, b.label), el("small", null, b.note)),
        b.attention ? el("b", null, b.text) : el("span", null, b.text),
      ),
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

/** /code's answer for each ref, asked once per page load: the code, or why it can't be shown. */
const codeCache = new Map();

/** @returns {Promise<{ ok: true, code: { path: string, startLine: number, endLine: number, text: string, stale: boolean } } | { ok: false, message: string }>} */
function loadCode(/** @type {string} */ ref) {
  if (!codeCache.has(ref)) {
    codeCache.set(
      ref,
      (async () => {
        let res;
        try {
          res = await fetch(`code?ref=${encodeURIComponent(ref)}`, { cache: "no-store" });
        } catch {
          return { ok: false, message: codeProblem(undefined, undefined) };
        }
        const body = await res.json().catch(() => undefined);
        if (!res.ok || !body || typeof body.text !== "string") return { ok: false, message: codeProblem(res.status, body) };
        return { ok: true, code: body };
      })(),
    );
  }
  return codeCache.get(ref);
}

/** The cited code as numbered, coloured lines; past SHOWN_LINES the rest waits behind a "more lines" button. */
function codeBlock(/** @type {{ path?: string, startLine: number, endLine: number, text: string }} */ code) {
  const pre = el("pre", { class: "code", tabindex: "0" });
  const lines = colourLines(code.text, code.path);
  lines.forEach((tokens, n) => {
    const t = el("span", { class: "t" });
    for (const tok of tokens) t.append(tok.c === "" ? tok.t : el("span", { class: tok.c }, tok.t));
    pre.append(el("div", { class: n < SHOWN_LINES ? "l" : "l rest" }, el("span", { class: "n", "aria-hidden": "true" }, String(code.startLine + n)), t));
  });
  if (lines.length > SHOWN_LINES) {
    const rest = lines.length - SHOWN_LINES;
    const from = code.startLine + SHOWN_LINES;
    pre.append(el("button", { class: "more", type: "button", "data-more": "" }, `… ${rest} more ${rest === 1 ? "line" : "lines"} (${lineSpan(from, code.startLine + lines.length - 1).replace(/^lines? /, "")})`));
  }
  return pre;
}

/**
 * One evidence ref with its code: a header with the file, lines and symbol, marked when it was
 * filled from coverage or its code has changed since the map; the code loads from /code into it,
 * or it says plainly why the code can't be shown.
 */
function refBlock(/** @type {ReturnType<typeof import("./lib/model.js").evidenceEntry>} */ e, /** @type {string} */ context) {
  const slot = el("div", { class: "refslot", "data-ref": e.ref });
  const lines = el("span", { class: "mono lines" }, "loading…");
  const tags = el("span", { class: "tags" });
  if (e.fromCoverage) tags.append(el("span", { class: "tag cov", title: "No one cited this code; it is the code the tests ran" }, "from coverage"));
  const head = el("header", null, el("span", { class: "file mono" }, e.path), lines, el("span", { "aria-hidden": "true" }, "·"), el("span", { class: "mono" }, e.symbol), el("span", { class: "sp" }), tags);
  const box = el("div", { class: "ref" }, head, el("p", { class: "loading" }, "Loading the code…"));
  slot.append(box);
  loadCode(e.ref).then((r) => {
    if (!r.ok) {
      slot.replaceChildren(
        el(
          "div",
          { class: "cant", role: "note" },
          el("b", null, "Can't show this code."),
          " ",
          el("span", { class: "mono" }, `${e.path}#${e.symbol}`),
          e.fromCoverage ? " (from coverage)" : "",
          `: ${r.message} ${context}`,
        ),
      );
      return;
    }
    const code = r.code;
    lines.replaceChildren(lineSpan(code.startLine, code.endLine));
    const parts = [head];
    if (code.stale) {
      tags.append(el("span", { class: "tag stale", title: "The symbol's hash no longer matches the one the map cites" }, "⚠ code changed since the map"));
      parts.push(
        el(
          "p",
          { class: "warnbox" },
          el("b", null, "This is today's code, not the code the map was made from."),
          " It may no longer match what the map says or its test results. Run ",
          el("code", null, "glassbox map"),
          " again.",
        ),
      );
    }
    parts.push(codeBlock(code));
    box.replaceChildren(...parts);
  });
  return slot;
}

/** A test's mark: a dot with its symbol, and its status as a word, both in the status colour. */
const testMarks = (/** @type {{ status: string, symbol: string, word: string }} */ t) => [
  el("span", { class: `dot ${t.status}`, "aria-hidden": "true" }, t.symbol),
  el("span", { class: `st ${t.status}` }, t.word),
];

/** Each test or group a behaviour cites; a group opens to its cases. */
function testList(/** @type {ReturnType<typeof testEntries>} */ entries) {
  const out = el("div", { class: "tests" });
  for (const t of entries) {
    if (t.kind === "test") {
      const [dot, word] = testMarks(/** @type {any} */ (t));
      out.append(el("div", { class: "trow solo", "data-test": t.ref }, dot, el("span", { class: "tn mono" }, t.ref), word));
      continue;
    }
    const g = /** @type {any} */ (t);
    const summary = el(
      "summary",
      null,
      el("span", { class: "chev", "aria-hidden": "true" }, "›"),
      el(
        "span",
        { class: "tn" },
        el("code", { class: "mono" }, g.ref),
        el("small", null, g.size),
        el("span", { class: "sumline" }, ...g.summary.map((/** @type {any} */ s) => chip(s.status, s.text))),
      ),
    );
    const details = el("details", { class: `grp ${g.status}`, open: "", "data-test": g.ref }, summary);
    if (g.cases.length === 0) details.append(el("div", { class: "trow none" }, "The map's tests hold no case in this group."));
    for (const c of g.cases) {
      const [dot, word] = testMarks(c);
      details.append(el("div", { class: "trow" }, dot, el("span", { class: "tn mono", title: c.id }, c.name), word));
    }
    out.append(details);
  }
  return out;
}

/** The breadcrumb of a panel deeper than a component's: Map › … › here, and Close. */
function crumbTo(/** @type {(Node | string)[]} */ middle, /** @type {string} */ here) {
  const close = el("button", { class: "x", type: "button", "data-close": "" }, "Close ", el("kbd", { class: "kb" }, "Esc"), el("span", { class: "xs", "aria-hidden": "true" }, "✕"));
  return el(
    "nav",
    { class: `crumb${middle.length > 0 ? " deep" : ""}`, "aria-label": "Where you are" },
    el("a", { href: "#/", "data-close": "", class: "tomap" }, el("span", { class: "back", "aria-hidden": "true" }, "‹ "), "Map"),
    el("span", { class: "sep", "aria-hidden": "true" }, "›"),
    ...middle,
    el("span", { class: "here", "aria-current": "page", title: here }, here),
    close,
  );
}

/** A behaviour's detail: its words and mark, the code it cites and the tests that check it. */
function behaviourPanel(/** @type {NonNullable<ReturnType<typeof behaviourModel>>} */ b) {
  const crumb = crumbTo(
    [
      el("a", { href: b.component.href, class: "up" }, el("span", { class: "back", "aria-hidden": "true" }, "‹ "), b.component.name),
      el("span", { class: "sep", "aria-hidden": "true" }, "›"),
    ],
    b.text,
  );
  const code = el("div", { class: "refs" });
  for (const e of b.evidence) code.append(refBlock(e, "The tests below are still the map's record. Check the repo is the one the map was made from."));
  if (b.evidence.length === 0) code.append(el("p", { class: "none" }, "The map cites no code for this behaviour."));
  return el(
    "aside",
    { class: "drawer detail", "aria-labelledby": "panel-title", "data-c": b.component.id, "data-b": b.id },
    crumb,
    el("h2", { class: "bt", id: "panel-title" }, b.text),
    el("span", { class: `chip big ${b.status}` }, b.headline),
    el("h3", { class: "sh" }, "The code it is about"),
    code,
    b.fromCoverage ? el("p", { class: "note" }, "From coverage: the map does not say this code checks the behaviour. The tests listed below ran it.") : null,
    el("h3", { class: "sh" }, "Tests that check it ", el("span", null, String(b.tests.length))),
    b.tests.length > 0
      ? testList(b.tests)
      : el("div", { class: "nobox" }, el("b", null, "No test checks this behaviour."), " It is read from the code only, so a change here could break it without any test noticing."),
  );
}

/** A test's detail (a test that verifies nothing stated): its name, status, what it verifies and the code it ran. */
function testPanel(/** @type {NonNullable<ReturnType<typeof testModel>>} */ t) {
  const code = el("div", { class: "refs" });
  for (const e of t.covers) code.append(refBlock(e, "Check the repo is the one the map was made from."));
  if (t.covers.length === 0) code.append(el("p", { class: "none" }, t.result === "skipped" ? "It was skipped, so it ran no code." : "The map records no code this test ran."));
  const verifies = t.verifies.length === 0
    ? el("div", { class: "nobox" }, el("b", null, "This test verifies nothing the map states."), " It runs the code below, but no behaviour in the map says what it checks.")
    : el("ul", { class: "vlist" }, ...t.verifies.map((v) => el("li", null, v.href ? el("a", { href: v.href }, v.text) : v.text)));
  return el(
    "aside",
    { class: "drawer detail", "aria-labelledby": "panel-title", "data-t": t.id },
    crumbTo([], "Test"),
    el("h2", { class: "bt", id: "panel-title" }, t.name),
    el("p", { class: "file mono" }, t.file),
    el("span", { class: `chip big ${t.status}` }, `${t.symbol} ${t.word}`),
    el("h3", { class: "sh" }, "Behaviours it verifies ", el("span", null, String(t.verifies.length))),
    verifies,
    el("h3", { class: "sh" }, "The code it runs ", el("span", null, String(t.covers.length))),
    code,
  );
}

/** The page's state: the map, the route the panel shows and the route before it. */
const state = { /** @type {any} */ map: null, /** @type {ReturnType<typeof parseRoute>} */ route: { view: "map" }, fromMap: false, drawn: false };

/** Draws what the location hash opens: the whole map, or the map with a panel beside it. */
function render(/** @type {{ focus: boolean }} */ { focus }) {
  const before = state.route;
  const route = parseRoute(location.hash, state.map);
  state.route = route;
  // A link that opens straight to a panel has no map behind it in this tab's history to go back to.
  if (route.view !== "map" && JSON.stringify(route) !== JSON.stringify(before)) state.fromMap = state.drawn && before.view === "map";
  state.drawn = true;
  const body = /** @type {HTMLElement} */ (app.querySelectorAll(".body")[0]);
  const slot = /** @type {HTMLElement} */ (app.querySelectorAll(".panelslot")[0]);
  const open = route.view === "component" ? route.id : null;
  markOpened(open);
  body.classList.toggle("open", route.view !== "map");
  if (route.view === "map") {
    slot.replaceChildren();
    if (focus && before.view === "component") {
      const card = [...app.querySelectorAll(".mapwrap .card")].find((c) => c.getAttribute("data-c") === before.id);
      /** @type {HTMLElement | undefined} */ (card)?.focus();
    }
    return;
  }
  let next;
  if (route.view === "test") next = testPanel(/** @type {NonNullable<ReturnType<typeof testModel>>} */ (testModel(state.map, route.id)));
  else if (route.behaviour !== undefined) next = behaviourPanel(/** @type {NonNullable<ReturnType<typeof behaviourModel>>} */ (behaviourModel(state.map, route.id, route.behaviour)));
  else {
    // Back from a behaviour's detail to its component marks the behaviour it came from.
    const from = before.view === "component" && before.id === route.id ? before.behaviour : undefined;
    next = panel(/** @type {NonNullable<ReturnType<typeof panelModel>>} */ (panelModel(state.map, route.id)), from);
  }
  // Moving within the panel swaps it in place; only opening it slides it in.
  next.classList.toggle("still", before.view !== "map");
  slot.replaceChildren(next);
  const marked = [...next.querySelectorAll(".beh")].find((b) => b.getAttribute("aria-current") === "true");
  if (marked && typeof marked.scrollIntoView === "function") marked.scrollIntoView({ block: "nearest" });
  if (!focus) return;
  // Back from a behaviour, focus goes to its row; otherwise to Close.
  const link = marked?.querySelectorAll(".bl")[0];
  /** @type {HTMLElement} */ (link ?? next.querySelectorAll(".x")[0]).focus();
}

/** Esc, Close and the "Map" link return to the map: one step back when the panel was opened from it. */
function closePanel() {
  if (state.route.view === "map") return;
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
    const more = e.target instanceof Element ? e.target.closest("[data-more]") : null;
    if (more) {
      const pre = /** @type {HTMLElement | null} */ (more.closest("pre"));
      pre?.classList.add("all");
      pre?.focus();
      return;
    }
    const t = e.target instanceof Element ? e.target.closest("[data-close]") : null;
    if (!t || state.route.view === "map") return;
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
