// `glassbox map <repo> --claude`, step 1: Claude groups the crawler's clusters into named components
// (docs/proposals: architecture note §1 step 2). One `claude -p --output-format json` call with the
// glassbox query tools attached as an MCP server; the prompt holds the repo's name and the
// instruction, no code. The answer is checked (every source file in exactly one component, generated
// code in components of its own); when it fails, Claude is asked once more with the problems listed.
// Writes .glassbox/components.json and .glassbox/map-run.json (usage, cost and time of each call).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stableJsonText } from "../crawl.ts";
import type { Facts } from "../crawl.ts";
import { MapInputError, repoName } from "./command.ts";

/** One component Claude proposes. */
export interface GroupedComponent {
  name: string;
  /** One line. */
  description: string;
  /** Source files, exactly as in facts.json. */
  files: string[];
  /** The clusters (their ids) it is made from, whole or in part. */
  clusters: string[];
  /** True for the components of generated code. */
  generated: boolean;
}

/** Why clusters were merged or split. */
export interface GroupingDecision {
  kind: "merged" | "split";
  clusters: string[];
  components: string[];
  reason: string;
}

export interface ComponentsFile {
  format: 1;
  commit: string | null;
  components: GroupedComponent[];
  decisions: GroupingDecision[];
}

export interface CallRecord {
  attempt: number;
  durationMs: number;
  apiDurationMs: number | null;
  costUsd: number;
  usage: { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheCreationTokens: number };
  /** The problems the answer had (empty when it passed). */
  problems: string[];
  /** Tool calls Claude made (counted from the streamed events; only the parallel claims calls). */
  toolCalls?: number;
  /** The name of each tool call Claude made, in order (only the streamed calls); all should be `mcp__glassbox__*`. */
  toolNames?: string[];
}

/**
 * The tool flags for every `claude -p` call: `--tools ""` turns off all built-in tools (Read, Grep, Glob,
 * Bash…), `--strict-mcp-config` uses only our config, and `--allowedTools` lets the glassbox tools run unasked.
 */
export const CLAUDE_TOOL_FLAGS = ["--tools", "", "--strict-mcp-config", "--allowedTools", "mcp__glassbox__*"];

export interface MapRunFile {
  format: 1;
  step: "group-clusters";
  model: string | null;
  calls: CallRecord[];
  totals: { calls: number; durationMs: number; costUsd: number; inputTokens: number; outputTokens: number };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** The instruction. No code: Claude reads the crawl through the tools. */
export function groupPrompt(repo: string, problems: string[] = [], unclustered: string[] = []): string {
  const lines = [
    `You are mapping the code of the repository "${repo}" for a reader who has not seen it.`,
    "Use the glassbox tools (list_clusters, cluster, list_entry_points, get_declaration, code) to look at the crawler's clusters.",
    "Group them into components: named capabilities, each with a one-line description. Aim for 4 to 8 components for a library of this size; none may be a grab-bag of unrelated helpers.",
    "Merge clusters that serve one capability and split a cluster that mixes several. Every source file must be in exactly one component: the files of the clusters, and the files in no cluster listed below. Generated files go in components of their own (set generated: true) and never share one with hand-written code.",
    "Answer with only a JSON object, no other text:",
    '{"components":[{"name":"...","description":"one line","files":["path"],"clusters":["cluster:id"],"generated":false}],' +
      '"decisions":[{"kind":"merged"|"split","clusters":["cluster:id"],"components":["name"],"reason":"why"}]}',
    "Every merge or split needs a decision with its reason.",
  ];
  if (unclustered.length > 0) lines.push("Source files that are in no cluster (barrels, type-only modules); place each in a component too:", ...unclustered.map((f) => `- ${f}`));
  if (problems.length > 0) lines.push("Your previous answer had these problems; fix them:", ...problems.map((p) => `- ${p}`));
  return lines.join("\n");
}

/** Reads Claude's answer text as components and decisions; problems are one line each. */
export function checkGrouping(answer: string, facts: Pick<Facts, "modules" | "clusters">): { file?: Pick<ComponentsFile, "components" | "decisions">; problems: string[] } {
  const problems: string[] = [];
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
  if (!isObj(data) || !Array.isArray(data.components)) return { problems: ["the answer is not a JSON object with a components list"] };
  const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : []);
  const components: GroupedComponent[] = [];
  data.components.forEach((c, i) => {
    if (!isObj(c) || typeof c.name !== "string" || c.name === "" || typeof c.description !== "string" || c.description === "") {
      problems.push(`components/${i} needs a name and a one-line description`);
      return;
    }
    components.push({ name: c.name, description: c.description.replace(/\s*\n\s*/g, " "), files: strings(c.files), clusters: strings(c.clusters), generated: c.generated === true });
  });
  const generated = new Set(facts.modules.filter((m) => m.generated).map((m) => m.file));
  const known = new Set(facts.modules.map((m) => m.file));
  const owner = new Map<string, string>();
  const names = new Set<string>();
  for (const c of components) {
    if (names.has(c.name)) problems.push(`two components are named "${c.name}"`);
    names.add(c.name);
    if (c.files.length === 0) problems.push(`component "${c.name}" has no files`);
    for (const f of c.files) {
      if (!known.has(f)) problems.push(`"${f}" (in "${c.name}") is not a source file in the crawl`);
      else if (owner.has(f)) problems.push(`"${f}" is in both "${owner.get(f)}" and "${c.name}"`);
      else owner.set(f, c.name);
    }
    const g = c.files.filter((f) => generated.has(f)).length;
    if (g > 0 && g < c.files.length) problems.push(`component "${c.name}" mixes generated and hand-written files`);
    c.generated = g > 0 && g === c.files.length;
  }
  for (const m of facts.modules) if (!owner.has(m.file)) problems.push(`"${m.file}" is in no component`);
  const clusterIds = new Set(facts.clusters.map((c) => c.id));
  const decisions: GroupingDecision[] = [];
  (Array.isArray(data.decisions) ? data.decisions : []).forEach((d, i) => {
    if (!isObj(d) || (d.kind !== "merged" && d.kind !== "split") || typeof d.reason !== "string" || d.reason.trim() === "") {
      problems.push(`decisions/${i} needs a kind (merged or split) and a reason`);
      return;
    }
    const cl = strings(d.clusters);
    for (const id of cl) if (!clusterIds.has(id)) problems.push(`decisions/${i} names "${id}", which is not a cluster`);
    decisions.push({ kind: d.kind, clusters: cl, components: strings(d.components), reason: d.reason.trim() });
  });
  // c2: every merge or split carries a reason.
  const inComponents = new Map<string, Set<string>>();
  for (const c of components) {
    for (const id of c.clusters) {
      if (!clusterIds.has(id)) {
        problems.push(`component "${c.name}" names "${id}", which is not a cluster`);
        continue;
      }
      if (!inComponents.has(id)) inComponents.set(id, new Set());
      inComponents.get(id)!.add(c.name);
    }
    const ids = [...new Set(c.clusters.filter((id) => clusterIds.has(id)))];
    if (ids.length > 1) {
      const covered = decisions.some((d) => d.kind === "merged" && (d.components.includes(c.name) || ids.every((id) => d.clusters.includes(id))));
      if (!covered) problems.push(`component "${c.name}" merges ${ids.length} clusters but no "merged" decision gives the reason`);
    }
  }
  for (const [id, comps] of inComponents) {
    if (comps.size > 1 && !decisions.some((d) => d.kind === "split" && d.clusters.includes(id))) {
      problems.push(`cluster "${id}" is split over ${[...comps].map((n) => `"${n}"`).join(", ")} but no "split" decision gives the reason`);
    }
  }
  return problems.length > 0 ? { problems } : { file: { components, decisions }, problems };
}

/** What `claude -p --output-format json` printed: the answer text and what the call cost. */
function readCall(stdout: string, attempt: number): { text: string; model: string | null; record: CallRecord } {
  let o: unknown;
  try {
    o = JSON.parse(stdout);
  } catch {
    throw new Error("claude did not print JSON (is `claude -p --output-format json` available?)");
  }
  if (!isObj(o)) throw new Error("claude's output is not a JSON object");
  if (o.is_error === true) throw new Error(`claude reported an error: ${typeof o.result === "string" ? o.result : "no message"}`);
  const u = isObj(o.usage) ? o.usage : {};
  const model = isObj(o.modelUsage) ? Object.keys(o.modelUsage)[0] ?? null : null;
  return {
    text: typeof o.result === "string" ? o.result : "",
    model,
    record: {
      attempt,
      durationMs: num(o.duration_ms),
      apiDurationMs: typeof o.duration_api_ms === "number" ? o.duration_api_ms : null,
      costUsd: num(o.total_cost_usd),
      usage: { inputTokens: num(u.input_tokens), outputTokens: num(u.output_tokens), cacheReadTokens: num(u.cache_read_input_tokens), cacheCreationTokens: num(u.cache_creation_input_tokens) },
      problems: [],
    },
  };
}

const CLI = fileURLToPath(new URL("../cli.ts", import.meta.url));

/** Runs `fn` with an MCP config file that serves the glassbox tools over `repo`'s crawl. */
export function withGlassboxTools<T>(repo: string, fn: (mcpConfig: string) => T): T {
  const tmp = mkdtempSync(path.join(tmpdir(), "glassbox-mcp-"));
  try {
    const mcpConfig = path.join(tmp, "mcp.json");
    writeFileSync(mcpConfig, JSON.stringify({ mcpServers: { glassbox: { command: process.execPath, args: [CLI, "tools", path.resolve(repo)] } } }));
    return fn(mcpConfig);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** One `claude -p` call with only the glassbox tools allowed; throws when claude can't run or fails. */
export function callClaude(repo: string, mcpConfig: string, prompt: string, attempt: number): { text: string; model: string | null; record: CallRecord } {
  const r = spawnSync("claude", ["-p", "--output-format", "json", "--mcp-config", mcpConfig, ...CLAUDE_TOOL_FLAGS], {
    input: prompt,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    cwd: path.resolve(repo),
  });
  if (r.error) throw new Error(`could not run claude: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`claude exited ${r.status}: ${(r.stderr || r.stdout).trim().slice(0, 500)}`);
  return readCall(r.stdout, attempt);
}

/** Like `withGlassboxTools`, for work that waits (the parallel claims calls). */
export async function withGlassboxToolsAsync<T>(repo: string, fn: (mcpConfig: string) => Promise<T>): Promise<T> {
  const tmp = mkdtempSync(path.join(tmpdir(), "glassbox-mcp-"));
  try {
    const mcpConfig = path.join(tmp, "mcp.json");
    writeFileSync(mcpConfig, JSON.stringify({ mcpServers: { glassbox: { command: process.execPath, args: [CLI, "tools", path.resolve(repo)] } } }));
    return await fn(mcpConfig);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * One `claude -p` call that doesn't block, so several can run at once. Streams the events so the tool
 * calls can be counted (`toolCalls` on the record). Rejects when claude can't run, exits non-zero, or
 * prints no result.
 */
export function callClaudeAsync(repo: string, mcpConfig: string, prompt: string, attempt: number): Promise<{ text: string; model: string | null; record: CallRecord }> {
  return new Promise((resolve, reject) => {
    const child = spawn("claude", ["-p", "--output-format", "stream-json", "--verbose", "--mcp-config", mcpConfig, ...CLAUDE_TOOL_FLAGS], {
      cwd: path.resolve(repo),
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (d: string) => (stdout += d));
    child.stderr.setEncoding("utf8").on("data", (d: string) => (stderr += d));
    child.on("error", (e) => reject(new Error(`could not run claude: ${e.message}`)));
    child.stdin.on("error", () => {});
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`claude exited ${code}: ${(stderr || stdout).trim().slice(0, 500)}`));
      let result: string | undefined;
      const toolNames: string[] = [];
      for (const line of stdout.split("\n")) {
        if (line.trim() === "") continue;
        let ev: unknown;
        try {
          ev = JSON.parse(line);
        } catch {
          continue;
        }
        if (!isObj(ev)) continue;
        if (ev.type === "result") result = line;
        else if (ev.type === "assistant" && isObj(ev.message) && Array.isArray(ev.message.content)) {
          for (const b of ev.message.content) if (isObj(b) && b.type === "tool_use") toolNames.push(typeof b.name === "string" ? b.name : "(unnamed)");
        }
      }
      if (result === undefined) return reject(new Error("claude did not print JSON (is `claude -p --output-format stream-json` available?)"));
      try {
        const call = readCall(result, attempt);
        call.record.toolCalls = toolNames.length;
        call.record.toolNames = toolNames;
        resolve(call);
      } catch (e) {
        reject(e as Error);
      }
    });
    child.stdin.end(prompt);
  });
}

/**
 * Groups the repo's clusters with Claude and writes components.json and map-run.json beside facts.json.
 * Needs `claude` on PATH. Throws a `MapInputError` (exit 2) for a missing crawl, an `Error` when claude
 * fails or its answer is still wrong after the one retry; then nothing is written.
 */
export function groupToFiles(repo: string): { componentsFile: string; runFile: string; components: ComponentsFile; run: MapRunFile } {
  const dir = path.join(path.resolve(repo), ".glassbox");
  const factsFile = path.join(dir, "facts.json");
  if (!existsSync(factsFile)) throw new MapInputError(`no facts.json in ${dir}: run \`glassbox crawl\` on the repo first`);
  const facts = JSON.parse(readFileSync(factsFile, "utf8")) as Facts;
  if (!isObj(facts) || !Array.isArray(facts.modules) || !Array.isArray(facts.clusters)) throw new MapInputError("facts.json is not the shape glassbox crawl writes (format 1)");

  return withGlassboxTools(repo, (mcpConfig) => {
    const name = repoName(repo);
    const clustered = new Set(facts.clusters.flatMap((c) => (Array.isArray(c.files) ? c.files : [])));
    const unclustered = facts.modules.map((m) => m.file).filter((f) => !clustered.has(f));
    const calls: CallRecord[] = [];
    let model: string | null = null;
    let problems: string[] = [];
    for (let attempt = 1; attempt <= 2; attempt++) {
      const call = callClaude(repo, mcpConfig, groupPrompt(name, problems, unclustered), attempt);
      model = call.model ?? model;
      const checked = checkGrouping(call.text, facts);
      call.record.problems = checked.problems;
      calls.push(call.record);
      problems = checked.problems;
      if (checked.file) {
        const components: ComponentsFile = { format: 1, commit: facts.commit ?? null, ...checked.file };
        const sum = (f: (c: CallRecord) => number): number => calls.reduce((s, c) => s + f(c), 0);
        const run: MapRunFile = {
          format: 1,
          step: "group-clusters",
          model,
          calls,
          totals: { calls: calls.length, durationMs: sum((c) => c.durationMs), costUsd: sum((c) => c.costUsd), inputTokens: sum((c) => c.usage.inputTokens), outputTokens: sum((c) => c.usage.outputTokens) },
        };
        const componentsFile = path.join(dir, "components.json");
        const runFile = path.join(dir, "map-run.json");
        writeFileSync(componentsFile, stableJsonText(components));
        writeFileSync(runFile, stableJsonText(run));
        return { componentsFile, runFile, components, run };
      }
    }
    throw new Error(`claude's grouping is still not valid after one retry:\n${problems.join("\n")}`);
  });
}
