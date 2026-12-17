// `glassbox map <repo> --claude`, step 2: Claude writes each component's claims through the tools
// (architecture note §1 step 3). One `claude -p` call per component, one at a time, with only the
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
import { callClaude, withGlassboxTools } from "./group.ts";
import type { CallRecord, ComponentsFile, GroupedComponent, MapRunFile } from "./group.ts";

/** The calls made for the claims, in the order made. */
export interface ClaimsRun {
  calls: (CallRecord & { component: string })[];
  totals: { calls: number; durationMs: number; costUsd: number; inputTokens: number; outputTokens: number };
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
    "Claim only what you found evidence for. Write the component's behaviours (what it does, each cited with the code that does it as `file#symbol` from the tools), its inputs and its outputs (each with a name, a type and evidence). Cite only files of this component. A behaviour may cite tests as {file, test} or {file, group} when tests_for names them.",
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

/**
 * Asks Claude for each component's claims (one call at a time, one retry each), and writes the merged
 * claims.json and the calls' usage under `claims` in map-run.json. Needs components.json from the
 * grouping step. Throws a `MapInputError` for a missing input and an `Error` when a component's claims
 * are still wrong after the retry; then claims.json is not written.
 */
export function claimsToFiles(repo: string): { claimsFile: string; claims: Claims; run: ClaimsRun } {
  const dir = path.join(path.resolve(repo), ".glassbox");
  const factsFile = path.join(dir, "facts.json");
  const componentsFile = path.join(dir, "components.json");
  if (!existsSync(factsFile)) throw new MapInputError(`no facts.json in ${dir}: run \`glassbox crawl\` on the repo first`);
  if (!existsSync(componentsFile)) throw new MapInputError(`no components.json in ${dir}: the grouping step writes it`);
  const grouped = JSON.parse(readFileSync(componentsFile, "utf8")) as ComponentsFile;
  if (!Array.isArray(grouped.components)) throw new MapInputError("components.json is not the shape glassbox map --claude writes");
  const name = repoName(repo);

  return withGlassboxTools(repo, (mcpConfig) => {
    const calls: ClaimsRun["calls"] = [];
    const parts: Claims[] = [];
    let model: string | null = null;
    const taken = new Set<string>();
    for (const component of grouped.components) {
      let id = slug(component.name);
      for (let n = 2; taken.has(id); n++) id = `${slug(component.name)}-${n}`;
      taken.add(id);
      let problems: string[] = [];
      let got: Claims | undefined;
      for (let attempt = 1; attempt <= 2 && !got; attempt++) {
        const call = callClaude(repo, mcpConfig, componentPrompt(name, component, id, problems), attempt);
        model = call.model ?? model;
        const checked = checkComponentClaims(call.text, component, id);
        call.record.problems = checked.problems;
        calls.push({ component: id, ...call.record });
        problems = checked.problems;
        got = checked.claims;
      }
      if (!got) throw new Error(`claude's claims for "${component.name}" are still not valid after one retry:\n${problems.join("\n")}`);
      parts.push(got);
    }
    const claims = mergeClaims(parts, model);
    const claimsFile = path.join(dir, "claims.json");
    writeFileSync(claimsFile, stableJsonText(claims));
    const sum = (f: (c: CallRecord) => number): number => calls.reduce((s, c) => s + f(c), 0);
    const run: ClaimsRun = {
      calls,
      totals: { calls: calls.length, durationMs: sum((c) => c.durationMs), costUsd: sum((c) => c.costUsd), inputTokens: sum((c) => c.usage.inputTokens), outputTokens: sum((c) => c.usage.outputTokens) },
    };
    const runFile = path.join(dir, "map-run.json");
    const previous = existsSync(runFile) ? (JSON.parse(readFileSync(runFile, "utf8")) as MapRunFile) : { format: 1 };
    writeFileSync(runFile, stableJsonText({ ...previous, claims: run }));
    return { claimsFile, claims, run };
  });
}
