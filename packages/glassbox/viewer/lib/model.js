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
      return { ...base, text: test ? `${test.file} › ${test.name}` : gap.ref, mono: false };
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
 * What the location hash opens: the whole map, or a component's panel (with the behaviour a
 * `#/c/<c>/b/<b>` route names). A route to a component the map doesn't have opens the map.
 * @param {string} hash
 * @param {{ components: { id: string }[] }} map
 * @returns {{ view: "map" } | { view: "component", id: string, behaviour?: string }}
 */
export function parseRoute(hash, map) {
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
  if (!map.components.some((c) => c.id === id)) return { view: "map" };
  return behaviour === undefined ? { view: "component", id } : { view: "component", id, behaviour };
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
