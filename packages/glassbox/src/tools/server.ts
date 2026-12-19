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
import { version } from "../version.ts";

const refProp = {
  type: "string",
  description: "A declaration's ref from facts.json, like `src/parse.ts#parse@1a2b3c` (as returned by the other tools).",
} as const;

interface ToolDef {
  tool: Tool;
  run: (crawl: Crawl, args: Record<string, unknown>) => unknown;
}

const refTool = (name: string, description: string, run: (c: Crawl, ref: string) => unknown): ToolDef => ({
  tool: { name, description, inputSchema: { type: "object", properties: { ref: refProp }, required: ["ref"], additionalProperties: false } },
  run: (c, a) => run(c, a.ref as string),
});

/** The tools, in the order they are listed. */
export const TOOLS: ToolDef[] = [
  {
    tool: {
      name: "list_clusters",
      description: "List the clusters of the crawled repo: each one's id, name, size, files and its top declarations.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    run: (c) => c.list_clusters(),
  },
  {
    tool: {
      name: "list_entry_points",
      description: "List where the crawled repo is entered: an app's routes (path and the ref of the screen's component), or a library's public exports.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    run: (c) => c.list_entry_points(),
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
    run: (c, a) => c.cluster(a.id as string),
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
    run: (c, a) => c.code(a.ref as string, a.max_lines as number | undefined),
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
export function callTool(crawl: Crawl, name: string, args: unknown): CallToolResult {
  const def = TOOLS.find((t) => t.tool.name === name);
  if (!def) return failure(`unknown tool "${name}": the tools are ${TOOLS.map((t) => t.tool.name).join(", ")}`);
  const bad = badArguments(def, args ?? {});
  if (bad) return failure(bad);
  try {
    const answer = def.run(crawl, (args ?? {}) as Record<string, unknown>);
    const isError = typeof answer === "object" && answer !== null && !Array.isArray(answer) && "error" in answer;
    return { ...(isError ? { isError: true } : {}), content: [{ type: "text", text: JSON.stringify(answer) }] };
  } catch (e) {
    return failure(`${name} failed: ${(e as Error).message}`);
  }
}

/** An MCP server offering the queries over `crawl`. */
export function createToolsServer(crawl: Crawl): Server {
  const server = new Server({ name: "glassbox", version }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: TOOLS.map((t) => t.tool) }));
  server.setRequestHandler(CallToolRequestSchema, (req) => callTool(crawl, req.params.name, req.params.arguments));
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
  const server = createToolsServer(crawl);
  server.connect(new StdioServerTransport()).then(
    () => err(`glassbox: serving ${TOOLS.length} tools for ${repo} on stdio`),
    (e: Error) => {
      err(`glassbox: ${e.message}`);
      process.exitCode = 1;
    },
  );
  return 0;
}
