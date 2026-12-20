// The viewer's local server, for `glassbox view`: the page in viewer/, the map as JSON and the code
// each evidence ref cites, read from the repo's working copy. node:http only, on 127.0.0.1.
//
//   GET /              the viewer page (viewer/index.html), and the files beside it
//   GET /map.json      .glassbox/map.yaml, read and checked against map.schema.json on every request
//   GET /code?ref=...  the code an evidence ref in the map cites: path, lines, text, stale
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";
import { parseMapText, validateMap } from "../map/map.ts";
import type { GlassboxMap } from "../map/map.ts";
import { CodeGoneError, parseRef, readCitedCode } from "./code.ts";

/** The folder of the viewer page: the top of the glassbox package's viewer/. */
export const viewerDir: string = fileURLToPath(new URL("../../viewer/", import.meta.url));

/** map.yaml read and checked, or why it can't be: `missing` (no file) or `unreadable` (not YAML, or not the map's shape). */
export type LoadedMap = { map: GlassboxMap; file: string } | { problem: "missing" | "unreadable"; message: string; file: string };

/** Reads `<repo>/.glassbox/map.yaml` and checks it against map.schema.json. Never throws. */
export function loadMap(repo: string): LoadedMap {
  const file = path.join(path.resolve(repo), ".glassbox", "map.yaml");
  if (!existsSync(file)) {
    return { problem: "missing", file, message: `There is no map: ${file} is missing. Run \`glassbox crawl\` and \`glassbox map\` on the repo first.` };
  }
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    return { problem: "unreadable", file, message: `The map can't be read: ${(e as Error).message}` };
  }
  const doc = parseDocument(text);
  if (doc.errors.length > 0) {
    return { problem: "unreadable", file, message: `The map can't be read: ${file} is not YAML: ${doc.errors.map((e) => e.message).join("; ")}` };
  }
  const problems = validateMap(doc.toJS());
  if (problems.length > 0) {
    return { problem: "unreadable", file, message: `The map can't be read: ${file} doesn't fit map.schema.json:\n${problems.join("\n")}` };
  }
  return { map: parseMapText(text), file };
}

/** Every code ref the map cites: components' code, inputs', outputs', behaviours' and connections' evidence, tests' covers, and gaps' refs. */
export function citedRefs(map: GlassboxMap): Set<string> {
  const refs = new Set<string>();
  const add = (list: readonly string[] | undefined) => list?.forEach((r) => refs.add(r));
  for (const c of map.components) {
    add(c.code);
    for (const p of [...c.inputs, ...c.outputs]) add(p.evidence);
    for (const b of c.behaviours) add(b.evidence);
  }
  for (const c of map.connections) add(c.evidence);
  for (const t of map.tests) add(t.covers);
  for (const g of map.gaps) if (g.ref !== undefined && parseRef(g.ref)) refs.add(g.ref);
  return refs;
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

function send(res: ServerResponse, status: number, type: string, body: string | Buffer): void {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(body);
}

const json = (res: ServerResponse, status: number, body: unknown): void => send(res, status, TYPES[".json"]!, JSON.stringify(body));

/** The answer for a map that can't be loaded: 404 when it is missing, 500 when it can't be read. */
function mapProblem(res: ServerResponse, loaded: Extract<LoadedMap, { problem: string }>): void {
  json(res, loaded.problem === "missing" ? 404 : 500, { problem: loaded.problem, error: loaded.message });
}

/**
 * True when the request was made to this machine by name or address (`127.0.0.1`, `localhost`, `[::1]`).
 * A page on another site that points its own name at 127.0.0.1 sends its own name, and is refused, so
 * it can't read the repo's code through this server.
 */
function isLocalHost(host: string | undefined): boolean {
  if (!host) return false;
  const name = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
  return name === "127.0.0.1" || name === "localhost" || name === "[::1]";
}

/** The request handler for `repo`'s viewer. */
export function viewerHandler(repo: string, pageDir: string = viewerDir, anyHost = false): (req: IncomingMessage, res: ServerResponse) => void {
  const root = path.resolve(repo);
  return (req, res) => {
    // `anyHost` (`view --share`) is for a viewer reached through a sharing proxy, which sends its own host name.
    if (!anyHost && !isLocalHost(req.headers.host)) return send(res, 403, "text/plain; charset=utf-8", "glassbox view answers only to 127.0.0.1 or localhost.");
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "text/plain; charset=utf-8", "Only GET is served.");
    const url = new URL(req.url ?? "/", "http://127.0.0.1");

    if (url.pathname === "/map.json") {
      const loaded = loadMap(root);
      if ("problem" in loaded) return mapProblem(res, loaded);
      return json(res, 200, loaded.map);
    }

    if (url.pathname === "/code") {
      const ref = url.searchParams.get("ref");
      if (!ref) return json(res, 400, { error: "Say which code: /code?ref=<path>#<symbol>@<hash>." });
      const loaded = loadMap(root);
      if ("problem" in loaded) return mapProblem(res, loaded);
      if (!citedRefs(loaded.map).has(ref)) return json(res, 404, { ref, error: `The map doesn't cite ${ref}.` });
      try {
        return json(res, 200, readCitedCode(root, ref));
      } catch (e) {
        if (e instanceof CodeGoneError) return json(res, 410, { ref, error: `The code can't be loaded: ${e.message}.` });
        throw e;
      }
    }

    // The page and the files beside it.
    const name = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
    const file = path.resolve(pageDir, name);
    const inside = path.relative(pageDir, file);
    if (inside.startsWith("..") || path.isAbsolute(inside) || !existsSync(file) || !statSync(file).isFile()) {
      return send(res, 404, "text/plain; charset=utf-8", "Not found.");
    }
    send(res, 200, TYPES[path.extname(file)] ?? "application/octet-stream", readFileSync(file));
  };
}

/** Starts `repo`'s viewer on 127.0.0.1:`port` (0 for any free port). Resolves with the server and its URL once it listens. */
export function startViewer(repo: string, port: number, pageDir?: string, anyHost = false): Promise<{ server: Server; url: string }> {
  const handler = viewerHandler(repo, pageDir, anyHost);
  const server = createServer((req, res) => {
    try {
      handler(req, res);
    } catch (e) {
      if (!res.headersSent) json(res, 500, { error: (e as Error).message });
      else res.end();
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      const address = server.address();
      const actual = typeof address === "object" && address ? address.port : port;
      resolve({ server, url: `http://127.0.0.1:${actual}/` });
    });
  });
}
