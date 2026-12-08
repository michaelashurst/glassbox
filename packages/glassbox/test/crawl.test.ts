import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ts } from "ts-morph";
import { afterAll, describe, expect, it } from "vitest";
import { crawl, factsText } from "../src/crawl.ts";
import type { CrawlTiming, Facts } from "../src/crawl.ts";
import { isTestFile } from "../src/files.ts";
import { headCommit } from "../src/git.ts";
import { main } from "../src/main.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const sample = path.join(here, "fixtures", "sample");
const pkg = JSON.parse(readFileSync(path.join(here, "..", "package.json"), "utf8"));

const facts: Facts = crawl(sample);
const moduleOf = (file: string) => {
  const m = facts.modules.find((x) => x.file === file);
  if (!m) throw new Error(`no module ${file}`);
  return m;
};

describe("isTestFile", () => {
  it.each([
    "test/helpers.ts",
    "tests/a.ts",
    "src/__tests__/a.ts",
    "src/a.test.ts",
    "src/a.spec.tsx",
    "src/a.bench.ts",
    "src/types.test-d.ts",
    "src/__mocks__/fs.ts",
  ])("%s is a test", (file) => expect(isTestFile(file)).toBe(true));

  it.each(["src/index.ts", "src/testing.ts", "src/latest/a.ts", "contest.ts"])("%s is source", (file) =>
    expect(isTestFile(file)).toBe(false),
  );
});

describe("crawl: header", () => {
  it("records the repo's commit and the crawler's version", () => {
    expect(facts.format).toBe(1);
    expect(facts.commit).toBe(headCommit(sample));
    expect(facts.crawler).toEqual({ name: "glassbox", version: pkg.version, typescript: ts.version });
  });
});

describe("crawl: modules", () => {
  it("lists every non-test source file, sorted, and leaves tests out", () => {
    expect(facts.modules.map((m) => m.file)).toEqual([
      "src/globals.d.ts",
      "src/greet.ts",
      "src/index.ts",
      "src/math.ts",
      "src/nested.ts",
      "src/shapes.ts",
      "src/side-effect.ts",
      "src/units.ts",
    ]);
    expect(moduleOf("src/math.ts").lines).toBe(6);
  });

  it("resolves each import to a file, with its names and whether it is type-only", () => {
    expect(moduleOf("src/greet.ts").imports).toEqual([
      { kind: "import", specifier: "./side-effect", line: 1, resolved: "src/side-effect.ts", external: false, typeOnly: false, names: [] },
      {
        kind: "import",
        specifier: "node:fs",
        line: 2,
        resolved: null,
        external: true,
        typeOnly: false,
        names: [{ name: "readFileSync", typeOnly: false }],
      },
      {
        kind: "import",
        specifier: "./math",
        line: 3,
        resolved: "src/math.ts",
        external: false,
        typeOnly: false,
        names: [{ name: "*", as: "math", typeOnly: false }],
      },
      {
        kind: "import",
        specifier: "./index",
        line: 4,
        resolved: "src/index.ts",
        external: false,
        typeOnly: false,
        names: [
          { name: "add", as: "plus", typeOnly: false },
          { name: "Shape", typeOnly: true },
        ],
      },
      {
        kind: "import",
        specifier: "./does-not-exist",
        line: 5,
        resolved: null,
        external: false,
        typeOnly: false,
        names: [{ name: "nothing", typeOnly: false }],
      },
    ]);
    expect(moduleOf("src/shapes.ts").imports[0]).toMatchObject({
      specifier: "./units",
      resolved: "src/units.ts",
      typeOnly: true,
      names: [{ name: "Unit", typeOnly: true }],
    });
  });

  it("records re-exports as imports too", () => {
    expect(moduleOf("src/index.ts").imports.map((i) => [i.kind, i.resolved, i.typeOnly, i.names])).toEqual([
      ["re-export", "src/math.ts", false, [{ name: "*", typeOnly: false }]],
      ["re-export", "src/nested.ts", false, [{ name: "*", typeOnly: false }]],
      [
        "re-export",
        "src/greet.ts",
        false,
        [
          { name: "greet", as: "hello", typeOnly: false },
          { name: "Greeting", typeOnly: true },
        ],
      ],
      ["re-export", "src/units.ts", true, [{ name: "Unit", typeOnly: true }]],
      ["re-export", "src/greet.ts", false, [{ name: "default", typeOnly: false }]],
    ]);
  });

  it("resolves each export through `export *` to the file and line that declares it", () => {
    const at = (e: { file: string | null; line: number | null }) => `${e.file}:${e.line}`;
    expect(moduleOf("src/index.ts").exports.map((e) => [e.name, e.kind, at(e), e.reExported, e.typeOnly])).toEqual([
      ["Circle", "class", "src/shapes.ts:8", true, false],
      ["Greeting", "type", "src/greet.ts:7", true, true],
      ["PI", "variable", "src/math.ts:5", true, false],
      ["Shape", "interface", "src/shapes.ts:4", true, true],
      ["Unit", "type", "src/units.ts:1", true, true],
      ["add", "function", "src/math.ts:1", true, false],
      ["default", "function", "src/greet.ts:9", true, false],
      ["hello", "function", "src/greet.ts:9", true, false],
    ]);
    expect(moduleOf("src/nested.ts").exports.map((e) => `${e.name} ${at(e)}`)).toEqual([
      "Circle src/shapes.ts:8",
      "Shape src/shapes.ts:4",
    ]);
    expect(moduleOf("src/math.ts").exports).toEqual([
      { name: "PI", kind: "variable", typeOnly: false, file: "src/math.ts", line: 5, reExported: false, external: false, ref: expect.stringMatching(/^src\/math\.ts#PI@[0-9a-f]{6}$/) },
      { name: "add", kind: "function", typeOnly: false, file: "src/math.ts", line: 1, reExported: false, external: false, ref: expect.stringMatching(/^src\/math\.ts#add@[0-9a-f]{6}$/) },
    ]);
    expect(moduleOf("src/side-effect.ts").exports).toEqual([]);
  });

  it("carries on past type errors and records them", () => {
    expect(facts.diagnostics.map((d) => [d.file, d.line, d.code])).toEqual([
      ["src/greet.ts", 2, 2591], // node:fs, with no Node types installed
      ["src/greet.ts", 5, 2307],
      ["src/greet.ts", 10, 2322],
    ]);
  });

  it("reads a repo with no tsconfig", () => {
    const loose = crawl(path.join(here, "fixtures", "no-tsconfig"));
    expect(loose.modules.map((m) => m.file)).toEqual(["lib/a.ts", "lib/b.ts"]);
    expect(loose.modules[0].imports[0]).toMatchObject({ resolved: "lib/b.ts", names: [{ name: "b", typeOnly: false }] });
    expect(loose.modules[0].exports[0]).toMatchObject({ name: "a", file: "lib/a.ts", line: 3 });
  });
});

describe("glassbox crawl <repo>", () => {
  const tmp = mkdtempSync(path.join(tmpdir(), "glassbox-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  it("writes .glassbox/facts.json, byte-identical on a second run", () => {
    const repo = path.join(tmp, "sample");
    cpSync(sample, repo, { recursive: true });
    const lines: string[] = [];
    expect(main(["crawl", repo], (l) => lines.push(l))).toBe(0);
    const file = path.join(repo, ".glassbox", "facts.json");
    const first = readFileSync(file, "utf8");
    expect(lines[0]).toContain("8 files");
    expect(JSON.parse(first).modules).toEqual(facts.modules);
    expect(main(["crawl", repo], () => {})).toBe(0);
    expect(readFileSync(file, "utf8")).toBe(first);
    expect(first).toBe(factsText(crawl(repo)));
  });

  it("writes every object's keys in sorted order, and no times or dates", () => {
    const text = factsText(facts);
    const keys = new Set<string>();
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") {
        const own = Object.keys(v);
        expect(own).toEqual([...own].sort());
        own.forEach((k) => keys.add(k));
        Object.values(v).forEach(walk);
      }
    };
    walk(JSON.parse(text));
    expect(text.slice(0, 40)).toMatch(/^\{\n {2}"boundary": \{/);
    expect([...keys].filter((k) => /time|date|duration|elapsed/i.test(k))).toEqual([]);
    expect(text).not.toMatch(/\d{4}-\d\d-\d\dT\d\d:/);
  });

  it("gives the same text for a checkout with CRLF line endings as for one with LF", () => {
    const copy = (name: string, eol: string): string => {
      const repo = path.join(tmp, name);
      cpSync(sample, repo, { recursive: true });
      for (const f of readdirSync(repo, { recursive: true, encoding: "utf8" })) {
        const file = path.join(repo, f);
        if (!statSync(file).isFile()) continue;
        writeFileSync(file, readFileSync(file, "utf8").replace(/\r\n/g, "\n").replace(/\n/g, eol));
      }
      return repo;
    };
    const lf = factsText(crawl(copy("lf", "\n")));
    const crlf = factsText(crawl(copy("crlf", "\r\n")));
    expect(lf).not.toContain("\r");
    expect(crlf).toBe(lf);
  });

  it("writes what each step took, the tool versions and the hash of facts.json to crawl-timing.json", () => {
    const repo = path.join(tmp, "timing");
    cpSync(sample, repo, { recursive: true });
    const lines: string[] = [];
    expect(main(["crawl", repo], (l) => lines.push(l))).toBe(0);
    expect(lines[1]).toMatch(/took [\d.]+ ms/);
    const text = readFileSync(path.join(repo, ".glassbox", "facts.json"));
    const timing: CrawlTiming = JSON.parse(readFileSync(path.join(repo, ".glassbox", "crawl-timing.json"), "utf8"));
    expect(timing.format).toBe(1);
    expect(timing.commit).toBeNull(); // the copy is not in a git repo
    expect(timing.factsSha256).toBe(createHash("sha256").update(text).digest("hex"));
    expect(timing.tools).toEqual({
      glassbox: pkg.version,
      typescript: ts.version,
      tsMorph: pkg.dependencies["ts-morph"],
      node: process.versions.node,
      platform: process.platform,
    });
    expect(Object.keys(timing.steps)).toEqual(["loadAndTypeCheck", "modules", "callGraph", "boundary", "clusters", "total"]);
    const { total, ...steps } = timing.steps;
    expect(Object.values(timing.steps).every((t) => typeof t === "number" && t >= 0)).toBe(true);
    expect(total).toBeGreaterThanOrEqual(Object.values(steps).reduce((s, t) => s + t, 0) - 0.5);
    // The sample has no Vitest, so no test run is timed.
    expect(timing.tests).toBeNull();
  });

  it("runs as a command", () => {
    const repo = path.join(tmp, "cli");
    cpSync(path.join(here, "fixtures", "no-tsconfig"), repo, { recursive: true });
    const out = execFileSync(process.execPath, [path.join(here, "..", "src", "cli.ts"), "crawl", repo], { encoding: "utf8" });
    expect(out).toContain("2 files");
    expect(JSON.parse(readFileSync(path.join(repo, ".glassbox", "facts.json"), "utf8")).modules).toHaveLength(2);
  });

  it("explains its usage and fails on a bad call", () => {
    const errors: string[] = [];
    expect(main([], () => {}, (l) => errors.push(l))).toBe(2);
    expect(main(["crawl", path.join(tmp, "missing")], () => {}, (l) => errors.push(l))).toBe(2);
    expect(errors.join("\n")).toContain("usage: glassbox crawl [--no-tests] <repo>");
    expect(errors.join("\n")).toContain("no such folder");
  });
});
