// The text of a map diff, in the style of docs/recommendation/map-file.md §5.
import type { BehaviourChange, ConnectionChange, MapDiff, PortChange } from "./diff.ts";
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
  if (b.codeChanged) parts.push("code changed");
  if (b.testsChanged) parts.push("tests changed");
  return `  ~ behaviour  ${parts.join("   ")}`;
}

function portLine(p: PortChange): string {
  const sign = p.kind === "added" ? "+" : p.kind === "removed" ? "−" : "~";
  const head = `  ${sign} ${p.direction}  `;
  if (p.kind !== "changed") return `${head}${flat(p.name)}   ${oneLine(p.type)}`;
  const name = p.nameFrom !== undefined ? `${flat(p.nameFrom)} → ${flat(p.name)}` : flat(p.name);
  return `${head}${name}${p.typeFrom !== undefined ? `   ${oneLine(p.typeFrom)} → ${oneLine(p.type)}` : ""}`;
}

function connectionLines(c: ConnectionChange): string[] {
  const w = c.was;
  if (c.kind !== "changed" || !w) {
    const sign = c.kind === "added" ? "+" : "−";
    return [`  ${sign} ${flat(c.from)} → ${flat(c.to)}   ${oneLine(c.carries)}   ${c.type}   ${c.connKind}`];
  }
  const lines = [`  ~ ${flat(c.from)} → ${flat(c.to)}`];
  if (w.from !== undefined) lines.push(`      from  ${flat(w.from)} → ${flat(c.from)}`);
  if (w.to !== undefined) lines.push(`      to  ${flat(w.to)} → ${flat(c.to)}`);
  if (w.carries !== undefined) lines.push(`      carries  ${oneLine(w.carries)} → ${oneLine(c.carries)}`);
  if (w.type !== undefined) lines.push(`      type  ${w.type} → ${c.type}`);
  if (w.kind !== undefined) lines.push(`      kind  ${w.kind} → ${c.connKind}`);
  return lines;
}

/** The diff as lines; "No changes" when there is none. */
export function formatDiff(d: MapDiff): string[] {
  if (!hasChanges(d)) return ["No changes"];
  const changed = d.added.length + d.removed.length + d.changed.length;
  const conns = d.connections.length ? ` · ${d.connections.length} connection${d.connections.length === 1 ? "" : "s"} changed` : "";
  const lines = [`glassbox diff  ${d.oldCommit.slice(0, 7)} → ${d.newCommit.slice(0, 7)}   ${changed} component${changed === 1 ? "" : "s"} changed · ${d.unchanged} unchanged${conns}`];
  for (const a of d.added) lines.push("", `+ ${flat(a.name)}   (${a.id})`);
  for (const r of d.removed) lines.push("", `− ${flat(r.name)}   (${r.id})`);
  for (const c of d.changed) {
    lines.push("", flat(c.name));
    if (c.nameChange) lines.push(`  ~ name  ${flat(c.nameChange.from)} → ${flat(c.nameChange.to)}`);
    if (c.summaryChange) lines.push(`  ~ summary  ${flat(c.summaryChange.from)} → ${flat(c.summaryChange.to)}`);
    if (c.codeChanged) lines.push("  ~ code changed");
    for (const p of c.ports) lines.push(portLine(p));
    for (const b of c.behaviours) lines.push(behaviourLine(b));
  }
  if (d.connections.length > 0) {
    lines.push("", "Connections");
    for (const c of d.connections) lines.push(...connectionLines(c));
  }
  return lines;
}
