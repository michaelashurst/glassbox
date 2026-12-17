// `glassbox map <repo> --claude`, step 3: connections between components (architecture note §1 step 4).
// After the claims calls, one short `claude -p` call for each component that calls into another. The
// prompt holds the component's cross-component call edges as refs only, each `file:line>callee`; Claude
// answers with connections `{from, to, what, evidence: [call ref]}` and may list an edge it leaves out
// with a reason. An edge no connection covers and no reason explains goes to map-log.json as uncovered,
// so on a repo every call between components is either in a connection or listed with why not.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stableJsonText } from "../crawl.ts";
import type { Facts } from "../crawl.ts";
import type { ClaimConnection, Claims } from "./claims.ts";
import { slug } from "./claims.ts";
import { MapInputError, repoName } from "./command.ts";
import { DEFAULT_JOBS } from "./component-claims.ts";
import { callClaudeAsync, withGlassboxToolsAsync } from "./group.ts";
import type { CallRecord, ComponentsFile, MapRunFile } from "./group.ts";

/** One call from a file of one component into a file of another, as the crawl has it. */
export interface CrossEdge {
  /** `file:line>callee`, the ref a connection cites. */
  ref: string;
  from: string;
  to: string;
  /** The component ids. */
  fromComponent: string;
  toComponent: string;
  fromRef: string;
  toRef: string;
  kind: string;
}

/** An edge no connection covers, as map-log.json lists it. */
export interface UncoveredEdge {
  ref: string;
  from: string;
  to: string;
  fromComponent: string;
  toComponent: string;
  reason: string;
}

export interface ConnectionsRun {
  calls: (CallRecord & { kind: "connections"; component: string; attempts?: number; status: "ok" | "failed" })[];
  totals: { calls: number; durationMs: number; costUsd: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheCreationTokens: number; toolCalls: number; failedCalls: number; edges: number; connections: number; uncovered: number };
}

/** The ids the claims step gave the components (the same slugs, `-2` on a clash). */
export function componentIds(names: string[]): string[] {
  const taken = new Set<string>();
  return names.map((n) => {
    let id = slug(n);
    for (let k = 2; taken.has(id); k++) id = `${slug(n)}-${k}`;
    taken.add(id);
    return id;
  });
}

/** Every call the crawl resolved that crosses from one component's files into another's, each ref once, in crawl order. */
export function crossEdges(facts: Pick<Facts, "calls">, components: { id: string; files: string[] }[]): CrossEdge[] {
  const owner = new Map<string, string>();
  for (const c of components) for (const f of c.files) owner.set(f, c.id);
  const seen = new Set<string>();
  const out: CrossEdge[] = [];
  for (const c of facts.calls) {
    if (c.loose || c.toRef === null) continue;
    const toFile = c.to.slice(0, c.to.indexOf("#"));
    const a = owner.get(c.file);
    const b = owner.get(toFile);
    if (a === undefined || b === undefined || a === b) continue;
    const ref = `${c.file}:${c.line}>${c.to}`;
    if (seen.has(ref)) continue;
    seen.add(ref);
    out.push({ ref, from: c.from, to: c.to, fromComponent: a, toComponent: b, fromRef: c.fromRef, toRef: c.toRef, kind: c.kind });
  }
  return out;
}

/** The instruction for one component: its outgoing edges as refs, no code. */
export function connectionsPrompt(repo: string, name: string, id: string, edges: CrossEdge[], targets: Map<string, string>, problems: string[] = []): string {
  const lines = [
    `You are listing the connections of one component of the repository "${repo}": which other components it calls and what flows.`,
    `The component is "${name}" (id "${id}"). These calls from its files go into other components (call ref, caller, callee, kind, callee's component id):`,
    ...edges.map((e) => `- ${e.ref} | ${e.from} -> ${e.to} | ${e.kind} | ${e.toComponent} (${targets.get(e.toComponent) ?? e.toComponent})`),
    "You may use the glassbox tools (get_declaration, callers, callees, code) to see what passes between them; read signatures first, code for one cited piece at a time.",
    "Group the calls into connections: one for each component it calls and thing that flows. Say in `what` what flows (the data or request, in plain words). Cite the call refs above as evidence, copied exactly. Every call ref should be in a connection; a call you leave out goes in `leftOut` with the reason.",
    "Answer with only a JSON object, no other text:",
    `{"connections":[{"from":"${id}","to":"<callee component id>","what":"what flows","evidence":["call ref"]}],"leftOut":[{"ref":"call ref","reason":"why it is not a connection"}]}`,
  ];
  if (problems.length > 0) lines.push("Your previous answer had these problems; fix them:", ...problems.map((p) => `- ${p}`));
  return lines.join("\n");
}

export interface CheckedConnections {
  connections: { from: string; to: string; what: string; evidence: string[] }[];
  leftOut: { ref: string; reason: string }[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Reads Claude's answer for one component, holding it to the offered edges. */
export function checkConnections(answer: string, id: string, edges: CrossEdge[]): { result?: CheckedConnections; problems: string[] } {
  const text = answer.trim().replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    const a = text.indexOf("{");
    const b = text.lastIndexOf("}");
    try {
      data = a >= 0 && b > a ? JSON.parse(text.slice(a, b + 1)) : undefined;
    } catch {
      data = undefined;
    }
  }
  if (!isObj(data) || !Array.isArray(data.connections)) return { problems: ["the answer is not a JSON object with a connections list"] };
  const byRef = new Map(edges.map((e) => [e.ref, e]));
  const problems: string[] = [];
  const connections: CheckedConnections["connections"] = [];
  data.connections.forEach((c, i) => {
    const at = `connections/${i}`;
    if (!isObj(c) || typeof c.to !== "string" || typeof c.what !== "string" || c.what.trim() === "" || !Array.isArray(c.evidence) || !c.evidence.every((e) => typeof e === "string")) {
      problems.push(`${at} needs to, what and a list of call refs as evidence`);
      return;
    }
    if (c.from !== undefined && c.from !== id) problems.push(`${at}/from must be "${id}"`);
    const evidence = [...new Set(c.evidence as string[])];
    if (evidence.length === 0) problems.push(`${at} cites no call`);
    for (const ref of evidence) {
      const e = byRef.get(ref);
      if (!e) problems.push(`${at} cites "${ref}", which is not one of the calls listed`);
      else if (e.toComponent !== c.to) problems.push(`${at} cites "${ref}", which goes to "${e.toComponent}", not "${c.to}"`);
    }
    connections.push({ from: id, to: c.to, what: c.what.trim(), evidence });
  });
  const leftOut: CheckedConnections["leftOut"] = [];
  if (Array.isArray(data.leftOut)) {
    for (const l of data.leftOut) {
      if (isObj(l) && typeof l.ref === "string" && byRef.has(l.ref) && typeof l.reason === "string" && l.reason.trim() !== "") leftOut.push({ ref: l.ref, reason: l.reason.trim() });
    }
  }
  return problems.length > 0 ? { problems: problems.slice(0, 10) } : { result: { connections, leftOut }, problems };
}

/**
 * Asks Claude for the connections of each component that has calls into another, up to `jobs` at
 * once; a failed call is retried once. Adds the connections to the claims (and claims.json), records
 * the calls under `connections` in map-run.json, and returns the edges no connection covers with a
 * reason. A component whose calls both fail does not stop the map: its edges are listed as uncovered.
 */
export async function connectionsToFiles(repo: string, claims: Claims, jobs = DEFAULT_JOBS): Promise<{ claims: Claims; uncovered: UncoveredEdge[]; run: ConnectionsRun }> {
  const dir = path.join(path.resolve(repo), ".glassbox");
  const factsFile = path.join(dir, "facts.json");
  const componentsFile = path.join(dir, "components.json");
  if (!existsSync(factsFile)) throw new MapInputError(`no facts.json in ${dir}: run \`glassbox crawl\` on the repo first`);
  if (!existsSync(componentsFile)) throw new MapInputError(`no components.json in ${dir}: the grouping step writes it`);
  const facts = JSON.parse(readFileSync(factsFile, "utf8")) as Facts;
  const grouped = JSON.parse(readFileSync(componentsFile, "utf8")) as ComponentsFile;
  const ids = componentIds(grouped.components.map((c) => c.name));
  const comps = grouped.components.map((c, i) => ({ id: ids[i]!, name: c.name, files: c.files }));
  const names = new Map(comps.map((c) => [c.id, c.name]));
  const edges = crossEdges(facts, comps);
  const name = repoName(repo);

  const work = comps.map((c) => ({ ...c, edges: edges.filter((e) => e.fromComponent === c.id) })).filter((w) => w.edges.length > 0);
  type Slot = { calls: ConnectionsRun["calls"]; got?: CheckedConnections; problems: string[] };
  const slots: Slot[] = work.map(() => ({ calls: [], problems: [] }));

  await withGlassboxToolsAsync(repo, async (mcpConfig) => {
    const doComponent = async (i: number): Promise<void> => {
      const w = work[i]!;
      const slot = slots[i]!;
      for (let attempt = 1; attempt <= 2 && !slot.got; attempt++) {
        const started = Date.now();
        const base = { component: w.id, kind: "connections" as const };
        try {
          const call = await callClaudeAsync(repo, mcpConfig, connectionsPrompt(name, w.name, w.id, w.edges, names, slot.problems), attempt);
          const checked = checkConnections(call.text, w.id, w.edges);
          call.record.problems = checked.problems;
          slot.calls.push({ ...base, ...call.record, status: checked.result ? "ok" : "failed" });
          slot.problems = checked.problems;
          slot.got = checked.result;
        } catch (e) {
          const message = (e as Error).message;
          slot.calls.push({ ...base, attempt, durationMs: Date.now() - started, apiDurationMs: null, costUsd: 0, usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 }, problems: [message], toolCalls: 0, status: "failed" });
          slot.problems = [message];
        }
      }
      for (const c of slot.calls) c.attempts = slot.calls.length;
    };
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < work.length) await doComponent(next++);
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs, work.length)) }, worker));
  });

  const connections: ClaimConnection[] = [];
  const covered = new Set<string>();
  const reasons = new Map<string, string>();
  const byRef = new Map(edges.map((e) => [e.ref, e]));
  slots.forEach((slot, i) => {
    const w = work[i]!;
    if (!slot.got) {
      for (const e of w.edges) reasons.set(e.ref, `the connections call for "${w.name}" failed after one retry: ${slot.problems.join("; ")}`);
      return;
    }
    for (const c of slot.got.connections) {
      const evidence = [...new Set(c.evidence.flatMap((r) => [byRef.get(r)!.fromRef, byRef.get(r)!.toRef]))];
      connections.push({ from: c.from, to: c.to, carries: c.what, type: "call", kind: "call", evidence });
      for (const r of c.evidence) covered.add(r);
    }
    for (const l of slot.got.leftOut) reasons.set(l.ref, l.reason);
  });
  const uncovered: UncoveredEdge[] = edges
    .filter((e) => !covered.has(e.ref))
    .map((e) => ({ ref: e.ref, from: e.from, to: e.to, fromComponent: e.fromComponent, toComponent: e.toComponent, reason: reasons.get(e.ref) ?? "no connection cites it and Claude gave no reason" }));

  const all = slots.flatMap((s) => s.calls);
  const sum = (f: (c: ConnectionsRun["calls"][number]) => number): number => all.reduce((s, c) => s + f(c), 0);
  const run: ConnectionsRun = {
    calls: all,
    totals: {
      calls: all.length,
      durationMs: sum((c) => c.durationMs),
      costUsd: sum((c) => c.costUsd),
      inputTokens: sum((c) => c.usage.inputTokens),
      outputTokens: sum((c) => c.usage.outputTokens),
      cacheReadTokens: sum((c) => c.usage.cacheReadTokens),
      cacheCreationTokens: sum((c) => c.usage.cacheCreationTokens),
      toolCalls: sum((c) => c.toolCalls ?? 0),
      failedCalls: all.filter((c) => c.status === "failed").length,
      edges: edges.length,
      connections: connections.length,
      uncovered: uncovered.length,
    },
  };
  const runFile = path.join(dir, "map-run.json");
  const previous = existsSync(runFile) ? (JSON.parse(readFileSync(runFile, "utf8")) as MapRunFile) : { format: 1 };
  writeFileSync(runFile, stableJsonText({ ...previous, connections: run }));

  const withConnections: Claims = { ...claims, connections };
  writeFileSync(path.join(dir, "claims.json"), stableJsonText(withConnections));
  return { claims: withConnections, uncovered, run };
}
