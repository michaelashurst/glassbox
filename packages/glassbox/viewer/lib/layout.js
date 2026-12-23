// Where the whole map draws each card and arrow. Layered by connection direction (a component sits
// below every component that sends to it, cycles broken in id order), each layer ordered by its
// neighbours' places with ties broken by id, so the same map gives the same layout on every load.
//
// Cards sit on one grid of columns. Arrows are routed like wiring: they leave a card by its bottom or
// top, run along a horizontal "lane" in the channel between two layers, and cross the layers in
// between down the gap between two columns, so no arrow or label pill ever sits on a card.

/** Card size and spacing, in CSS pixels. `gapY` is the least height of the channel between two layers. */
export const SIZE = { width: 260, height: 148, gapX: 56, gapY: 70, pad: 48 };

/** Half the widest a label pill is drawn (its max-width in style.css), so pills near the edge stay inside. */
export const LABEL_HALF_WIDTH = 110;
/** Half the height a one-line pill is given (room for two lines of text). */
export const LABEL_HALF_HEIGHT = 22;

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

const LANE_MARGIN = 14; // between two lanes
const STUB = 14; // least length of the straight run out of a card
const VLANE = 16; // between two vertical lanes in a column gap
const CORNER = 10; // corner radius of an arrow's bends

/**
 * The size a group's label pill is drawn at: 220 wide at most, and as tall as its lines (each may wrap).
 * @param {{ connections?: { carries?: string }[] }} group
 */
function pillSize(group) {
  const lines = (group.connections ?? []).map((c) => String(c.carries ?? ""));
  if (lines.length === 0) return { w: LABEL_HALF_WIDTH * 2, h: LABEL_HALF_HEIGHT * 2 };
  const rows = lines.reduce((n, t) => n + Math.max(1, Math.ceil((t.length * 6.4) / (LABEL_HALF_WIDTH * 2 - 24))), 0);
  return { w: LABEL_HALF_WIDTH * 2, h: Math.ceil(rows * 16 + (lines.length - 1) * 5 + 14) };
}

/**
 * The whole layout: the map's `width` and `height`, each card's `x`, `y` (top left), `layer` and
 * `index` (place in its layer), and one `edge` per connection group with its SVG `path`, the polyline
 * `points` it follows, the `label` point (centre) and `labelBox` (`w`, `h`) of its pill and the `from`
 * and `to` ids.
 * @param {{ components: { id: string }[] }} map
 * @param {readonly { from: string, to: string, connections?: { carries?: string }[] }[]} groups connection groups, one per (from, to) pair
 */
export function layout(map, groups) {
  const { width: W, height: H, gapX, gapY, pad } = SIZE;
  const ids = map.components.map((c) => c.id).sort(compare);
  const layer = layers(ids, groups);
  const rows = orderLayers(layer, groups);
  const ncols = Math.max(1, ...rows.map((r) => r.length));

  // Columns: a row with fewer cards is centred on the grid, in whole columns.
  /** @type {Map<string, { col: number, layer: number, index: number }>} */
  const grid = new Map();
  rows.forEach((row, r) => {
    const off = Math.floor((ncols - row.length) / 2);
    row.forEach((id, i) => grid.set(id, { col: off + i, layer: r, index: i }));
  });

  const routes = [...groups]
    .sort((a, b) => compare(a.from, b.from) || compare(a.to, b.to))
    .filter((g) => grid.has(g.from) && grid.has(g.to) && g.from !== g.to)
    .map((group, n) => {
      const s = /** @type {{ col: number, layer: number }} */ (grid.get(group.from));
      const t = /** @type {{ col: number, layer: number }} */ (grid.get(group.to));
      // Drawn from the upper card to the lower one (same layer: both along the bottom); an arrow that
      // runs upwards is that route reversed.
      const up = t.layer < s.layer;
      const [a, b] = up ? [t, s] : [s, t];
      const upper = up ? group.to : group.from;
      const lower = up ? group.from : group.to;
      const long = b.layer - a.layer > 1;
      // A long arrow crosses the layers between in the gap beside its lower card, on the side of its upper card.
      const gap = !long ? -1 : b.col > a.col ? b.col : b.col + 1;
      return { n, group, up, a, b, upper, lower, long, gap, size: pillSize(group) };
    });

  // Vertical lanes: the width of each gap between columns (0 is left of the first, ncols right of the last).
  const lanesIn = Array.from({ length: ncols + 1 }, () => 0);
  /** @type {Map<number, number>} */
  const vlane = new Map();
  for (const r of routes) if (r.long) vlane.set(r.n, lanesIn[r.gap] = (lanesIn[r.gap] ?? 0) + 1);
  const gapWidth = lanesIn.map((k, g) => Math.max(g === 0 || g === ncols ? gapX / 2 : gapX, (k + 1) * VLANE));
  const colX = [];
  let x = pad + (gapWidth[0] ?? 0);
  for (let c = 0; c < ncols; c++) {
    colX.push(x);
    x += W + (gapWidth[c + 1] ?? 0);
  }
  const width = x + pad;
  const gapLeft = (/** @type {number} */ g) => (g === 0 ? pad : (colX[g - 1] ?? 0) + W);
  const laneX = (/** @type {number} */ g, /** @type {number} */ k) => gapLeft(g) + (k * (gapWidth[g] ?? 0)) / ((lanesIn[g] ?? 0) + 1);

  // Where each arrow meets its cards: spread along the side, ordered by where its other end is.
  /** @type {Map<string, { key: string, other: number }[]>} */
  const slots = new Map();
  const cx = (/** @type {string} */ id) => (colX[/** @type {any} */ (grid.get(id)).col] ?? 0) + W / 2;
  for (const r of routes) {
    const ends = /** @type {const} */ ([
      [r.upper, "bottom", r.lower, r.long ? laneX(r.gap, vlane.get(r.n) ?? 1) : cx(r.lower)],
      [r.lower, r.a.layer === r.b.layer ? "bottom" : "top", r.upper, r.long ? laneX(r.gap, vlane.get(r.n) ?? 1) : cx(r.upper)],
    ]);
    ends.forEach(([id, side, , other], end) => {
      const key = `${id}\n${side}`;
      const list = slots.get(key) ?? [];
      list.push({ key: `${r.n}:${end}`, other });
      slots.set(key, list);
    });
  }
  /** @type {Map<string, number>} */
  const anchorX = new Map();
  for (const [key, list] of slots) {
    const id = /** @type {string} */ (key.split("\n")[0]);
    list.sort((p, q) => p.other - q.other || compare(p.key, q.key));
    list.forEach((s, i) => anchorX.set(s.key, (colX[/** @type {any} */ (grid.get(id)).col] ?? 0) + (W * (i + 1)) / (list.length + 1)));
  }

  // Horizontal runs: each lives in the channel under a layer, on a lane that no other run (or pill) touches.
  /** @type {{ r: typeof routes[number], ch: number, x0: number, x1: number, pill: boolean, lane: number }[]} */
  const runs = [];
  for (const r of routes) {
    const xu = /** @type {number} */ (anchorX.get(`${r.n}:0`));
    const xl = /** @type {number} */ (anchorX.get(`${r.n}:1`));
    if (!r.long) {
      runs.push({ r, ch: r.a.layer, x0: xu, x1: xl, pill: true, lane: 0 });
    } else {
      const v = laneX(r.gap, vlane.get(r.n) ?? 1);
      const first = { r, ch: r.a.layer, x0: xu, x1: v, pill: false, lane: 0 };
      const last = { r, ch: r.b.layer - 1, x0: v, x1: xl, pill: false, lane: 0 };
      (Math.abs(first.x1 - first.x0) > Math.abs(last.x1 - last.x0) ? first : last).pill = true;
      runs.push(first, last);
    }
  }
  const depth = rows.length;
  /** @type {number[]} */
  const channel = Array.from({ length: depth }, () => 0);
  /** @type {number[][]} */
  const laneHeights = Array.from({ length: depth }, () => /** @type {number[]} */ ([]));
  for (let ch = 0; ch < depth; ch++) {
    const mine = runs
      .filter((u) => u.ch === ch)
      .map((u) => {
        const mid = (u.x0 + u.x1) / 2;
        const lo = Math.min(u.x0, u.x1);
        const hi = Math.max(u.x0, u.x1);
        return { u, lo: u.pill ? Math.min(lo, mid - LABEL_HALF_WIDTH) : lo, hi: u.pill ? Math.max(hi, mid + LABEL_HALF_WIDTH) : hi };
      })
      .sort((p, q) => p.lo - q.lo || q.hi - p.hi || p.u.r.n - q.u.r.n);
    /** @type {number[]} */
    const ends = [];
    for (const m of mine) {
      let k = ends.findIndex((e) => e + 6 <= m.lo);
      if (k < 0) k = ends.length;
      ends[k] = m.hi;
      m.u.lane = k;
      const hs = /** @type {number[]} */ (laneHeights[ch]);
      hs[k] = Math.max(hs[k] ?? 0, m.u.pill ? m.u.r.size.h : 0);
    }
    const total = (laneHeights[ch] ?? []).reduce((sum, h) => sum + Math.max(h, 4) + LANE_MARGIN, LANE_MARGIN);
    channel[ch] = ch === depth - 1 && ends.length === 0 ? 0 : Math.max(gapY, total);
  }
  const rowY = [];
  let y = pad;
  for (let l = 0; l < depth; l++) {
    rowY.push(y);
    y += H + (channel[l] ?? 0);
  }
  const height = y + pad;
  const laneY = (/** @type {number} */ ch, /** @type {number} */ k) => {
    let top = (rowY[ch] ?? 0) + H + LANE_MARGIN;
    const hs = laneHeights[ch] ?? [];
    for (let i = 0; i < k; i++) top += Math.max(hs[i] ?? 0, 4) + LANE_MARGIN;
    return top + Math.max(hs[k] ?? 0, 4) / 2;
  };

  // The arrows' points, and their pills.
  const cards = new Map(
    [...grid].map(([id, g]) => [id, { x: colX[g.col] ?? 0, y: rowY[g.layer] ?? 0, layer: g.layer, index: g.index }]),
  );
  const raw = routes.map((r) => {
    const xu = /** @type {number} */ (anchorX.get(`${r.n}:0`));
    const xl = /** @type {number} */ (anchorX.get(`${r.n}:1`));
    const yu = (rowY[r.a.layer] ?? 0) + H;
    const yl = r.a.layer === r.b.layer ? yu : (rowY[r.b.layer] ?? 0);
    const mine = runs.filter((u) => u.r === r);
    /** @type {{ x: number, y: number }[]} */
    let pts;
    if (!r.long) {
      const yy = laneY(r.a.layer, mine[0]?.lane ?? 0);
      pts = [{ x: xu, y: yu }, { x: xu, y: yy }, { x: xl, y: yy }, { x: xl, y: yl }];
    } else {
      const v = laneX(r.gap, vlane.get(r.n) ?? 1);
      const y1 = laneY(r.a.layer, mine[0]?.lane ?? 0);
      const y2 = laneY(r.b.layer - 1, mine[1]?.lane ?? 0);
      pts = [{ x: xu, y: yu }, { x: xu, y: y1 }, { x: v, y: y1 }, { x: v, y: y2 }, { x: xl, y: y2 }, { x: xl, y: yl }];
    }
    const run = /** @type {typeof runs[number]} */ (mine.find((u) => u.pill));
    const ry = laneY(run.ch, run.lane);
    const label = { x: (run.x0 + run.x1) / 2, y: ry };
    if (r.up) pts.reverse();
    return { group: r.group, points: pts, label, size: r.size };
  });

  // Pills near the edge may reach past the cards: the drawing is moved and grown so nothing falls outside.
  let minX = 0;
  let maxX = width;
  for (const e of raw) {
    minX = Math.min(minX, e.label.x - e.size.w / 2 - 4);
    maxX = Math.max(maxX, e.label.x + e.size.w / 2 + 4);
  }
  const dx = -minX;
  const round = (/** @type {number} */ n) => Math.round(n * 10) / 10;
  for (const c of cards.values()) (c.x = round(c.x + dx)), (c.y = round(c.y));
  const edges = raw.map(({ group, points, label, size }) => {
    const shown = dedupe(points.map((p) => ({ x: round(p.x + dx), y: round(p.y) })));
    return {
      from: group.from,
      to: group.to,
      path: rounded(shown),
      points: shown,
      label: { x: round(label.x + dx), y: round(label.y) },
      labelBox: size,
    };
  });
  return { width: round(maxX + dx), height: round(height), cards, edges };
}

/** @param {{ x: number, y: number }[]} pts */
function dedupe(pts) {
  /** @type {{ x: number, y: number }[]} */
  const out = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (q && q.x === p.x && q.y === p.y) continue;
    out.push(p);
  }
  return out;
}

/**
 * An SVG path through the points with each bend rounded (the radius shrinks on short runs).
 * @param {{ x: number, y: number }[]} pts
 */
function rounded(pts) {
  const f = (/** @type {number} */ n) => Math.round(n * 10) / 10;
  const first = /** @type {{ x: number, y: number }} */ (pts[0]);
  let d = `M${f(first.x)},${f(first.y)}`;
  for (let i = 1; i < pts.length; i++) {
    const p = /** @type {{ x: number, y: number }} */ (pts[i]);
    const prev = /** @type {{ x: number, y: number }} */ (pts[i - 1]);
    const next = pts[i + 1];
    if (!next) {
      d += ` L${f(p.x)},${f(p.y)}`;
      break;
    }
    const l1 = Math.hypot(p.x - prev.x, p.y - prev.y);
    const l2 = Math.hypot(next.x - p.x, next.y - p.y);
    const r = Math.min(CORNER, l1 / 2, l2 / 2);
    const a = { x: p.x - ((p.x - prev.x) / l1) * r, y: p.y - ((p.y - prev.y) / l1) * r };
    const b = { x: p.x + ((next.x - p.x) / l2) * r, y: p.y + ((next.y - p.y) / l2) * r };
    d += ` L${f(a.x)},${f(a.y)} Q${f(p.x)},${f(p.y)} ${f(b.x)},${f(b.y)}`;
  }
  return d;
}

/**
 * Moves pills up or down until no two overlap. The layout above keeps its pills apart by giving each
 * its own lane, so it no longer needs this; it is kept for callers that place pills by hand.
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
