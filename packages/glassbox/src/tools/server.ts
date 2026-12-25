// `glassbox tools <repo>`: the query functions (src/query/index.ts) as tools of an MCP server on
// stdio, for a client such as Claude Code. Each tool is one query; its result is the query's answer
// as JSON text, so asking through a tool gives what calling the function gives. An unknown tool,
// a bad argument or a bad ref gets a result with `isError: true` and a message; the server keeps running.
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import { openCrawl } from "../query/index.ts";
import type { Crawl } from "../query/index.ts";
import { headCommit } from "../git.ts";
import type { GapKind, GlassboxMap } from "../map/map.ts";
import { version } from "../version.ts";
import { CodeGoneError, parseRef, readCitedCode } from "../view/code.ts";
import { loadMap } from "../view/server.ts";

const GAP_KINDS: readonly GapKind[] = ["unverified-behaviour", "test-verifies-nothing-stated", "uncovered-code", "stale-evidence", "open-question"];

const refProp = {
  type: "string",
  description: "A declaration's ref from facts.json, like `src/parse.ts#parse@1a2b3c` (as returned by the other tools).",
} as const;

/** What a tool runs over: the crawl, and the repo folder (the map is read from it on each call). */
export interface ToolContext {
  crawl: Crawl;
  repo: string;
}

interface ToolDef {
  tool: Tool;
  run: (ctx: ToolContext, args: Record<string, unknown>) => unknown;
}

const refTool = (name: string, description: string, run: (c: Crawl, ref: string) => unknown): ToolDef => ({
  tool: { name, description, inputSchema: { type: "object", properties: { ref: refProp }, required: ["ref"], additionalProperties: false } },
  run: (x, a) => run(x.crawl, a.ref as string),
});

/** Which commit the map is from, against the checked-out one. No git: `head` is null and there is no warning. */
function mapInfo(repo: string, commit: string): { commit: string; head: string | null; stale: boolean; warning?: string } {
  const head = headCommit(repo);
  const stale = head !== null && commit !== head;
  return { commit, head, stale, ...(stale ? { warning: `The map is from commit ${commit.slice(0, 7)}; the repo is at ${head!.slice(0, 7)}. Rebuild with glassbox map.` } : {}) };
}

/** Runs `answer` over the map read now from the repo; with no usable map, an error saying why and how to build it. */
function overMap(repo: string, answer: (map: GlassboxMap, info: ReturnType<typeof mapInfo>) => unknown): unknown {
  const loaded = loadMap(repo);
  if ("problem" in loaded) {
    const how = " Rebuild it with `glassbox crawl` and `glassbox map`.";
    return { error: loaded.message.includes("glassbox map") ? loaded.message : loaded.message + how };
  }
  return answer(loaded.map, mapInfo(repo, loaded.map.commit));
}

/** A cited ref as its file and lines (no code text); `gone` when the working copy no longer holds it. */
function evidenceOf(repo: string, ref: string): { ref: string; path: string; start?: number; end?: number; gone?: true } {
  const parsed = parseRef(ref);
  try {
    const c = readCitedCode(repo, ref);
    return { ref, path: c.path, start: c.startLine, end: c.endLine };
  } catch (e) {
    if (!(e instanceof CodeGoneError)) throw e;
    return { ref, path: parsed?.path ?? ref, gone: true };
  }
}

/** The tools, in the order they are listed. */
export const TOOLS: ToolDef[] = [
  {
    tool: {
      name: "list_clusters",
      description: "List the clusters of the crawled repo: each one's id, name, size, files and its top declarations.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    run: (x) => x.crawl.list_clusters(),
  },
  {
    tool: {
      name: "list_entry_points",
      description: "List where the crawled repo is entered: an app's routes (path and the ref of the screen's component), or a library's public exports.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    run: (x) => x.crawl.list_entry_points(),
  },
  {
    tool: {
      name: "cluster",
      description: "One cluster in full: its members and the call edges between them.",
      inputSchema: {
        type: "object",
        properties: { id: { type: "string", description: "The cluster's id (`cluster:name`) or just its name, as listed by list_clusters." } },
        required: ["id"],
        additionalProperties: false,
      },
    },
    run: (x, a) => x.crawl.cluster(a.id as string),
  },
  {
    tool: {
      name: "list_components",
      description: "List the components of the repo's saved map (.glassbox/map.yaml): each one's id, name, summary and number of behaviours, and which commit the map is from.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    run: (x) =>
      overMap(x.repo, (map, info) => ({
        map: info,
        components: map.components.map((c) => ({ id: c.id, name: c.name, summary: c.summary, behaviours: c.behaviours.length })),
      })),
  },
  {
    tool: {
      name: "component",
      description:
        "One component of the saved map in full: its behaviours with status, verifying tests, and each cited file with its lines (no code: use `code` for that).",
      inputSchema: {
        type: "object",
        properties: { id: { type: "string", description: "The component's id or just its name, as listed by list_components." } },
        required: ["id"],
        additionalProperties: false,
      },
    },
    run: (x, a) =>
      overMap(x.repo, (map, info) => {
        const want = a.id as string;
        const c = map.components.find((k) => k.id === want) ?? map.components.find((k) => k.name === want);
        if (!c) return { error: `no component "${want}": the components are ${map.components.map((k) => k.id).join(", ")}`, map: info };
        return {
          map: info,
          component: {
            id: c.id,
            name: c.name,
            summary: c.summary,
            behaviours: c.behaviours.map((b) => ({
              id: b.id,
              text: b.text,
              status: b.status,
              verified_by: b.verified_by,
              evidence: b.evidence.map((r) => evidenceOf(x.repo, r)),
            })),
          },
        };
      }),
  },
  {
    tool: {
      name: "tests_covering",
      description:
        "The tests of the saved map whose coverage includes a function (map.tests[].covers), each with its status and the behaviours it verifies. " +
        "Unlike tests_for (the crawl's facts.json, by declaration ref), this reads the map and takes a ref, `path#symbol` or a bare symbol name; " +
        "a test with per-class coverage is marked, as its link to the function is weaker.",
      inputSchema: {
        type: "object",
        properties: { symbol: { type: "string", description: "An evidence ref (`src/a.ts#f@1a2b3c`), `src/a.ts#f`, or a bare symbol name `f`." } },
        required: ["symbol"],
        additionalProperties: false,
      },
    },
    run: (x, a) =>
      overMap(x.repo, (map, info) => {
        const want = a.symbol as string;
        const bare = want.replace(/@[0-9a-f]{6}$/, "");
        const hashAt = bare.indexOf("#");
        const wantPath = hashAt < 0 ? null : bare.slice(0, hashAt);
        const wantSymbol = hashAt < 0 ? bare : bare.slice(hashAt + 1);
        const covers = (ref: string): boolean => {
          if (ref === want) return true;
          const p = /^([^#]+)#([^@]+)(@[0-9a-f]{6})?$/.exec(ref);
          if (!p) return false;
          // Path and symbol only: a different @hash is the same function at another version.
          return p[2] === wantSymbol && (wantPath === null || p[1] === wantPath);
        };
        const tests = map.tests
          .filter((t) => t.covers.some(covers))
          .map((t) => ({
            id: t.id,
            file: t.file,
            name: t.name,
            status: t.status,
            verifies: t.verifies,
            coverage: t.coverage ?? null,
            ...(t.coverage === "per-class" ? { note: "Coverage is per class: it can't tell this test from its neighbours, so its link to this function is weaker." } : {}),
          }));
        return { map: info, tests, ...(tests.length === 0 ? { note: `No test in the map covers "${want}".` } : {}) };
      }),
  },
  {
    tool: {
      name: "list_gaps",
      description: `The gaps of the saved map: each one's kind, what it points at (ref) and its note. Optionally only one kind: ${GAP_KINDS.join(", ")}.`,
      inputSchema: {
        type: "object",
        properties: { kind: { type: "string", description: `Only gaps of this kind: ${GAP_KINDS.join(", ")}.` } },
        additionalProperties: false,
      },
    },
    run: (x, a) =>
      overMap(x.repo, (map, info) => {
        const kind = a.kind as string | undefined;
        if (kind !== undefined && !(GAP_KINDS as readonly string[]).includes(kind)) return { error: `unknown gap kind "${kind}": the kinds are ${GAP_KINDS.join(", ")}`, map: info };
        const gaps = map.gaps.filter((g) => kind === undefined || g.kind === kind).map((g) => ({ kind: g.kind, ref: g.ref ?? null, note: g.note }));
        return { map: info, gaps };
      }),
  },
  refTool("get_declaration", "One function, method or class in full: signature, doc, callers, callees, and the tests that ran it.", (c, r) => c.get_declaration(r)),
  refTool("callers", "Where a declaration is called from.", (c, r) => c.callers(r)),
  refTool("callees", "What a declaration calls, and what it calls outside the repo.", (c, r) => c.callees(r)),
  refTool("tests_for", "The tests that ran a declaration, with their status.", (c, r) => c.tests_for(r)),
  {
    tool: {
      name: "code",
      description: "The source code of a declaration (or a whole file's `file#*@hash` ref), cut to max_lines.",
      inputSchema: {
        type: "object",
        properties: { ref: refProp, max_lines: { type: "integer", minimum: 1, description: "The most lines to return (default 80)." } },
        required: ["ref"],
        additionalProperties: false,
      },
    },
    run: (x, a) => x.crawl.code(a.ref as string, a.max_lines as number | undefined),
  },
];

const failure = (message: string): CallToolResult => ({ isError: true, content: [{ type: "text", text: JSON.stringify({ error: message }) }] });

/** Checks `args` against the tool's input schema (types of the properties, required ones, no others); returns why not, or null. */
function badArguments(def: ToolDef, args: unknown): string | null {
  if (typeof args !== "object" || args === null || Array.isArray(args)) return `${def.tool.name}: the arguments must be an object`;
  const schema = def.tool.inputSchema as { properties: Record<string, { type: string; minimum?: number }>; required?: string[] };
  const given = args as Record<string, unknown>;
  for (const k of schema.required ?? []) if (given[k] === undefined) return `${def.tool.name}: missing argument "${k}"`;
  for (const [k, v] of Object.entries(given)) {
    const p = schema.properties[k];
    if (!p) return `${def.tool.name}: unknown argument "${k}"`;
    if (v === undefined) continue;
    const ok = p.type === "string" ? typeof v === "string" : Number.isInteger(v) && (v as number) >= (p.minimum ?? -Infinity);
    if (!ok) return `${def.tool.name}: argument "${k}" must be ${p.type === "string" ? "a string" : `an integer >= ${p.minimum ?? 0}`}`;
  }
  return null;
}

/** Runs the tool `name` over `crawl`: its answer as JSON text, or an error result. Never throws. */
export function callTool(ctx: ToolContext, name: string, args: unknown): CallToolResult {
  const def = TOOLS.find((t) => t.tool.name === name);
  if (!def) return failure(`unknown tool "${name}": the tools are ${TOOLS.map((t) => t.tool.name).join(", ")}`);
  const bad = badArguments(def, args ?? {});
  if (bad) return failure(bad);
  try {
    const answer = def.run(ctx, (args ?? {}) as Record<string, unknown>);
    const isError = typeof answer === "object" && answer !== null && !Array.isArray(answer) && "error" in answer;
    return { ...(isError ? { isError: true } : {}), content: [{ type: "text", text: JSON.stringify(answer) }] };
  } catch (e) {
    return failure(`${name} failed: ${(e as Error).message}`);
  }
}

/** An MCP server offering the queries over `crawl`, and the map tools over the map in `repo`. */
export function createToolsServer(crawl: Crawl, repo: string): Server {
  const server = new Server({ name: "glassbox", version }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: TOOLS.map((t) => t.tool) }));
  server.setRequestHandler(CallToolRequestSchema, (req) => callTool({ crawl, repo }, req.params.name, req.params.arguments));
  return server;
}

/** `glassbox tools <repo>`: serves on stdio until the client goes away. Returns 2 for bad usage or a repo without a crawl. */
export function toolsCommand(args: string[], usage: string, err: (s: string) => void): number {
  if (args.length !== 1 || args[0]!.startsWith("--")) {
    err(usage);
    return 2;
  }
  const repo = path.resolve(args[0]!);
  if (!existsSync(repo) || !statSync(repo).isDirectory()) {
    err(`glassbox: no such folder: ${args[0]}`);
    return 2;
  }
  let crawl: Crawl;
  try {
    crawl = openCrawl(repo);
  } catch (e) {
    err(`glassbox: ${(e as Error).message}`);
    return 2;
  }
  // stdout belongs to the protocol: anything for a person goes to stderr.
  const server = createToolsServer(crawl, repo);
  server.connect(new StdioServerTransport()).then(
    () => err(`glassbox: serving ${TOOLS.length} tools for ${repo} on stdio`),
    (e: Error) => {
      err(`glassbox: ${e.message}`);
      process.exitCode = 1;
    },
  );
  return 0;
}
