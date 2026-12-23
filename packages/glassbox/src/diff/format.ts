// The text of a map diff, in the style of docs/recommendation/map-file.md §5.
import type { BehaviourChange, MapDiff } from "./diff.ts";
import { hasChanges } from "./diff.ts";

const LIMIT = 80;

/** One line: whitespace collapsed, cut with … when longer than `LIMIT`. */
export function oneLine(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > LIMIT ? `${t.slice(0, LIMIT - 1).trimEnd()}…` : t;
}

const flat = (text: string): string => text.replace(/\s+/g, " ").trim();

function behaviourLine(b: BehaviourChange): string {
  if (b.kind === "added") return `  + behaviour  ${oneLine(b.text)}   ${b.status}`;
  if (b.kind === "removed") return `  − behaviour  ${oneLine(b.text)}   ${b.status}`;
  const parts: string[] = [];
  if (b.textFrom !== undefined) parts.push(`${oneLine(b.textFrom)} → ${oneLine(b.text)}`);
  else parts.push(oneLine(b.text));
  if (b.statusFrom !== undefined) parts.push(`${b.statusFrom} → ${b.statusTo}`);
  return `  ~ behaviour  ${parts.join("   ")}`;
}

/** The diff as lines; "No changes" when there is none. */
export function formatDiff(d: MapDiff): string[] {
  if (!hasChanges(d)) return ["No changes"];
  const changed = d.added.length + d.removed.length + d.changed.length;
  const lines = [`glassbox diff  ${d.oldCommit.slice(0, 7)} → ${d.newCommit.slice(0, 7)}   ${changed} component${changed === 1 ? "" : "s"} changed · ${d.unchanged} unchanged`];
  for (const a of d.added) lines.push("", `+ ${flat(a.name)}   (${a.id})`);
  for (const r of d.removed) lines.push("", `− ${flat(r.name)}   (${r.id})`);
  for (const c of d.changed) {
    lines.push("", flat(c.name));
    if (c.nameChange) lines.push(`  ~ name  ${flat(c.nameChange.from)} → ${flat(c.nameChange.to)}`);
    if (c.summaryChange) lines.push(`  ~ summary  ${flat(c.summaryChange.from)} → ${flat(c.summaryChange.to)}`);
    for (const b of c.behaviours) lines.push(behaviourLine(b));
  }
  return lines;
}
