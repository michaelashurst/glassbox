// A fixed-seed sample of a map's behaviours, drawn into a Markdown hand-check sheet. The same map,
// seed and size always give the same bytes. The verdict lines are one per line so a later command can
// read them line by line: `- [ ] right`, `- [ ] wrong`, `- [ ] invented`, `- [ ] real gap`, `Notes:`.
import { createHash } from "node:crypto";
import type { GlassboxMap, MapBehaviour, MapComponent } from "../map/map.ts";
import { CodeGoneError, parseRef, readCitedCode } from "../view/code.ts";

export const DEFAULT_SEED = 1;
export const DEFAULT_SIZE = 50;

/** A small seeded PRNG (mulberry32): numbers in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SampledBehaviour {
  /** `component.id/behaviour.id` as the map lists them. */
  key: string;
  component: MapComponent;
  behaviour: MapBehaviour;
}

/** Every behaviour in map order. */
export function listBehaviours(map: GlassboxMap): SampledBehaviour[] {
  return map.components.flatMap((component) =>
    component.behaviours.map((behaviour) => ({ key: `${component.id}/${behaviour.id}`, component, behaviour })),
  );
}

/** `size` behaviours picked by a seeded shuffle, returned in map order; all of them when `size` is at least the count. */
export function sampleBehaviours(all: SampledBehaviour[], seed: number, size: number): SampledBehaviour[] {
  if (size >= all.length) return all;
  const rand = mulberry32(seed);
  const order = all.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const chosen = new Set(order.slice(0, size));
  return all.filter((_, i) => chosen.has(i));
}

const fenceFor = (text: string): string => {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((r) => r.length));
  return "`".repeat(longest + 1);
};

const langOf = (file: string): string => (/\.cs$/i.test(file) ? "csharp" : /\.[cm]?[jt]sx?$/i.test(file) ? "ts" : "");

function codeBlock(repo: string, ref: string): string[] {
  if (!parseRef(ref)) return [`- \`${ref}\``];
  try {
    const c = readCitedCode(repo, ref);
    const fence = fenceFor(c.text);
    return [
      `- \`${c.path}:${c.startLine}-${c.endLine}\`${c.stale ? " (code changed since the map)" : ""}`,
      "",
      `${fence}${langOf(c.path)}`,
      c.text,
      fence,
      "",
    ];
  } catch (e) {
    if (!(e instanceof CodeGoneError)) throw e;
    return [`- \`${ref}\`: code not readable: ${e.message.replace(/\s+/g, " ")}`];
  }
}

export interface SheetOptions {
  /** The repo folder the map's refs are read from. */
  repo: string;
  /** The text of map.yaml, for its hash. */
  mapText: string;
  seed: number;
  size: number;
}

export interface Sheet {
  text: string;
  /** How many behaviours the map has, and how many are on the sheet. */
  total: number;
  sampled: number;
}

export function buildSheet(map: GlassboxMap, o: SheetOptions): Sheet {
  const all = listBehaviours(map);
  const picked = sampleBehaviours(all, o.seed, o.size);
  const lines: string[] = [
    `# Hand-check sheet`,
    "",
    `- repo: ${map.repo}`,
    `- commit: ${map.commit}`,
    `- model: ${map.generator.model}`,
    `- seed: ${o.seed}`,
    `- size: ${o.size}`,
    `- map.yaml sha256: ${createHash("sha256").update(o.mapText).digest("hex")}`,
    `- behaviours on this sheet: ${picked.length} of ${all.length}`,
  ];
  if (o.size >= all.length) {
    lines.push("", `Note: ${o.size} behaviours were asked for but the map has only ${all.length}, so every behaviour is on this sheet.`);
  }
  lines.push(
    "",
    "For each behaviour mark one of right, wrong or invented by putting an x in its box. For an unverified one, also mark `real gap` if the missing test is a real gap. Write any note after `Notes:`.",
  );
  for (const s of picked) {
    const b = s.behaviour;
    lines.push("", `### ${s.key}`, "", `Claim: ${b.text}`, "", `Status: ${b.status}`, "", "Code:", "");
    if (b.evidence.length === 0) lines.push("- (none cited)");
    for (const ref of b.evidence) lines.push(...codeBlock(o.repo, ref));
    if (lines[lines.length - 1] === "") lines.pop();
    lines.push("", "Tests:", "");
    if (b.verified_by.length === 0) lines.push("- (none)");
    for (const t of b.verified_by) lines.push(`- ${t}`);
    lines.push("", "- [ ] right", "- [ ] wrong", "- [ ] invented");
    if (b.status === "unverified") lines.push("- [ ] real gap");
    lines.push("", "Notes:");
  }
  return { text: lines.join("\n") + "\n", total: all.length, sampled: picked.length };
}
