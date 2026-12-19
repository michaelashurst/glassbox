// What the whole-map page shows, worked out from map.json alone: counts by status, connections
// grouped by pair, the gaps by kind in plain words, and the route each card and gap opens.
// Plain browser JavaScript with no imports from outside viewer/, so the page and Vitest share it.

/** The behaviour statuses, in the order bars and counts show them. */
export const STATUSES = /** @type {const} */ (["verified", "failing", "skipped", "unverified"]);

/** Each status as a symbol and a word, so it is never shown by colour alone. */
export const STATUS_MARK = {
  verified: { symbol: "✓", word: "verified", legend: "Verified" },
  failing: { symbol: "✗", word: "failing", legend: "Failing" },
  skipped: { symbol: "–", word: "skipped", legend: "Skipped" },
  unverified: { symbol: "!", word: "unverified", legend: "Unverified: no test" },
};

/**
 * How many behaviours have each status, and how many there are.
 * @param {readonly { status: string }[]} behaviours
 */
export function statusCounts(behaviours) {
  const counts = { verified: 0, failing: 0, skipped: 0, unverified: 0, total: behaviours.length };
  for (const b of behaviours) if (b.status in STATUS_MARK) counts[/** @type {keyof typeof STATUS_MARK} */ (b.status)]++;
  return counts;
}

/** True when a component has a behaviour that is unverified or failing: its card gets the amber edge. */
export const needsAttention = (/** @type {ReturnType<typeof statusCounts>} */ counts) => counts.unverified > 0 || counts.failing > 0;

/** The counts a card shows, one per status that has any, as `✓ 4 verified`, `! 1 unverified`. */
export function countLabels(/** @type {ReturnType<typeof statusCounts>} */ counts) {
  return STATUSES.filter((s) => counts[s] > 0).map((s) => ({ status: s, text: `${STATUS_MARK[s].symbol} ${counts[s]} ${STATUS_MARK[s].word}` }));
}

const compare = (/** @type {string} */ a, /** @type {string} */ b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The connections between components, one group per (from, to) pair, sorted by from then to; each
 * group's connections sorted by id. A connection whose end is not a component of the map is left out.
 * @param {{ components: { id: string }[], connections: { id: string, from: string, to: string, carries: string }[] }} map
 */
export function connectionGroups(map) {
  const known = new Set(map.components.map((c) => c.id));
  /** @type {Map<string, { from: string, to: string, connections: typeof map.connections }>} */
  const groups = new Map();
  for (const c of [...map.connections].sort((a, b) => compare(a.id, b.id))) {
    if (!known.has(c.from) || !known.has(c.to)) continue;
    const key = `${c.from}\n${c.to}`;
    if (!groups.has(key)) groups.set(key, { from: c.from, to: c.to, connections: [] });
    groups.get(key)?.connections.push(c);
  }
  return [...groups.values()].sort((a, b) => compare(a.from, b.from) || compare(a.to, b.to));
}

/** The text of a connection group's label pill: each thing it carries, one per line. */
export const pillLines = (/** @type {{ connections: { carries: string }[] }} */ group) => group.connections.map((c) => c.carries);

/** `path#symbol` of an evidence ref, without its hash. */
export const refName = (/** @type {string} */ ref) => ref.replace(/@[0-9a-f]{6}$/, "");

const refPath = (/** @type {string} */ ref) => ref.split("#")[0];

/**
 * The component a gap is about, if any: the owner of a behaviour, or the component whose code,
 * inputs, outputs or behaviours cite the ref, else the one whose code holds the ref's file.
 * @param {any} map
 * @param {{ kind: string, ref?: string }} gap
 * @returns {string | undefined}
 */
export function gapComponent(map, gap) {
  const ref = gap.ref;
  if (ref === undefined) return undefined;
  /** @type {any[]} */
  const components = map.components;
  const owner = components.find((c) => c.behaviours.some((/** @type {any} */ b) => b.id === ref));
  if (owner) return owner.id;
  if (!ref.includes("#")) return undefined;
  const cites = (/** @type {any} */ c) =>
    c.code.includes(ref) || [...c.inputs, ...c.outputs, ...c.behaviours].some((/** @type {any} */ x) => x.evidence.includes(ref));
  const citing = components.find(cites);
  if (citing) return citing.id;
  const file = refPath(ref);
  return components.find((c) => c.code.some((/** @type {string} */ r) => refPath(r) === file))?.id;
}

/** The gap kinds in the order the list shows them, with their headings and what an empty list says. */
export const GAP_KINDS = [
  { kind: "unverified-behaviour", title: "Behaviours no test checks", always: true, warn: true },
  { kind: "test-verifies-nothing-stated", title: "Tests that verify nothing stated", always: true, warn: true },
  { kind: "uncovered-code", title: "Code no test runs", always: false, warn: false },
  { kind: "stale-evidence", title: "Evidence whose code has changed", always: false, warn: false },
  { kind: "open-question", title: "Open questions", always: false, warn: false },
];

/** The route a card opens. */
export const componentHref = (/** @type {string} */ id) => `#/c/${encodeURIComponent(id)}`;

/** The route a behaviour opens. */
export const behaviourHref = (/** @type {string} */ component, /** @type {string} */ behaviour) =>
  `#/c/${encodeURIComponent(component)}/b/${encodeURIComponent(behaviour)}`;

/** The route a test opens (a test that verifies nothing stated, from the gaps list). */
export const testHref = (/** @type {string} */ id) => `#/t/${encodeURIComponent(id)}`;

/**
 * The gaps list: a section per kind (see GAP_KINDS), then the files in no component. Each item has
 * its `component` (for highlighting), the `href` it opens, a `who` line, its `text`, a `note` and
 * whether `text` is code (`mono`). Sections that are not `always` shown are left out when empty.
 * @param {any} map
 */
export function gapSections(map) {
  /** @type {Map<string, any>} */
  const behaviours = new Map();
  for (const c of map.components) for (const b of c.behaviours) behaviours.set(b.id, { component: c, behaviour: b });
  /** @type {Map<string, any>} */
  const tests = new Map(map.tests.map((/** @type {any} */ t) => [t.id, t]));
  const names = new Map(map.components.map((/** @type {any} */ c) => [c.id, c.name]));

  const items = map.gaps.map((/** @type {any} */ gap, /** @type {number} */ index) => {
    const component = gapComponent(map, gap);
    const who = component === undefined ? undefined : names.get(component);
    const base = { kind: gap.kind, index, component, who, note: gap.note, href: component === undefined ? `#/gap/${index}` : componentHref(component) };
    if (gap.kind === "unverified-behaviour") {
      const found = behaviours.get(gap.ref);
      return found
        ? { ...base, text: found.behaviour.text, mono: false, href: behaviourHref(found.component.id, found.behaviour.id) }
        : { ...base, text: gap.ref, mono: true };
    }
    if (gap.kind === "test-verifies-nothing-stated") {
      const test = tests.get(gap.ref);
      return test
        ? { ...base, text: `${test.file} › ${test.name}`, mono: false, href: testHref(test.id) }
        : { ...base, text: gap.ref, mono: false };
    }
    if (gap.kind === "open-question") {
      return { ...base, text: gap.note, note: gap.ref === undefined ? undefined : gap.ref, noteMono: gap.ref !== undefined };
    }
    return { ...base, text: gap.ref === undefined ? gap.note : refName(gap.ref), mono: gap.ref !== undefined };
  });

  const sections = [];
  for (const k of GAP_KINDS) {
    const list = items.filter((/** @type {any} */ i) => i.kind === k.kind);
    if (list.length > 0 || k.always) sections.push({ kind: k.kind, title: k.title, warn: k.warn && list.length > 0, items: list });
  }
  const known = new Set(GAP_KINDS.map((k) => k.kind));
  const other = items.filter((/** @type {any} */ i) => !known.has(i.kind));
  if (other.length > 0) sections.push({ kind: "other", title: "Other gaps", warn: false, items: other });
  sections.push({
    kind: "unassigned",
    title: "Files in no component",
    warn: false,
    items: map.unassigned.map((/** @type {any} */ u, /** @type {number} */ i) => ({
      kind: "unassigned",
      index: i,
      component: undefined,
      who: undefined,
      text: u.file,
      mono: true,
      note: u.why,
      href: `#/file/${encodeURIComponent(u.file)}`,
    })),
  });
  return sections;
}

/**
 * What the location hash opens: the whole map, a component's panel, a behaviour's detail in that
 * panel (`#/c/<c>/b/<b>`), or a test's (`#/t/<test id>`). A route to a component or test the map
 * doesn't have opens the map; one to a behaviour the component doesn't have opens the component.
 * @param {string} hash
 * @param {{ components: { id: string, behaviours?: { id: string }[] }[], tests?: { id: string }[] }} map
 * @returns {{ view: "map" } | { view: "component", id: string, behaviour?: string } | { view: "test", id: string }}
 */
export function parseRoute(hash, map) {
  const t = /^#\/t\/([^/]+)\/?$/.exec(hash);
  if (t) {
    let id;
    try {
      id = decodeURIComponent(/** @type {string} */ (t[1]));
    } catch {
      return { view: "map" };
    }
    return (map.tests ?? []).some((x) => x.id === id) ? { view: "test", id } : { view: "map" };
  }
  const m = /^#\/c\/([^/]+)(?:\/b\/([^/]+))?\/?$/.exec(hash);
  if (!m) return { view: "map" };
  let id;
  let behaviour;
  try {
    id = decodeURIComponent(/** @type {string} */ (m[1]));
    behaviour = m[2] === undefined ? undefined : decodeURIComponent(m[2]);
  } catch {
    return { view: "map" };
  }
  const c = map.components.find((x) => x.id === id);
  if (!c) return { view: "map" };
  const known = behaviour !== undefined && (c.behaviours ?? []).some((b) => b.id === behaviour);
  return known ? { view: "component", id, behaviour: /** @type {string} */ (behaviour) } : { view: "component", id };
}

/** The order the panel lists behaviours in: the ones that need attention first. */
export const PANEL_ORDER = /** @type {const} */ (["unverified", "failing", "skipped", "verified"]);

/** What carries says, as the rest of a sentence: "Each key" becomes "each key", "URL text" stays. */
const midSentence = (/** @type {string} */ s) => (/^[A-Z](?![A-Z])/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/**
 * Everything a component's panel shows, from map.json alone: its summary, counts, inputs and
 * outputs, every connection in and out (sends first, each linking to the other component), and its
 * behaviours with their marks, unverified, failing and skipped before verified, map order within each.
 * @param {any} map
 * @param {string} id
 */
export function panelModel(map, id) {
  /** @type {any} */
  const c = map.components.find((/** @type {any} */ x) => x.id === id);
  if (!c) return undefined;
  const names = new Map(map.components.map((/** @type {any} */ x) => [x.id, x.name]));
  const counts = statusCounts(c.behaviours);
  const byId = (/** @type {any} */ a, /** @type {any} */ b) => compare(a.id, b.id);
  /** @type {any[]} */
  const conns = map.connections.filter((/** @type {any} */ k) => names.has(k.from) && names.has(k.to));
  const line = (/** @type {any} */ k, /** @type {"out" | "in"} */ dir) => {
    const other = dir === "out" ? k.to : k.from;
    return {
      id: k.id,
      dir,
      symbol: dir === "out" ? "→" : "←",
      verb: dir === "out" ? "Sends to" : "Used by",
      other,
      otherName: names.get(other) ?? other,
      carries: midSentence(k.carries),
      type: k.type,
      href: componentHref(other),
    };
  };
  const rank = (/** @type {string} */ s) => {
    const i = PANEL_ORDER.indexOf(/** @type {any} */ (s));
    return i === -1 ? PANEL_ORDER.length : i;
  };
  const behaviours = c.behaviours
    .map((/** @type {any} */ b, /** @type {number} */ i) => ({ b, i }))
    .sort((/** @type {any} */ x, /** @type {any} */ y) => rank(x.b.status) - rank(y.b.status) || x.i - y.i)
    .map(({ b }) => {
      const mark = STATUS_MARK[/** @type {keyof typeof STATUS_MARK} */ (b.status)];
      const tests = b.verified_by.length;
      const word = mark ? mark.word.charAt(0).toUpperCase() + mark.word.slice(1) : b.status;
      return {
        id: b.id,
        href: behaviourHref(c.id, b.id),
        status: b.status,
        label: mark ? `${mark.symbol} ${word}` : word,
        text: b.text,
        note: b.status === "unverified" || tests === 0 ? "No test checks this behaviour" : `${tests} ${tests === 1 ? "test" : "tests"}`,
        attention: b.status === "unverified" || b.status === "failing",
      };
    });
  return {
    id: c.id,
    name: c.name,
    summary: c.summary,
    counts,
    labels: countLabels(counts),
    inputs: c.inputs.map((/** @type {any} */ p) => ({ id: p.id, name: p.name, type: p.type })),
    outputs: c.outputs.map((/** @type {any} */ p) => ({ id: p.id, name: p.name, type: p.type })),
    connections: [
      ...conns.filter((k) => k.from === id).sort(byId).map((k) => line(k, "out")),
      ...conns.filter((k) => k.to === id && k.from !== id).sort(byId).map((k) => line(k, "in")),
    ],
    behaviours,
  };
}

/** Each test result as a symbol, a word and a colour class (the behaviour status it rolls up to). */
export const TEST_MARK = {
  passed: { symbol: "✓", word: "Passed", status: "verified" },
  failed: { symbol: "✗", word: "Failed", status: "failing" },
  skipped: { symbol: "–", word: "Skipped", status: "skipped" },
};

/** What a test's mark says when its status is not one the map knows, or the map has no such test. */
const UNKNOWN_TEST = { symbol: "?", word: "Not in the map's tests", status: "unverified" };

const testMark = (/** @type {string} */ s) => TEST_MARK[/** @type {keyof typeof TEST_MARK} */ (s)] ?? UNKNOWN_TEST;

/** The headline mark of a behaviour's detail: its status in a symbol and a sentence. */
export const BEHAVIOUR_HEADLINE = {
  verified: "✓ Verified: every test that checks it passes",
  failing: "✗ Failing: a test fails",
  skipped: "– Skipped: every test that checks it is skipped",
  unverified: "! Unverified: no test checks it",
};

/** Failed first, then skipped, then passed: the cases that need attention head a group. */
const TEST_ORDER = ["failed", "skipped", "passed"];

/**
 * The tests a `verified_by` ref stands for in the map's `tests`: the one test with that id, or for a
 * group, `<file>::<describe path> › *`, every test in that file whose name starts `<describe path> › `.
 * @param {{ tests: any[] }} map
 * @param {string} ref
 */
export function expandTestRef(map, ref) {
  const group = /^(.*?)::(.*) › \*$/.exec(ref);
  if (!group) return { group: false, tests: map.tests.filter((t) => t.id === ref) };
  const [, file, path] = /** @type {string[]} */ (group);
  return { group: true, tests: map.tests.filter((t) => t.file === file && String(t.name).startsWith(`${path} › `)) };
}

/** One test as a row: its name, file, status as a word, symbol and colour. */
const testRow = (/** @type {any} */ t) => {
  const mark = testMark(t.status);
  // A test whose coverage is its whole class's links to code less firmly: it is said in words, not only by colour.
  const weak = t.coverage === "per-class";
  return { id: t.id, name: t.name, file: t.file, result: t.status, symbol: mark.symbol, word: weak ? `${mark.word} · class-wide coverage` : mark.word, status: mark.status, ...(weak ? { weak } : {}) };
};

/**
 * Each test or group a behaviour cites, as the detail lists it. A group has its cases (failed,
 * skipped, then passed, map order within each), how many there are and how many passed, failed and
 * skipped, counted from the map's tests; a ref the map's tests don't hold is marked so.
 * @param {any} map
 * @param {readonly string[]} refs
 */
export function testEntries(map, refs) {
  return refs.map((ref) => {
    const { group, tests } = expandTestRef(map, ref);
    if (!group) {
      const t = tests[0];
      return t ? { kind: "test", ref, ...testRow(t) } : { kind: "test", ref, id: ref, name: ref, file: "", result: "missing", ...UNKNOWN_TEST };
    }
    const counts = { passed: 0, failed: 0, skipped: 0 };
    for (const t of tests) if (t.status in counts) counts[/** @type {keyof typeof counts} */ (t.status)]++;
    const rank = (/** @type {any} */ t) => (TEST_ORDER.indexOf(t.status) + 4) % 4;
    const cases = tests.map((t, i) => ({ t, i })).sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i).map(({ t }) => testRow(t));
    const status = counts.failed > 0 ? "failing" : cases.length > 0 && counts.skipped === cases.length ? "skipped" : cases.length > 0 ? "verified" : "unverified";
    const order = counts.failed > 0 ? /** @type {const} */ (["failed", "passed", "skipped"]) : /** @type {const} */ (["passed", "failed", "skipped"]);
    const summary = order.map((s) => ({
      status: counts[s] > 0 ? TEST_MARK[s].status : "skipped",
      text: `${counts[s] > 0 ? `${TEST_MARK[s].symbol} ` : ""}${counts[s]} ${s}`,
    }));
    return { kind: "group", ref, name: ref, status, cases, counts, summary, size: `group · ${cases.length} ${cases.length === 1 ? "case" : "cases"}` };
  });
}

/** An evidence ref as the detail heads its code: file, symbol, and whether it was filled from coverage. */
export function evidenceEntry(/** @type {string} */ ref, /** @type {readonly string[]} */ fromCoverage) {
  const name = refName(ref);
  const hash = name.indexOf("#");
  return {
    ref,
    path: hash < 0 ? name : name.slice(0, hash),
    symbol: hash < 0 ? "" : name.slice(hash + 1),
    fromCoverage: fromCoverage.includes(ref),
  };
}

/**
 * Everything a behaviour's detail shows, from map.json alone: the component it belongs to (for the
 * breadcrumb), its words and status, each evidence ref (the code comes from /code), and each test
 * or group in `verified_by`. Undefined when the component or behaviour isn't in the map.
 * @param {any} map
 * @param {string} componentId
 * @param {string} behaviourId
 */
export function behaviourModel(map, componentId, behaviourId) {
  const c = map.components.find((/** @type {any} */ x) => x.id === componentId);
  const b = c?.behaviours.find((/** @type {any} */ x) => x.id === behaviourId);
  if (!b) return undefined;
  const fromCoverage = b.fromCoverage ?? [];
  return {
    id: b.id,
    component: { id: c.id, name: c.name, href: componentHref(c.id) },
    text: b.text,
    status: b.status,
    headline: BEHAVIOUR_HEADLINE[/** @type {keyof typeof BEHAVIOUR_HEADLINE} */ (b.status)] ?? b.status,
    evidence: b.evidence.map((/** @type {string} */ r) => evidenceEntry(r, fromCoverage)),
    fromCoverage: fromCoverage.length > 0,
    tests: testEntries(map, b.verified_by),
  };
}

/**
 * What a test's detail shows (a test that verifies nothing stated, from the gaps list): its name,
 * file, status, the behaviours it verifies and the code it covers. Undefined when the map has no such test.
 * @param {any} map
 * @param {string} id
 */
export function testModel(map, id) {
  const t = map.tests.find((/** @type {any} */ x) => x.id === id);
  if (!t) return undefined;
  const names = new Map(map.components.flatMap((/** @type {any} */ c) => c.behaviours.map((/** @type {any} */ b) => [b.id, { text: b.text, href: behaviourHref(c.id, b.id) }])));
  return {
    ...testRow(t),
    verifies: (t.verifies ?? []).map((/** @type {string} */ v) => ({ id: v, ...(names.get(v) ?? { text: v, href: undefined }) })),
    covers: t.covers.map((/** @type {string} */ r) => evidenceEntry(r, [])),
  };
}

/**
 * What the detail says when a ref's code can't be shown: the reason /code gave (without its
 * "The code can't be loaded:" lead), or that the server isn't answering.
 * @param {number | undefined} status the HTTP status, or undefined when the request failed
 * @param {{ error?: string } | undefined} body
 */
export function codeProblem(status, body) {
  if (status === undefined) return "The glassbox view server isn't answering: start it again with `glassbox view`.";
  const said = (body?.error ?? "").replace(/^The code can't be loaded:\s*/, "").trim();
  if (said !== "") return said;
  return `The server answered ${status}.`;
}

/**
 * Who a component sends to and is used by, for the list on each card (the phone's view of the arrows).
 * @param {ReturnType<typeof connectionGroups>} groups
 * @param {string} id
 */
export function cardConnections(groups, id) {
  return {
    sends: groups.filter((g) => g.from === id),
    usedBy: groups.filter((g) => g.to === id).map((g) => g.from),
  };
}
