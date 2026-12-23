// The difference between two maps (docs/recommendation/map-file.md §5): components and behaviours
// are matched by `id`, never by text. Only a component's name, summary and behaviours are compared;
// `generator`, `tests`, `unassigned` and `gaps` are left out, and `commit` is only for the header.
import type { BehaviourStatus, GlassboxMap, MapBehaviour, MapComponent } from "../map/map.ts";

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
}

export interface ComponentChange {
  id: string;
  /** The component's name now. */
  name: string;
  nameChange?: { from: string; to: string };
  summaryChange?: { from: string; to: string };
  behaviours: BehaviourChange[];
}

export interface MapDiff {
  oldCommit: string;
  newCommit: string;
  added: { id: string; name: string }[];
  removed: { id: string; name: string }[];
  changed: ComponentChange[];
  /** How many components are in both maps and did not change. */
  unchanged: number;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byId = <T extends { id: string }>(list: readonly T[]): T[] => [...list].sort((a, b) => compare(a.id, b.id));
const index = <T extends { id: string }>(list: readonly T[]): Map<string, T> => new Map(list.map((x) => [x.id, x]));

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
    if (!reworded && !restatused) continue;
    const change: BehaviourChange = { kind: "changed", id: b.id, text: b.text };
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
  const change: ComponentChange = { id: n.id, name: n.name, behaviours: diffBehaviours(o.behaviours ?? [], n.behaviours ?? []) };
  if (o.name !== n.name) change.nameChange = { from: o.name, to: n.name };
  if (o.summary !== n.summary) change.summaryChange = { from: o.summary, to: n.summary };
  return change.nameChange || change.summaryChange || change.behaviours.length > 0 ? change : undefined;
}

/** What changed from `oldMap` to `newMap`, everything sorted by id so the same two maps always give the same result. */
export function diffMaps(oldMap: GlassboxMap, newMap: GlassboxMap): MapDiff {
  const old = index(oldMap.components);
  const now = index(newMap.components);
  const diff: MapDiff = { oldCommit: oldMap.commit, newCommit: newMap.commit, added: [], removed: [], changed: [], unchanged: 0 };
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
  return d.added.length + d.removed.length + d.changed.length > 0;
}
