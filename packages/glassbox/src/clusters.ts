// Proposed clusters of declarations, from the call graph and the names declarations import.
// A proposal for Claude to name and adjust, not a component: see docs/recommendation/decision.md.
//
// The method, all of it deterministic:
// 1. Units. Every declaration is a unit, except that a class's members are one unit together,
//    as the class is one export.
// 2. Ties between units. A sure (not loose) call edge either way ties two units with weight 1.
//    Declarations that use the same imported name are tied too: a name used by n of them adds
//    1/(n-1) to each pair, so each user gets weight 1 from it however widely it is shared.
// 3. Louvain modularity grouping on those ties, visiting units in key order and breaking every
//    tie by order, so the same facts always give the same clusters.
// 4. Units with no ties at all can't be placed by the graph: they are grouped by file, one
//    cluster per file, with the id `cluster:<file>#*`.
import type { CallFact, DeclarationFact, ImportUse } from "./calls.ts";

export interface ClusterFact {
  /**
   * `cluster:<key>`, after its anchor: the member with the most call partners inside the cluster
   * (exported first, then by key). `cluster:<file>#*` for a file's declarations that have no ties.
   */
  id: string;
  /** The members' evidence refs, sorted by key. */
  members: string[];
  /** The files the members are in, sorted. */
  files: string[];
  /** The sure call edges between members, by key, with how many call sites each has. */
  calls: { from: string; to: string; count: number }[];
  /** The imported names that two or more members use, with the members that use them. */
  imports: { name: string; by: string[] }[];
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const EPSILON = 1e-12;

/** The unit a declaration key belongs to: its class (`file#Class`) for a member, else itself. */
function unitOf(d: DeclarationFact): string {
  if (d.kind === "function" || d.kind === "variable") return d.key;
  const hash = d.key.indexOf("#");
  const dot = d.key.indexOf(".", hash);
  return dot < 0 ? d.key : d.key.slice(0, dot);
}

/** An undirected weighted graph on nodes 0..n-1: `adj[i]` maps a neighbour to the weight, `self[i]` is i's loop. */
interface Graph {
  adj: Map<number, number>[];
  self: number[];
}

/** One level of Louvain: moves nodes between communities while modularity goes up. Returns each node's community. */
function moveNodes(g: Graph): number[] {
  const n = g.adj.length;
  const degree = g.adj.map((nb, i) => [...nb.values()].reduce((s, w) => s + w, 0) + 2 * g.self[i]);
  const m2 = degree.reduce((s, k) => s + k, 0);
  const community = Array.from({ length: n }, (_, i) => i);
  const total = [...degree];
  if (m2 === 0) return community;
  for (let moved = true; moved; ) {
    moved = false;
    for (let i = 0; i < n; i++) {
      const own = community[i];
      total[own] -= degree[i];
      // Weight from i into each neighbouring community, in the order the neighbours were added.
      const into = new Map<number, number>([[own, 0]]);
      for (const [j, w] of g.adj[i]) into.set(community[j], (into.get(community[j]) ?? 0) + w);
      const gain = (c: number): number => into.get(c)! - (total[c] * degree[i]) / m2;
      let best = own;
      let bestGain = gain(own);
      for (const c of [...into.keys()].sort((a, b) => a - b)) {
        const g2 = gain(c);
        if (g2 > bestGain + EPSILON) {
          best = c;
          bestGain = g2;
        }
      }
      total[best] += degree[i];
      if (best !== own) {
        community[i] = best;
        moved = true;
      }
    }
  }
  return community;
}

/** Louvain: returns each node's final community, numbered from 0 in order of each one's first node. */
function louvain(g: Graph): number[] {
  let membership = Array.from({ length: g.adj.length }, (_, i) => i);
  let graph = g;
  for (;;) {
    const raw = moveNodes(graph);
    const renumber = new Map<number, number>();
    for (const c of raw) if (!renumber.has(c)) renumber.set(c, renumber.size);
    const level = raw.map((c) => renumber.get(c)!);
    membership = membership.map((c) => level[c]);
    if (renumber.size === graph.adj.length) return membership;
    // Fold each community into one node; its inner ties become a loop.
    const adj = Array.from({ length: renumber.size }, () => new Map<number, number>());
    const self = new Array<number>(renumber.size).fill(0);
    graph.adj.forEach((nb, i) => {
      self[level[i]] += graph.self[i];
      for (const [j, w] of nb) {
        if (level[i] === level[j]) {
          if (i < j) self[level[i]] += w;
        } else {
          adj[level[i]].set(level[j], (adj[level[i]].get(level[j]) ?? 0) + w);
        }
      }
    });
    graph = { adj, self };
  }
}

/** Proposes clusters: every declaration is in exactly one. Sorted by id. */
export function readClusters(declarations: DeclarationFact[], calls: CallFact[], uses: ImportUse[]): ClusterFact[] {
  const byKey = new Map(declarations.map((d) => [d.key, d]));
  const unitKeys = [...new Set(declarations.map(unitOf))].sort(compare);
  const unitIndex = new Map(unitKeys.map((u, i) => [u, i]));
  // An edge's `to` can be a class with no constructor (`new` on it): that is its members' unit.
  const unitOfKey = (key: string): number | undefined => {
    const d = byKey.get(key);
    return d ? unitIndex.get(unitOf(d)) : unitIndex.get(key);
  };

  const adj = unitKeys.map(() => new Map<number, number>());
  const tie = (a: number, b: number, w: number): void => {
    if (a === b) return;
    adj[a].set(b, (adj[a].get(b) ?? 0) + w);
    adj[b].set(a, (adj[b].get(a) ?? 0) + w);
  };

  const sure = calls.filter((c) => !c.loose && byKey.has(c.from) && unitOfKey(c.to) !== undefined);
  const callPairs = new Set<string>();
  for (const c of sure) {
    const [a, b] = [unitOfKey(c.from)!, unitOfKey(c.to)!].sort((x, y) => x - y);
    if (a !== b) callPairs.add(`${a} ${b}`);
  }
  for (const p of [...callPairs].sort(compare)) {
    const [a, b] = p.split(" ").map(Number);
    tie(a, b, 1);
  }

  const usersOf = new Map<string, Set<string>>();
  for (const u of uses) {
    if (!byKey.has(u.from)) continue;
    if (!usersOf.has(u.name)) usersOf.set(u.name, new Set());
    usersOf.get(u.name)!.add(u.from);
  }
  for (const name of [...usersOf.keys()].sort(compare)) {
    const units = [...new Set([...usersOf.get(name)!].map((k) => unitOfKey(k)!))].sort((a, b) => a - b);
    if (units.length < 2) continue;
    const w = 1 / (units.length - 1);
    for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) tie(units[i], units[j], w);
  }

  const community = louvain({ adj, self: unitKeys.map(() => 0) });

  // Gather the members: a unit with no ties joins its file's cluster of untied declarations.
  const groups = new Map<string, DeclarationFact[]>();
  for (const d of declarations) {
    const u = unitIndex.get(unitOf(d))!;
    const group = adj[u].size === 0 ? `file:${d.file}` : `graph:${community[u]}`;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(d);
  }

  const clusters: ClusterFact[] = [];
  for (const [group, members] of groups) {
    members.sort((a, b) => compare(a.key, b.key));
    const keys = new Set(members.map((m) => m.key));
    const inside = (key: string): boolean => keys.has(key) || (!byKey.has(key) && members.some((m) => unitOf(m) === key));

    const counts = new Map<string, number>();
    for (const c of sure) {
      if (!keys.has(c.from) || !inside(c.to)) continue;
      const k = `${c.from}\n${c.to}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const clusterCalls = [...counts.keys()].sort(compare).map((k) => {
      const [from, to] = k.split("\n");
      return { from, to, count: counts.get(k)! };
    });

    const imports: ClusterFact["imports"] = [];
    for (const name of [...usersOf.keys()].sort(compare)) {
      const by = [...usersOf.get(name)!].filter((k) => keys.has(k)).sort(compare);
      if (by.length >= 2) imports.push({ name, by });
    }

    let id: string;
    if (group.startsWith("file:")) {
      id = `cluster:${group.slice("file:".length)}#*`;
    } else {
      const partners = new Map<string, Set<string>>(members.map((m) => [m.key, new Set()]));
      for (const c of clusterCalls) {
        if (c.from === c.to || !keys.has(c.to)) continue;
        partners.get(c.from)!.add(c.to);
        partners.get(c.to)!.add(c.from);
      }
      const anchor = [...members].sort(
        (a, b) => partners.get(b.key)!.size - partners.get(a.key)!.size || Number(b.exported) - Number(a.exported) || compare(a.key, b.key),
      )[0];
      id = `cluster:${anchor.key}`;
    }

    clusters.push({
      id,
      members: members.map((m) => m.ref),
      files: [...new Set(members.map((m) => m.file))].sort(compare),
      calls: clusterCalls,
      imports,
    });
  }
  return clusters.sort((a, b) => compare(a.id, b.id));
}
