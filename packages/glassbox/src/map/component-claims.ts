// `glassbox map <repo> --claude`, step 2: Claude writes each component's claims through the tools
// (architecture note §1 step 3). One `claude -p` call per component, up to `--jobs` at once, with only the
// glassbox tools allowed. The prompt holds the component's id, description, files and clusters, never
// code: Claude reads signatures first (cluster, get_declaration) and the code of one cited piece at a
// time (code). Each answer is a claims file for that component alone; the answers are merged into
// .glassbox/claims.json, which the existing generator (`mapToFiles`) then holds to the facts.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stableJsonText } from "../crawl.ts";
import { ClaimsError, parseClaims, slug } from "./claims.ts";
import type { ClaimComponent, Claims } from "./claims.ts";
import { MapInputError, repoName } from "./command.ts";
import { callClaudeAsync, withGlassboxToolsAsync } from "./group.ts";
import type { CallRecord, ComponentsFile, GroupedComponent, MapRunFile } from "./group.ts";

/** The calls made for the claims, one entry per call, grouped by component in the components' order. */
export interface ClaimsRun {
  calls: (CallRecord & { kind: "claims"; component: string; /** Calls made for this component. */ attempts?: number; status: "ok" | "failed" })[];
  totals: {
    calls: number;
    durationMs: number;
    costUsd: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    toolCalls: number;
    failedCalls: number;
    componentsNotWritten: string[];
  };
}

/** The instruction for one component. No code. */
export function componentPrompt(repo: string, component: GroupedComponent, id: string, problems: string[] = []): string {
  const lines = [
    `You are describing one component of the repository "${repo}" for a reader who has not seen it.`,
    `The component is "${component.name}" (id "${id}"): ${component.description}`,
    "Its files:",
    ...component.files.map((f) => `- ${f}`),
    component.clusters.length > 0 ? `The crawler's clusters it is made from: ${component.clusters.join(", ")}` : "It is made from no crawler cluster.",
    "Use the glassbox tools (cluster, get_declaration, callers, callees, tests_for, list_entry_points, code). Read signatures first: call cluster and get_declaration before anything else. Read code with the code tool only for one cited piece at a time, never a whole file.",
    "Claim only what you found evidence for. Write the component's behaviours (what it does, each cited with the code that does it as `file#symbol` from the tools), its inputs and its outputs (each with a name, a type and evidence). Cite only files of this component, and the `key` exactly as the tools give it (a C# overload keeps its parameter types, such as `Calc.Run(int)`). A behaviour may cite tests as {file, test} or {file, group} when tests_for names them.",
    "Answer with only a JSON object, no other text:",
    `{"components":[{"id":"${id}","name":${JSON.stringify(component.name)},"purpose":"one line","files":["path"],"symbols":["path#symbol"],` +
      '"behaviours":[{"text":"...","status":"unverified","tests":[],"code":["path#symbol"]}],' +
      '"inputs":[{"name":"...","type":"...","evidence":["path#symbol"]}],"outputs":[{"name":"...","type":"...","evidence":["path#symbol"]}]}],"gaps":["open questions, if any"]}',
    "Describe only this one component: no other components, connections or unassigned files.",
  ];
  if (problems.length > 0) lines.push("Your previous answer had these problems; fix them:", ...problems.map((p) => `- ${p}`));
  return lines.join("\n");
}

/** Reads Claude's answer for one component: its claims, restricted to it, or the problems. */
export function checkComponentClaims(answer: string, component: GroupedComponent, id: string): { claims?: Claims; problems: string[] } {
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
  let claims: Claims;
  try {
    claims = parseClaims(data);
  } catch (e) {
    if (e instanceof ClaimsError) return { problems: e.problems.slice(0, 10) };
    throw e;
  }
  if (claims.components.length !== 1) return { problems: [`the answer must have exactly one component ("${component.name}"), it has ${claims.components.length}`] };
  const c = claims.components[0]!;
  const problems: string[] = [];
  const own = new Set(component.files);
  const outside = (cite: string): boolean => !own.has(cite.split("#")[0]!);
  const cited = [...c.files, ...c.symbols, ...c.behaviours.flatMap((b) => b.code), ...(c.inputs ?? []).flatMap((p) => p.evidence), ...(c.outputs ?? []).flatMap((p) => p.evidence)];
  for (const cite of [...new Set(cited.filter(outside))]) problems.push(`"${cite}" is not a file of "${component.name}"`);
  if (c.behaviours.length === 0) problems.push("the component has no behaviours");
  for (const b of c.behaviours) if (b.code.length === 0) problems.push(`behaviour "${b.text}" cites no code`);
  if (problems.length > 0) return { problems };
  const restricted: ClaimComponent = { ...c, id, name: component.name, purpose: c.purpose || component.description, files: c.files.length + c.symbols.length === 0 ? [...component.files] : c.files };
  return { claims: { components: [restricted], unassigned: [], unlinkedTests: [], gaps: claims.gaps }, problems };
}

/** Merges the components' claims into one claims file. */
export function mergeClaims(parts: Claims[], model: string | null): Claims {
  return {
    components: parts.flatMap((p) => p.components),
    unassigned: [],
    unlinkedTests: [],
    gaps: parts.flatMap((p) => p.gaps),
    generator: { model: model ?? "unknown", prompt: "glassbox map --claude: one claude -p call per component, through the glassbox tools" },
  };
}

/** How many component calls run at once unless `--jobs` says otherwise. */
export const DEFAULT_JOBS = 6;

/** Thrown when some components' claims could not be written; map-run.json still records every call. */
export class ComponentsNotWrittenError extends Error {
  readonly components: string[];
  constructor(components: string[], detail: string) {
    super(`claims not written for ${components.length} component${components.length === 1 ? "" : "s"}: ${components.join(", ")}\n${detail}`);
    this.name = "ComponentsNotWrittenError";
    this.components = components;
  }
}

/**
 * Asks Claude for each component's claims, up to `jobs` calls at once. A call that fails (claude exits
 * non-zero, prints no JSON, or the answer is invalid) is retried once, with the problems when there
 * are any. Writes the merged claims.json (only when every component was written) and the calls'
 * usage under `claims` in map-run.json (always). Needs components.json from the grouping step. Throws
 * a `MapInputError` for a missing input and a `ComponentsNotWrittenError` naming the components that
 * are still wrong after the retry; then claims.json is not written.
 */
export async function claimsToFiles(repo: string, jobs = DEFAULT_JOBS): Promise<{ claimsFile: string; claims: Claims; run: ClaimsRun }> {
  const dir = path.join(path.resolve(repo), ".glassbox");
  const factsFile = path.join(dir, "facts.json");
  const componentsFile = path.join(dir, "components.json");
  if (!existsSync(factsFile)) throw new MapInputError(`no facts.json in ${dir}: run \`glassbox crawl\` on the repo first`);
  if (!existsSync(componentsFile)) throw new MapInputError(`no components.json in ${dir}: the grouping step writes it`);
  const grouped = JSON.parse(readFileSync(componentsFile, "utf8")) as ComponentsFile;
  if (!Array.isArray(grouped.components)) throw new MapInputError("components.json is not the shape glassbox map --claude writes");
  const name = repoName(repo);

  const taken = new Set<string>();
  const work = grouped.components.map((component) => {
    let id = slug(component.name);
    for (let n = 2; taken.has(id); n++) id = `${slug(component.name)}-${n}`;
    taken.add(id);
    return { component, id };
  });

  return withGlassboxToolsAsync(repo, async (mcpConfig) => {
    let model: string | null = null;
    // One slot per component, so the merge and the record keep the components' order whatever finishes first.
    const slots: { calls: ClaimsRun["calls"]; got?: Claims; problems: string[] }[] = work.map(() => ({ calls: [], problems: [] }));

    const doComponent = async (i: number): Promise<void> => {
      const { component, id } = work[i]!;
      const slot = slots[i]!;
      for (let attempt = 1; attempt <= 2 && !slot.got; attempt++) {
        const started = Date.now();
        const base = { component: id, kind: "claims" as const };
        try {
          const call = await callClaudeAsync(repo, mcpConfig, componentPrompt(name, component, id, slot.problems), attempt);
          model = call.model ?? model;
          const checked = checkComponentClaims(call.text, component, id);
          call.record.problems = checked.problems;
          slot.calls.push({ ...base, ...call.record, status: checked.claims ? "ok" : "failed" });
          slot.problems = checked.problems;
          slot.got = checked.claims;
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

    const calls = slots.flatMap((s) => s.calls);
    const sum = (f: (c: ClaimsRun["calls"][number]) => number): number => calls.reduce((s, c) => s + f(c), 0);
    const failed = work.filter((_, i) => !slots[i]!.got);
    const run: ClaimsRun = {
      calls,
      totals: {
        calls: calls.length,
        durationMs: sum((c) => c.durationMs),
        costUsd: sum((c) => c.costUsd),
        inputTokens: sum((c) => c.usage.inputTokens),
        outputTokens: sum((c) => c.usage.outputTokens),
        cacheReadTokens: sum((c) => c.usage.cacheReadTokens),
        cacheCreationTokens: sum((c) => c.usage.cacheCreationTokens),
        toolCalls: sum((c) => c.toolCalls ?? 0),
        failedCalls: calls.filter((c) => c.status === "failed").length,
        componentsNotWritten: failed.map((w) => w.id),
      },
    };
    const runFile = path.join(dir, "map-run.json");
    const previous = existsSync(runFile) ? (JSON.parse(readFileSync(runFile, "utf8")) as MapRunFile) : { format: 1 };
    writeFileSync(runFile, stableJsonText({ ...previous, claims: run }));

    if (failed.length > 0) {
      const detail = failed.map((w) => `"${w.component.name}" is still not valid after one retry:\n${slots[work.indexOf(w)]!.problems.join("\n")}`).join("\n");
      throw new ComponentsNotWrittenError(failed.map((w) => w.component.name), detail);
    }
    const claims = mergeClaims(slots.map((s) => s.got!), model);
    const claimsFile = path.join(dir, "claims.json");
    writeFileSync(claimsFile, stableJsonText(claims));
    return { claimsFile, claims, run };
  });
}
