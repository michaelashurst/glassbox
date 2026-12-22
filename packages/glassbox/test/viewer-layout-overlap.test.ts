// The Map page's drawing must be readable: no card on another card, no arrow or label pill on a card,
// and no pill on another pill. Checked on a dense synthetic map and, when it is saved locally, on
// Mavlas's real map (.trial/mavlas/.glassbox/map.yaml).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseMapText } from "../src/map/map.ts";
import { LABEL_HALF_HEIGHT, LABEL_HALF_WIDTH, SIZE, layout } from "../viewer/lib/layout.js";
import { connectionGroups } from "../viewer/lib/model.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const mavlasMap = path.resolve(here, "..", "..", "..", ".trial", "mavlas", ".glassbox", "map.yaml");

type Rect = { x: number; y: number; w: number; h: number };
type Pt = { x: number; y: number };

/** Points along an SVG path made of M, L, C and Q commands, dense enough to catch a crossing. */
function samplePath(d: string): Pt[] {
  const out: Pt[] = [];
  let cur: Pt = { x: 0, y: 0 };
  for (const m of d.matchAll(/([MLCQ])([^MLCQ]*)/g)) {
    const n = m[2]!.trim().split(/[\s,]+/).map(Number);
    const pts: Pt[] = [];
    for (let i = 0; i + 1 < n.length; i += 2) pts.push({ x: n[i]!, y: n[i + 1]! });
    if (m[1] === "M" || m[1] === "L") {
      if (m[1] === "L") for (let s = 1; s < 20; s++) out.push({ x: cur.x + ((pts[0]!.x - cur.x) * s) / 20, y: cur.y + ((pts[0]!.y - cur.y) * s) / 20 });
      cur = pts[0]!;
      out.push(cur);
    } else {
      const ctrl = [cur, ...pts];
      for (let s = 1; s <= 40; s++) {
        const t = s / 40;
        let level = ctrl;
        while (level.length > 1) {
          const prev: Pt[] = level;
          level = prev.slice(1).map((p, i) => ({ x: prev[i]!.x + (p.x - prev[i]!.x) * t, y: prev[i]!.y + (p.y - prev[i]!.y) * t }));
        }
        out.push(level[0]!);
      }
      cur = pts[pts.length - 1]!;
    }
  }
  return out;
}

const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function problems(map: any): string[] {
  const groups = connectionGroups(map);
  const drawn = layout(map, groups) as any;
  const found: string[] = [];
  const cards = [...drawn.cards].map(([id, c]: [string, Pt]) => ({ id, box: { x: c.x, y: c.y, w: SIZE.width, h: SIZE.height } }));
  const pills = drawn.edges.map((e: any) => {
    const w = e.labelBox?.w ?? LABEL_HALF_WIDTH * 2;
    const h = e.labelBox?.h ?? LABEL_HALF_HEIGHT * 2;
    return { name: `${e.from}>${e.to}`, box: { x: e.label.x - w / 2, y: e.label.y - h / 2, w, h } };
  });
  cards.forEach((a, i) => cards.slice(i + 1).forEach((b) => hit(a.box, b.box) && found.push(`card ${a.id} overlaps card ${b.id}`)));
  pills.forEach((a: any, i: number) => pills.slice(i + 1).forEach((b: any) => hit(a.box, b.box) && found.push(`pill ${a.name} overlaps pill ${b.name}`)));
  for (const c of cards) for (const p of pills) if (hit(c.box, p.box)) found.push(`pill ${p.name} overlaps card ${c.id}`);
  for (const e of drawn.edges) {
    const pts = samplePath(e.path);
    for (const c of cards) {
      const b = c.box;
      if (pts.some((p) => p.x > b.x + 1 && p.x < b.x + b.w - 1 && p.y > b.y + 1 && p.y < b.y + b.h - 1)) found.push(`arrow ${e.from}>${e.to} crosses card ${c.id}`);
    }
  }
  return found;
}

/** A dense map: 14 components, long spans, back edges, same-layer edges and several arrows on one card. */
function dense(): any {
  const ids = "abcdefghijklmn".split("");
  const pairs = "a>c a>d b>d b>e c>f d>f d>g e>g f>h g>h g>i h>j i>j i>k a>j a>k b>k c>k e>m f>m j>l k>l l>n m>n n>a c>d h>i d>e a>n b>n c>j"
    .split(" ")
    .map((p) => p.split(">") as [string, string]);
  return {
    components: ids.map((id) => ({ id, name: id })),
    connections: pairs.flatMap(([from, to], i) => [
      { id: `${from}-${to}-1`, from, to, carries: `${from} sends request ${i} to ${to}` },
      ...(i % 3 === 0 ? [{ id: `${from}-${to}-2`, from, to, carries: `a second, longer description of what ${from} also sends ${to}` }] : []),
    ]),
  };
}

describe("map layout is readable", () => {
  it("keeps cards, arrows and label pills off each other on a dense map", () => {
    expect(problems(dense())).toEqual([]);
  });

  it.skipIf(!existsSync(mavlasMap))("keeps cards, arrows and label pills off each other on Mavlas's real map", () => {
    expect(problems(parseMapText(readFileSync(mavlasMap, "utf8")))).toEqual([]);
  });
});
