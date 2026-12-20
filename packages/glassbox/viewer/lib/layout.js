// Where the whole map draws each card and arrow. Layered by connection direction (a component sits
// below every component that sends to it, cycles broken in id order), each layer ordered by its
// neighbours' places with ties broken by id, so the same map gives the same layout on every load.

/** Card size and spacing, in CSS pixels. */
export const SIZE = { width: 260, height: 148, gapX: 56, gapY: 150, pad: 48 };

const compare = (/** @type {string} */ a, /** @type {string} */ b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Each component's layer, from 0 at the top: one more than the deepest component that sends to it.
 * Edges that would close a cycle (found by a depth-first walk in id order) are not counted.
 * @param {readonly string[]} ids sorted
 * @param {readonly { from: string, to: string }[]} edges
 */
export function layers(ids, edges) {
  /** @type {Map<string, string[]>} */
  const out = new Map(ids.map((id) => [id, []]));
  for (const e of edges) if (e.from !== e.to) out.get(e.from)?.push(e.to);
  for (const list of out.values()) list.sort(compare);

  // Depth-first in id order: an edge to a component still on the walk's stack is a back edge.
  /** @type {Map<string, number>} */
  const state = new Map(); // 1 on the stack, 2 done
  /** @type {string[]} */
  const order = []; // finishing order
  const back = new Set();
  const visit = (/** @type {string} */ id) => {
    state.set(id, 1);
    for (const to of out.get(id) ?? []) {
      if (state.get(to) === 1) back.add(`${id}\n${to}`);
      else if (!state.has(to)) visit(to);
    }
    state.set(id, 2);
    order.push(id);
  };
  for (const id of ids) if (!state.has(id)) visit(id);

  /** @type {Map<string, number>} */
  const layer = new Map(ids.map((id) => [id, 0]));
  for (const id of order.reverse()) {
    for (const to of out.get(id) ?? []) {
      if (back.has(`${id}\n${to}`)) continue;
      layer.set(to, Math.max(layer.get(to) ?? 0, (layer.get(id) ?? 0) + 1));
    }
  }
  return layer;
}

/**
 * The order of the components in each layer: a few sweeps that sort each layer by the mean place of
 * its neighbours in the layer above (then below), keeping the current order, then id, on ties.
 * @param {Map<string, number>} layer
 * @param {readonly { from: string, to: string }[]} edges
 */
function orderLayers(layer, edges) {
  const depth = Math.max(0, ...layer.values()) + 1;
  /** @type {string[][]} */
  const rows = Array.from({ length: depth }, () => []);
  for (const [id, l] of [...layer].sort((a, b) => compare(a[0], b[0]))) rows[l]?.push(id);
  /** @type {Map<string, Set<string>>} */
  const near = new Map([...layer.keys()].map((id) => [id, new Set()]));
  for (const e of edges) {
    if (e.from === e.to) continue;
    near.get(e.from)?.add(e.to);
    near.get(e.to)?.add(e.from);
  }
  /** @type {Map<string, number>} */
  const place = new Map();
  const remember = () => rows.forEach((row) => row.forEach((id, i) => place.set(id, (i + 1) / (row.length + 1))));
  remember();
  const sortRow = (/** @type {number} */ r, /** @type {number} */ from) => {
    const row = rows[r] ?? [];
    const keyOf = (/** @type {string} */ id) => {
      const ps = [...(near.get(id) ?? [])].filter((n) => layer.get(n) === from).map((n) => place.get(n) ?? 0);
      return ps.length === 0 ? (place.get(id) ?? 0) : ps.reduce((a, b) => a + b, 0) / ps.length;
    };
    const keyed = row.map((id, i) => ({ id, i, key: keyOf(id) }));
    keyed.sort((a, b) => a.key - b.key || a.i - b.i || compare(a.id, b.id));
    rows[r] = keyed.map((k) => k.id);
    remember();
  };
  for (let sweep = 0; sweep < 4; sweep++) {
    for (let r = 1; r < depth; r++) sortRow(r, r - 1);
    for (let r = depth - 2; r >= 0; r--) sortRow(r, r + 1);
  }
  return rows;
}

/** @typedef {"top" | "bottom" | "left" | "right"} Side */
const NORMAL = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };

/**
 * The whole layout: the map's `width` and `height`, each card's `x`, `y` (top left) and `layer`, and
 * one `edge` per connection group with its SVG `path` (a cubic Bézier), the `label` point for its pill
 * and the `from` and `to` ids.
 * @param {{ components: { id: string }[] }} map
 * @param {readonly { from: string, to: string }[]} groups connection groups, one per (from, to) pair
 */
export function layout(map, groups) {
  const { width: W, height: H, gapX, gapY, pad } = SIZE;
  const ids = map.components.map((c) => c.id).sort(compare);
  const layer = layers(ids, groups);
  const rows = orderLayers(layer, groups);
  const widest = Math.max(1, ...rows.map((r) => r.length));
  const width = pad * 2 + widest * W + (widest - 1) * gapX;
  const height = pad * 2 + rows.length * H + Math.max(0, rows.length - 1) * gapY;

  /** @type {Map<string, { x: number, y: number, layer: number, index: number }>} */
  const cards = new Map();
  rows.forEach((row, r) => {
    const rowWidth = row.length * W + (row.length - 1) * gapX;
    const x0 = (width - rowWidth) / 2;
    row.forEach((id, i) => cards.set(id, { x: x0 + i * (W + gapX), y: pad + r * (H + gapY), layer: r, index: i }));
  });
  const centre = (/** @type {string} */ id) => {
    const c = /** @type {{ x: number, y: number }} */ (cards.get(id));
    return { x: c.x + W / 2, y: c.y + H / 2 };
  };

  // Which side of each card an arrow leaves and enters by.
  const sides = [...groups]
    .sort((a, b) => compare(a.from, b.from) || compare(a.to, b.to))
    .filter((g) => cards.has(g.from) && cards.has(g.to) && g.from !== g.to)
    .map((g) => {
      const s = /** @type {{ layer: number, index: number }} */ (cards.get(g.from));
      const t = /** @type {{ layer: number, index: number }} */ (cards.get(g.to));
      const d = t.layer - s.layer;
      const dir = centre(g.to).x < centre(g.from).x ? "left" : "right";
      const away = dir === "left" ? "right" : "left";
      /** @type {[Side, Side]} */
      let ends;
      if (d === 1) ends = ["bottom", "top"];
      else if (d === -1) ends = ["top", "bottom"];
      else if (d > 1) ends = [dir, "top"];
      else if (d < -1) ends = [dir, "bottom"];
      else if (Math.abs(t.index - s.index) === 1) ends = [dir, away];
      else ends = ["top", "top"];
      return { group: g, ends };
    });

  // Spread the arrows that share a side of a card along it, ordered by where their other end is.
  /** @type {Map<string, { key: string, other: number }[]>} */
  const slots = new Map();
  const slotKey = (/** @type {string} */ id, /** @type {Side} */ side) => `${id}\n${side}`;
  sides.forEach(({ group, ends }, n) => {
    for (const [end, id, other] of /** @type {const} */ ([[0, group.from, group.to], [1, group.to, group.from]])) {
      const side = ends[end];
      const vertical = side === "left" || side === "right";
      const list = slots.get(slotKey(id, side)) ?? [];
      list.push({ key: `${n}:${end}`, other: vertical ? centre(other).y : centre(other).x });
      slots.set(slotKey(id, side), list);
    }
  });
  /** @type {Map<string, { x: number, y: number }>} */
  const anchors = new Map();
  for (const [key, list] of slots) {
    const [id, side] = /** @type {[string, Side]} */ (key.split("\n"));
    const c = /** @type {{ x: number, y: number }} */ (cards.get(id));
    list.sort((a, b) => a.other - b.other || compare(a.key, b.key));
    list.forEach((s, i) => {
      const f = (i + 1) / (list.length + 1);
      const p =
        side === "top" ? { x: c.x + W * f, y: c.y }
        : side === "bottom" ? { x: c.x + W * f, y: c.y + H }
        : side === "left" ? { x: c.x, y: c.y + H * f }
        : { x: c.x + W, y: c.y + H * f };
      anchors.set(s.key, p);
    });
  }

  const raw = sides.map(({ group, ends }, n) => {
    const p0 = /** @type {{ x: number, y: number }} */ (anchors.get(`${n}:0`));
    const p3 = /** @type {{ x: number, y: number }} */ (anchors.get(`${n}:1`));
    const dist = Math.hypot(p3.x - p0.x, p3.y - p0.y);
    const k = Math.min(220, Math.max(48, dist * 0.4));
    const [n0, n1] = [NORMAL[ends[0]], NORMAL[ends[1]]];
    const p1 = { x: p0.x + n0[0] * k, y: p0.y + n0[1] * k };
    const p2 = { x: p3.x + n1[0] * k, y: p3.y + n1[1] * k };
    const label = { x: (p0.x + 3 * p1.x + 3 * p2.x + p3.x) / 8, y: (p0.y + 3 * p1.y + 3 * p2.y + p3.y) / 8 };
    return { group, points: [p0, p1, p2, p3], label };
  });

  separateLabels(raw.map((e) => e.label));

  // Arrows that bulge past the cards (long spans, arcs over a layer) and their pills get room: the
  // whole drawing is moved and grown so that nothing falls outside it.
  const xs = [0, width];
  const ys = [0, height];
  for (const e of raw) {
    for (const p of e.points) xs.push(p.x - pad / 2, p.x + pad / 2), ys.push(p.y - pad / 2, p.y + pad / 2);
    xs.push(e.label.x - LABEL_HALF_WIDTH, e.label.x + LABEL_HALF_WIDTH);
    ys.push(e.label.y - LABEL_HALF_HEIGHT, e.label.y + LABEL_HALF_HEIGHT);
  }
  const dx = -Math.min(...xs);
  const dy = -Math.min(...ys);
  const round = (/** @type {number} */ n) => Math.round(n * 10) / 10;
  const pt = (/** @type {{ x: number, y: number }} */ p) => `${round(p.x + dx)},${round(p.y + dy)}`;
  for (const c of cards.values()) (c.x = round(c.x + dx)), (c.y = round(c.y + dy));
  const edges = raw.map(({ group, points: [p0, p1, p2, p3], label }) => ({
    from: group.from,
    to: group.to,
    path: `M${pt(/** @type {any} */ (p0))} C${pt(/** @type {any} */ (p1))} ${pt(/** @type {any} */ (p2))} ${pt(/** @type {any} */ (p3))}`,
    label: { x: round(label.x + dx), y: round(label.y + dy) },
  }));
  return { width: round(Math.max(...xs) + dx), height: round(Math.max(...ys) + dy), cards, edges };
}

/** Half the widest a label pill is drawn (its max-width in style.css), so pills near the edge stay inside. */
export const LABEL_HALF_WIDTH = 110;
/** Half the height a pill is given when pills are kept apart (room for two lines of text). */
export const LABEL_HALF_HEIGHT = 22;

/**
 * Moves pills up or down until no two overlap: arrows that run close together put their pills on the
 * same spot. Pills are taken as `2 * LABEL_HALF_WIDTH` wide, so only pills that could touch are moved.
 * Deterministic: it works in the order given and moves the later pill first. Changes the points in place.
 * @param {{ x: number, y: number }[]} labels
 */
export function separateLabels(labels) {
  const w = LABEL_HALF_WIDTH * 2;
  const h = LABEL_HALF_HEIGHT * 2;
  for (let round = 0; round < 100; round++) {
    let moved = false;
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = /** @type {{ x: number, y: number }} */ (labels[i]);
        const b = /** @type {{ x: number, y: number }} */ (labels[j]);
        if (Math.abs(a.x - b.x) >= w || Math.abs(a.y - b.y) >= h) continue;
        const push = (h - Math.abs(a.y - b.y)) / 2 + 0.5;
        if (b.y >= a.y) (a.y -= push), (b.y += push);
        else (a.y += push), (b.y -= push);
        moved = true;
      }
    }
    if (!moved) break;
  }
}
