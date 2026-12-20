// `glassbox view` on a fixture repo: a copy of test/fixtures/refs with test/fixtures/map/geometry.map.yaml
// as its .glassbox/map.yaml. The server is started on a free port and asked over HTTP.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crawl } from "../src/crawl.ts";
import { main } from "../src/main.ts";
import { readCitedCode } from "../src/view/code.ts";
import { viewCommand } from "../src/view/command.ts";
import { startViewer } from "../src/view/server.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
// Read with `\n` line ends, whatever the checkout did to them, so the edits below match.
const mapFixture = readFileSync(path.join(here, "fixtures", "map", "geometry.map.yaml"), "utf8").replace(/\r\n/g, "\n");
const refsFixture = path.join(here, "fixtures", "refs");

const top = mkdtempSync(path.join(tmpdir(), "glassbox-view-"));
afterAll(() => rmSync(top, { recursive: true, force: true }));

/** A fresh copy of the refs fixture at `<tmp>/<name>`, with the geometry map unless `map` says otherwise (null for none). */
function fixtureRepo(name: string, map: string | null = mapFixture): string {
  const repo = path.join(top, name);
  cpSync(refsFixture, repo, { recursive: true });
  mkdirSync(path.join(repo, ".glassbox"), { recursive: true });
  if (map !== null) writeFileSync(path.join(repo, ".glassbox", "map.yaml"), map);
  return repo;
}

/** GETs `url`, with `host` as the Host header when given. */
function get(url: string, host?: string): Promise<{ status: number; type: string; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(url, { headers: host ? { host } : {} }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode!, type: String(res.headers["content-type"]), body }));
    });
    req.on("error", reject);
    req.end();
  });
}

const getJson = async (url: string) => {
  const r = await get(url);
  return { status: r.status, body: JSON.parse(r.body) };
};

/** Runs the command line, keeping what it prints. */
function run(args: string[]): { code: number; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  const code = main(args, (s) => out.push(s), (s) => err.push(s));
  return { code, out, err };
}

describe("glassbox view: a map it can't load exits 2 with a message", () => {
  it("when map.yaml is missing", () => {
    const r = run(["view", fixtureRepo("no-map", null), "--no-open"]);
    expect(r.code).toBe(2);
    expect(r.err.join("\n")).toMatch(/There is no map: .*map\.yaml is missing/);
  });

  it("when map.yaml is not YAML, or not the map's shape", () => {
    const notYaml = run(["view", fixtureRepo("not-yaml", "glassbox: [1\n"), "--no-open"]);
    expect(notYaml.code).toBe(2);
    expect(notYaml.err.join("\n")).toContain("is not YAML");
    const wrongShape = run(["view", fixtureRepo("wrong-shape", mapFixture.replace("repo: geometry\n", "")), "--no-open"]);
    expect(wrongShape.code).toBe(2);
    expect(wrongShape.err.join("\n")).toContain("doesn't fit map.schema.json");
    expect(wrongShape.err.join("\n")).toContain("must have required property 'repo'");
  });

  it("for bad usage, a bad port or no such folder", () => {
    const repo = fixtureRepo("usage");
    expect(run(["view", repo, "--bogus"]).code).toBe(2);
    expect(run(["view", repo, repo]).code).toBe(2);
    expect(run(["view", repo, "--port", "http"]).code).toBe(2);
    expect(run(["view", repo, "--port=70000"]).code).toBe(2);
    expect(run(["view", path.join(top, "nowhere")]).code).toBe(2);
  });
});

describe("glassbox view: starting", () => {
  const servers: Server[] = [];
  afterAll(() => servers.forEach((s) => s.close()));

  const start = (args: string[]) =>
    new Promise<{ code: number; url: string; out: string[]; opened: string[] }>((resolve, reject) => {
      const out: string[] = [];
      const opened: string[] = [];
      let code = -1;
      code = viewCommand(args, (s) => out.push(s), reject, {
        open: (url) => opened.push(url),
        started: (server, url) => {
          servers.push(server);
          resolve({ code, url, out, opened });
        },
      });
    });

  it("serves on 127.0.0.1, prints the URL and opens the browser", async () => {
    const r = await start([fixtureRepo("start"), "--port", "0"]);
    expect(r.code).toBe(0);
    expect(r.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    expect(r.out[0]).toBe(`glassbox: the map of geometry (commit 0123456) is at ${r.url}`);
    expect(r.opened).toEqual([r.url]);
  });

  it("doesn't open the browser with --no-open", async () => {
    const r = await start([fixtureRepo("no-open"), "--port=0", "--no-open"]);
    expect(r.opened).toEqual([]);
  });

  it("says so, and fails with 1, when the port it was given is taken", async () => {
    const taken = await start([fixtureRepo("taken"), "--port", "0", "--no-open"]);
    const port = new URL(taken.url).port;
    const err: string[] = [];
    const code = await new Promise<number>((resolve) => {
      viewCommand([fixtureRepo("taken-2"), "--port", port, "--no-open"], () => {}, (s) => err.push(s), { failed: resolve, started: (s) => (servers.push(s), resolve(0)) });
    });
    expect(code).toBe(1);
    expect(err).toEqual([`glassbox: port ${port} is in use: try another with --port`]);
  });
});

describe("glassbox view: the server", () => {
  let repo: string;
  let server: Server;
  let url: string;
  const mapFile = () => path.join(repo, ".glassbox", "map.yaml");
  beforeAll(async () => {
    repo = fixtureRepo("served");
    ({ server, url } = await startViewer(repo, 0));
  });
  afterAll(() => server.close());

  it("serves the viewer page at /", async () => {
    const r = await get(url);
    expect(r.status).toBe(200);
    expect(r.type).toBe("text/html; charset=utf-8");
    expect(r.body).toContain('src="app.js"');
    expect(r.body).toContain("No map to show");
  });

  it("serves the page's script, its lib modules and its styles beside it", async () => {
    const app = await get(`${url}app.js`);
    expect(app.status).toBe(200);
    expect(app.type).toBe("text/javascript; charset=utf-8");
    expect(app.body).toContain("map.json");
    expect((await get(`${url}lib/layout.js`)).type).toBe("text/javascript; charset=utf-8");
    expect((await get(`${url}lib/model.js`)).status).toBe(200);
    expect((await get(`${url}style.css`)).type).toBe("text/css; charset=utf-8");
  });

  it("answers 404 for a page that isn't there, and doesn't serve files outside the viewer", async () => {
    expect((await get(`${url}nothing.html`)).status).toBe(404);
    expect((await get(`${url}..%2Fpackage.json`)).status).toBe(404);
  });

  it("refuses a request made to another host name", async () => {
    expect((await get(`${url}map.json`, "evil.example:80")).status).toBe(403);
    expect((await get(`${url}map.json`, `localhost:${new URL(url).port}`)).status).toBe(200);
  });

  it("answers any host name when started with --share (a sharing proxy sends its own)", async () => {
    const shared = await startViewer(repo, 0, undefined, true);
    try {
      expect((await get(`${shared.url}map.json`, "demo.r3y.example")).status).toBe(200);
    } finally {
      shared.server.close();
    }
  });

  it("GET /map.json gives the map, with each behaviour's refs from coverage", async () => {
    const r = await getJson(`${url}map.json`);
    expect(r.status).toBe(200);
    expect(r.body.repo).toBe("geometry");
    expect(r.body.components.map((c: { id: string }) => c.id)).toEqual(["geometry"]);
    const behaviour = r.body.components[0].behaviours.find((b: { id: string }) => b.id === "geometry/multiplies-width-by-height");
    expect(behaviour.fromCoverage).toEqual(["src/geometry.ts#Box.size@9d53dc", "src/geometry.ts#area@0e3ce0"]);
  });

  it("GET /map.json reads map.yaml again on each request", async () => {
    writeFileSync(mapFile(), mapFixture.replace("summary: Works out sums and areas.", "summary: Works out sums, areas and boxes."));
    expect((await getJson(`${url}map.json`)).body.components[0].summary).toBe("Works out sums, areas and boxes.");
    writeFileSync(mapFile(), mapFixture);
  });

  it("GET /map.json says the map is missing (404) or can't be read (500) once it has gone or gone bad", async () => {
    rmSync(mapFile());
    const missing = await getJson(`${url}map.json`);
    expect(missing.status).toBe(404);
    expect(missing.body.problem).toBe("missing");
    expect(missing.body.error).toContain("There is no map");
    writeFileSync(mapFile(), "glassbox: 2\n");
    const bad = await getJson(`${url}map.json`);
    expect(bad.status).toBe(500);
    expect(bad.body.problem).toBe("unreadable");
    expect(bad.body.error).toContain("The map can't be read");
    expect((await getJson(`${url}code?ref=${encodeURIComponent("src/geometry.ts#add@fb598a")}`)).status).toBe(500);
    writeFileSync(mapFile(), mapFixture);
    expect((await getJson(`${url}map.json`)).status).toBe(200);
  });

  const code = (ref: string) => getJson(`${url}code?ref=${encodeURIComponent(ref)}`);

  it("GET /code gives a cited symbol's path, lines and text from the working copy", async () => {
    const r = await code("src/geometry.ts#add@fb598a");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      ref: "src/geometry.ts#add@fb598a",
      path: "src/geometry.ts",
      startLine: 2,
      endLine: 4,
      text: "export function add(a: number, b: number): number {\n  return a + b;\n}",
      hash: "fb598a",
      stale: false,
    });
  });

  it("GET /code finds a const, a class, its constructor, getter and setter, and every overload", async () => {
    const lines = async (ref: string) => {
      const r = await code(ref);
      expect(r.body.stale, ref).toBe(false);
      return [r.body.startLine, r.body.endLine];
    };
    expect(await lines("src/geometry.ts#double@d29abe")).toEqual([10, 10]);
    expect(await lines("src/geometry.ts#Box@13941f")).toEqual([12, 26]);
    expect(await lines("src/geometry.ts#Box.constructor@a25b41")).toEqual([15, 17]);
    expect(await lines("src/geometry.ts#Box.size@9d53dc")).toEqual([19, 21]);
    expect(await lines("src/geometry.ts#Box.size(set)@28b11f")).toEqual([23, 25]);
    expect(await lines("src/geometry.ts#pick@2e9c91")).toEqual([28, 32]);
    expect((await code("src/geometry.ts#double@d29abe")).body.text).toBe("export const double = (n: number): number => add(n, n);");
  });

  it("GET /code says stale: true when the symbol's hash no longer matches", async () => {
    const r = await code("src/geometry.ts#area@000000");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ path: "src/geometry.ts", startLine: 6, endLine: 8, hash: "0e3ce0", stale: true });
  });

  it("GET /code answers 404 for a ref not in the map, and 400 for no ref", async () => {
    const notCited = await code("src/geometry.ts#Shape@abcdef");
    expect(notCited.status).toBe(404);
    expect(notCited.body.error).toContain("doesn't cite");
    expect((await code("src/geometry.ts#add@ffffff")).status).toBe(404);
    expect((await code("test/geometry.test.ts::snapshot")).status).toBe(404);
    expect((await getJson(`${url}code`)).status).toBe(400);
  });

  it("GET /code reads the working copy as it is now: changed code is stale, gone code is 410", async () => {
    const source = path.join(repo, "src", "geometry.ts");
    const original = readFileSync(source, "utf8");
    writeFileSync(source, original.replace("return a + b;", "return b + a;").replace(/export function pick[\s\S]*?\r?\n}\r?\n/, ""));
    try {
      expect((await code("src/geometry.ts#add@fb598a")).body.stale).toBe(true);
      const gone = await code("src/geometry.ts#pick@2e9c91");
      expect(gone.status).toBe(410);
      expect(gone.body.error).toContain("no longer declares pick");
    } finally {
      writeFileSync(source, original);
    }
  });
});

// The viewer on a .NET repo: a small hand-written map over test/fixtures/dotnet, its refs taken from a
// crawl. Needs the .NET SDK (the Roslyn helper answers where a method is now); skipped without it.
const hasSdk = (() => {
  const r = spawnSync("dotnet", ["--list-sdks"], { encoding: "utf8" });
  return !r.error && r.status === 0 && r.stdout.split("\n").some((l) => Number.parseInt(l, 10) >= 8);
})();

describe.skipIf(!hasSdk)("glassbox view: C# code", () => {
  const dotnetFixture = path.join(here, "fixtures", "dotnet");
  const ADD = "src/Ledger/Account.cs#Account.Add(Money)";
  const TO_STRING = "src/Ledger/Money.cs#Money.ToString";
  let repo: string;
  let server: Server;
  let url: string;
  let refs: Record<string, string>;
  const code = (ref: string) => getJson(`${url}code?ref=${encodeURIComponent(ref)}`);

  beforeAll(async () => {
    const facts = crawl(dotnetFixture);
    refs = Object.fromEntries([ADD, TO_STRING].map((k) => [k, facts.declarations.find((d) => d.key === k)!.ref]));
    repo = path.join(top, "dotnet");
    cpSync(dotnetFixture, repo, { recursive: true, filter: (s) => !/[\\/](bin|obj)$/.test(s) });
    const map = `glassbox: 1
repo: ledger
commit: 0123456789abcdef0123456789abcdef01234567
generator:
  crawler: glassbox 0.1.0 (roslyn 4.0.0)
  model: claude-opus-5-5
  prompt: 5f137275d5287f28
components:
  - id: ledger
    name: Ledger
    summary: Keeps an account's balance.
    code:
      - ${refs[ADD]}
    inputs: []
    outputs: []
    behaviours:
      - id: ledger/adds-money
        text: Adds money to the balance.
        evidence:
          - ${refs[ADD]}
          - ${refs[TO_STRING]}
        verified_by: []
        status: unverified
connections: []
tests: []
unassigned: []
gaps: []
`;
    mkdirSync(path.join(repo, ".glassbox"), { recursive: true });
    writeFileSync(path.join(repo, ".glassbox", "map.yaml"), map);
    ({ server, url } = await startViewer(repo, 0));
  }, 600_000);
  afterAll(() => server?.close());

  it("GET /code gives the file, lines and text of a cited C# method (proves c1)", async () => {
    const r = await code(refs[ADD]!);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ path: "src/Ledger/Account.cs", startLine: 32, endLine: 35, stale: false });
    expect(r.body.text.split("\n")).toHaveLength(4);
    expect(r.body.text).toContain("public void Add(Money amount)");
    const tostr = await code(refs[TO_STRING]!);
    expect(tostr.body).toMatchObject({ startLine: 11, endLine: 14, stale: false });
    expect(tostr.body.text).toContain("public override string ToString()");
  }, 120_000);

  it("GET /code marks a method changed since the map was built as stale, and gone code as 410 (proves c2)", async () => {
    const source = path.join(repo, "src", "Ledger", "Account.cs");
    const original = readFileSync(source, "utf8");
    const changed = original.replace(/(public void Add\(Money amount\)[\s\S]*?\n\s*\{\n)/, "$1        // edited since the map was built\n");
    expect(changed).not.toBe(original);
    writeFileSync(source, changed);
    try {
      const r = await code(refs[ADD]!);
      expect(r.status).toBe(200);
      expect(r.body.stale).toBe(true);
      expect(r.body.text).toContain("edited since the map was built");
      // The method it hasn't touched still matches.
      expect((await code(refs[TO_STRING]!)).body.stale).toBe(false);
      writeFileSync(source, changed.replace("public void Add(Money amount)", "public void Plus(Money amount)"));
      const gone = await code(refs[ADD]!);
      expect(gone.status).toBe(410);
      expect(gone.body.error).toContain("no longer declares");
    } finally {
      writeFileSync(source, original);
    }
  }, 120_000);
});

describe("readCitedCode", () => {
  it("reads a whole file for a `#*` ref, and won't read outside the repo", () => {
    const repo = fixtureRepo("whole-file");
    const whole = readCitedCode(repo, "src/index.ts#*@000000");
    expect(whole.startLine).toBe(1);
    expect(whole.text).toBe(readFileSync(path.join(repo, "src", "index.ts"), "utf8").replace(/\r\n/g, "\n").replace(/\n$/, ""));
    expect(whole.endLine).toBe(whole.text.split("\n").length);
    expect(() => readCitedCode(repo, "../outside.ts#x@000000")).toThrow("outside the repo");
    expect(() => readCitedCode(repo, "src/gone.ts#x@000000")).toThrow("not in the working copy");
  });
});
