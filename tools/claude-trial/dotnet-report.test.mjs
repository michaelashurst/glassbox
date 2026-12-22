// Tests for the Mavlas report: the sheet and the write-up, from the ufo run's real numbers and a tiny map.
// They need no Mavlas clone, no .NET SDK and no API key.
import { describe, expect, it } from "vitest";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handCheckSheet, perComponent, sheetCounts, writeup } from "./dotnet-report.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ufo = JSON.parse(readFileSync(path.join(root, "docs/research/map-approach/claude-per-component/run.json"), "utf8"));

const map = {
  components: [
    { id: "b", name: "Beta", behaviours: [{ id: "b/one", status: "verified" }, { id: "b/two", status: "unverified" }] },
    { id: "a", name: "Alpha", behaviours: [{ id: "a/x", status: "failing" }] },
  ],
  connections: [{ id: "a--b--x" }],
};

describe("handCheckSheet", () => {
  const sheet = handCheckSheet(map, "mavlas");
  it("lists every component and every behaviour (proves c3)", () => {
    expect(sheet).toContain("2 components, 3 behaviours");
    expect(sheet).toContain("| 1 | Alpha | | | | |");
    expect(sheet).toContain("| 1.1 | x | f | | | | |");
    expect(sheet).toContain("| 2.2 | two | u | | | | |");
  });
  it("has right, wrong and invented columns (proves c3)", () => {
    expect(sheet).toContain("| # | Behaviour | V | Right | Wrong | Invented | Notes |");
  });
});

describe("hand-check counts", () => {
  const filled = handCheckSheet(map, "mavlas")
    .replace("| 1 | Alpha | | | | |", "| 1 | Alpha | x | | | |")
    .replace("| 2 | Beta | | | | |", "| 2 | Beta | | x | | note |")
    .replace("| 1.1 | x | f | | | | |", "| 1.1 | x | f | x | | | |")
    .replace("| 2.1 | one | v | | | | |", "| 2.1 | one | v | x | | | |")
    .replace("| 2.2 | two | u | | | | |", "| 2.2 | two | u | | | x | |");
  it("counts the marks in a filled sheet (proves c8)", () => {
    const c = sheetCounts(filled);
    expect(c.components).toEqual({ right: 1, wrong: 1, invented: 0 });
    expect(c.behaviours).toEqual({ right: 2, wrong: 0, invented: 1 });
    expect(c.unmarked).toEqual({ components: 0, behaviours: 0 });
  });
  it("puts the counts in the write-up (proves c8)", () => {
    const text = writeup({ facts: {}, timing: null, map, mapLog: { counts: { dropped: 0, kept: 0, added: 0 } }, run: ufo, ufo: null, verdicts: sheetCounts(filled) });
    expect(text).toContain("| Components | 1 | 1 | 0 |");
    expect(text).toContain("| Behaviours | 2 | 0 | 1 |");
  });
  it("runs again without erasing the filled sheet, and the counts appear (proves c8)", () => {
    const repo = mkdtempSync(path.join(tmpdir(), "mavlas-"));
    const g = path.join(repo, ".glassbox");
    mkdirSync(g);
    writeFileSync(path.join(g, "map.yaml"), JSON.stringify(map));
    writeFileSync(path.join(g, "map-run.json"), JSON.stringify(ufo));
    writeFileSync(path.join(g, "map-log.json"), JSON.stringify({ counts: { dropped: 0, kept: 0, added: 0 } }));
    writeFileSync(path.join(g, "facts.json"), "{}");
    writeFileSync(path.join(g, "hand-check.md"), filled);
    const readme = path.join(repo, "README.md");
    const script = path.join(root, "tools/claude-trial/dotnet-report.mjs");
    const ufoFile = path.join(root, "docs/research/map-approach/claude-per-component/run.json");
    execFileSync("node", [script, repo, ufoFile, readme], { cwd: root });
    expect(readFileSync(path.join(g, "hand-check.md"), "utf8")).toBe(filled);
    const text = readFileSync(readme, "utf8");
    expect(text).toContain("| Components | 1 | 1 | 0 |");
    expect(text).toContain("| Behaviours | 2 | 0 | 1 |");
  });
});

describe("dropped claims", () => {
  it("do not make the report exit with an error, and the count is in the write-up", () => {
    const repo = mkdtempSync(path.join(tmpdir(), "mavlas-"));
    const g = path.join(repo, ".glassbox");
    mkdirSync(g);
    writeFileSync(path.join(g, "map.yaml"), JSON.stringify(map));
    writeFileSync(path.join(g, "map-run.json"), JSON.stringify(ufo));
    writeFileSync(path.join(g, "map-log.json"), JSON.stringify({ counts: { dropped: 4, kept: 1, added: 0 } }));
    writeFileSync(path.join(g, "facts.json"), "{}");
    const readme = path.join(repo, "README.md");
    const script = path.join(root, "tools/claude-trial/dotnet-report.mjs");
    const ufoFile = path.join(root, "docs/research/map-approach/claude-per-component/run.json");
    // execFileSync throws on a non-zero exit.
    execFileSync("node", [script, repo, ufoFile, readme], { cwd: root });
    expect(readFileSync(readme, "utf8")).toContain("4 dropped, 1 kept stale");
  });
});

describe("per-component numbers", () => {
  it("add up to the totals the run itself records (proves c2)", () => {
    const rows = perComponent(ufo, new Map());
    const cost = rows.reduce((s, r) => s + r.cost, 0);
    const recorded = ufo.calls.reduce((s, c) => s + c.costUsd, 0) + ufo.claims.totals.costUsd + ufo.connections.totals.costUsd;
    expect(cost).toBeCloseTo(recorded, 6);
  });
});

describe("writeup", () => {
  const text = writeup({
    facts: { entry_points: [{ kind: "route" }, { kind: "route" }], calls: [{ to: "unresolved:x" }, { to: "k", kind: "dispatch" }], modules: [{}], clusters: [{}] },
    timing: { tests: { dotnet: "8.0.100", runs: 5 } },
    map,
    mapLog: { counts: { dropped: 0, kept: 0, added: 0 } },
    run: ufo,
    ufo,
    commit: "abc1234",
  });
  it("shows tokens, cost and time per component and in total, beside ufo's (proves c2)", () => {
    expect(text).toContain("| **Total** |");
    expect(text).toContain("## Beside ufo");
    expect(text).toContain("| Cost |");
  });
  it("reports endpoints, coverage mode and call-graph gaps, and says nothing is uncited (proves c1)", () => {
    expect(text).toContain("2 ASP.NET endpoints");
    // Coverage is per test class, not per test; the re-run steps name the solution.
    expect(text).toContain("per test class: 5");
    expect(text).not.toContain("per-test");
    expect(text).toContain("crawl --solution");
    expect(text).toContain("1 calls the reader could not resolve");
    expect(text).toContain("Nothing in the map is uncited.");
  });
  it("gives the solution the crawl was run with in the re-run steps", () => {
    const t = writeup({ facts: {}, timing: null, map, mapLog: { counts: { dropped: 3, kept: 0, added: 0 } }, run: ufo, ufo: null, solution: "services/Mavlas.slnx" });
    expect(t).toContain("crawl --solution services/Mavlas.slnx .trial/mavlas");
    expect(t).toContain("3 dropped");
  });
  it("names no behaviour from the map, which stays local", () => {
    expect(text).not.toContain("b/one");
    expect(text).not.toContain("a/x");
  });
});
