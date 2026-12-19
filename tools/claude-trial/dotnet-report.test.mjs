// Tests for the Mavlas report: the sheet and the write-up, from the ufo run's real numbers and a tiny map.
// They need no Mavlas clone, no .NET SDK and no API key.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handCheckSheet, perComponent, writeup } from "./dotnet-report.mjs";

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
    expect(text).toContain("per-test: 5");
    expect(text).toContain("1 calls the reader could not resolve");
    expect(text).toContain("Nothing in the map is uncited.");
  });
  it("names no behaviour from the map, which stays local", () => {
    expect(text).not.toContain("b/one");
    expect(text).not.toContain("a/x");
  });
});
