// The difference between two maps (docs/recommendation/map-file.md §5): components and behaviours
// are matched by `id`, never by text. Only a component's name, summary, code, inputs, outputs and
// behaviours, and the connections, are compared;
// `generator`, `tests`, `unassigned` and `gaps` are left out, and `commit` is only for the header.
import type { BehaviourStatus, GlassboxMap, MapBehaviour, MapComponent, MapConnection, MapPort } from "../map/map.ts";

/** A behaviour of a changed component that was added, removed, reworded or given a new status. */
export interface BehaviourChange {
  kind: "added" | "removed" | "changed";
  id: string;
  /** The behaviour's wording now (its old wording for a removed one). */
  text: string;
  /** For a `changed` behaviour whose wording changed: the old wording. */
  textFrom?: string;
  /** For a `changed` behaviour whose status changed: the old and the new status. */
  statusFrom?: BehaviourStatus;
  statusTo?: BehaviourStatus;
  /** The status of an added or removed behaviour. */
  status?: BehaviourStatus;
  /** For a `changed` behaviour: the cited code (`evidence`) changed. */
  codeChanged?: boolean;
  /** For a `changed` behaviour: the tests that verify it (`verified_by`) changed. */
  testsChanged?: boolean;
}

/** An input or output of a changed component that was added, removed, renamed or given a new type. */
export interface PortChange {
  direction: "input" | "output";
  kind: "added" | "removed" | "changed";
  id: string;
  /** The port's name now (its old name for a removed one). */
  name: string;
  nameFrom?: string;
  type: string;
  typeFrom?: string;
}

export interface ComponentChange {
  id: string;
  /** The component's name now. */
  name: string;
  nameChange?: { from: string; to: string };
  summaryChange?: { from: string; to: string };
  /** The component's own `code` refs changed. */
  codeChanged?: boolean;
  ports: PortChange[];
  behaviours: BehaviourChange[];
}

/** A connection that was added, removed or changed, with component names looked up from either map. */
export interface ConnectionChange {
  kind: "added" | "removed" | "changed";
  id: string;
  from: string;
  to: string;
  carries: string;
  type: string;
  connKind: string;
  /** For a `changed` connection: what it was, for each field that differs. */
  was?: { from?: string; to?: string; carries?: string; type?: string; kind?: string };
}

export interface MapDiff {
  oldCommit: string;
  newCommit: string;
  added: { id: string; name: string }[];
  removed: { id: string; name: string }[];
  changed: ComponentChange[];
  connections: ConnectionChange[];
  /** How many components are in both maps and did not change. */
  unchanged: number;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byId = <T extends { id: string }>(list: readonly T[]): T[] => [...list].sort((a, b) => compare(a.id, b.id));
const index = <T extends { id: string }>(list: readonly T[]): Map<string, T> => new Map(list.map((x) => [x.id, x]));

/** Two ref lists hold the same refs, in any order. */
function sameRefs(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const x = [...(a ?? [])].sort(compare);
  const y = [...(b ?? [])].sort(compare);
  return x.length === y.length && x.every((r, i) => r === y[i]);
}

function diffPorts(direction: "input" | "output", before: MapPort[], after: MapPort[]): PortChange[] {
  const old = index(before);
  const now = index(after);
  const out: PortChange[] = [];
  for (const p of byId(after)) {
    const o = old.get(p.id);
    if (!o) {
      out.push({ direction, kind: "added", id: p.id, name: p.name, type: p.type });
    } else if (o.name !== p.name || o.type !== p.type) {
      const c: PortChange = { direction, kind: "changed", id: p.id, name: p.name, type: p.type };
      if (o.name !== p.name) c.nameFrom = o.name;
      if (o.type !== p.type) c.typeFrom = o.type;
      out.push(c);
    }
  }
  for (const o of byId(before)) if (!now.has(o.id)) out.push({ direction, kind: "removed", id: o.id, name: o.name, type: o.type });
  return out.sort((a, b) => compare(a.id, b.id));
}

function diffConnections(oldMap: GlassboxMap, newMap: GlassboxMap): ConnectionChange[] {
  const names = new Map<string, string>();
  for (const c of oldMap.components) names.set(c.id, c.name);
  for (const c of newMap.components) names.set(c.id, c.name);
  const name = (id: string): string => names.get(id) ?? id;
  const old = index(oldMap.connections ?? []);
  const now = index(newMap.connections ?? []);
  const out: ConnectionChange[] = [];
  const base = (c: MapConnection) => ({ id: c.id, from: name(c.from), to: name(c.to), carries: c.carries, type: c.type, connKind: c.kind });
  for (const c of byId(newMap.connections ?? [])) {
    const o = old.get(c.id);
    if (!o) {
      out.push({ kind: "added", ...base(c) });
      continue;
    }
    const was: NonNullable<ConnectionChange["was"]> = {};
    if (o.from !== c.from) was.from = name(o.from);
    if (o.to !== c.to) was.to = name(o.to);
    if (o.carries !== c.carries) was.carries = o.carries;
    if (o.type !== c.type) was.type = o.type;
    if (o.kind !== c.kind) was.kind = o.kind;
    if (Object.keys(was).length > 0) out.push({ kind: "changed", ...base(c), was });
  }
  for (const o of byId(oldMap.connections ?? [])) if (!now.has(o.id)) out.push({ kind: "removed", ...base(o) });
  return out.sort((a, b) => compare(a.id, b.id));
}

function diffBehaviours(before: MapBehaviour[], after: MapBehaviour[]): BehaviourChange[] {
  const old = index(before);
  const now = index(after);
  const out: BehaviourChange[] = [];
  for (const b of byId(after)) {
    const o = old.get(b.id);
    if (!o) {
      out.push({ kind: "added", id: b.id, text: b.text, status: b.status });
      continue;
    }
    const reworded = o.text !== b.text;
    const restatused = o.status !== b.status;
    const code = !sameRefs(o.evidence, b.evidence);
    const tests = !sameRefs(o.verified_by, b.verified_by);
    if (!reworded && !restatused && !code && !tests) continue;
    const change: BehaviourChange = { kind: "changed", id: b.id, text: b.text };
    if (code) change.codeChanged = true;
    if (tests) change.testsChanged = true;
    if (reworded) change.textFrom = o.text;
    if (restatused) {
      change.statusFrom = o.status;
      change.statusTo = b.status;
    }
    out.push(change);
  }
  for (const o of byId(before)) if (!now.has(o.id)) out.push({ kind: "removed", id: o.id, text: o.text, status: o.status });
  return out.sort((a, b) => compare(a.id, b.id));
}

function diffComponent(o: MapComponent, n: MapComponent): ComponentChange | undefined {
  const ports = [...diffPorts("input", o.inputs ?? [], n.inputs ?? []), ...diffPorts("output", o.outputs ?? [], n.outputs ?? [])];
  const change: ComponentChange = { id: n.id, name: n.name, ports, behaviours: diffBehaviours(o.behaviours ?? [], n.behaviours ?? []) };
  if (o.name !== n.name) change.nameChange = { from: o.name, to: n.name };
  if (o.summary !== n.summary) change.summaryChange = { from: o.summary, to: n.summary };
  if (!sameRefs(o.code, n.code)) change.codeChanged = true;
  return change.nameChange || change.summaryChange || change.codeChanged || ports.length > 0 || change.behaviours.length > 0 ? change : undefined;
}

/** What changed from `oldMap` to `newMap`, everything sorted by id so the same two maps always give the same result. */
export function diffMaps(oldMap: GlassboxMap, newMap: GlassboxMap): MapDiff {
  const old = index(oldMap.components);
  const now = index(newMap.components);
  const diff: MapDiff = { oldCommit: oldMap.commit, newCommit: newMap.commit, added: [], removed: [], changed: [], connections: diffConnections(oldMap, newMap), unchanged: 0 };
  for (const n of byId(newMap.components)) {
    const o = old.get(n.id);
    if (!o) {
      diff.added.push({ id: n.id, name: n.name });
      continue;
    }
    const c = diffComponent(o, n);
    if (c) diff.changed.push(c);
    else diff.unchanged++;
  }
  for (const o of byId(oldMap.components)) if (!now.has(o.id)) diff.removed.push({ id: o.id, name: o.name });
  return diff;
}

/** True when the two maps differ in anything the diff looks at. */
export function hasChanges(d: MapDiff): boolean {
  return d.added.length + d.removed.length + d.changed.length + d.connections.length > 0;
}
