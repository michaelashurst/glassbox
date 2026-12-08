import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { CallFact, DeclarationFact } from "../src/calls.ts";
import { readClusters } from "../src/clusters.ts";
import { crawl } from "../src/crawl.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const facts = crawl(path.join(here, "fixtures", "clusters"));
const keyOf = (ref: string): string => ref.slice(0, ref.lastIndexOf("@"));
const cluster = (id: string) => {
  const c = facts.clusters.find((x) => x.id === id);
  if (!c) throw new Error(`no cluster ${id}: ${facts.clusters.map((x) => x.id).join(", ")}`);
  return c;
};

describe("crawl: clusters", () => {
  it("puts every declaration in exactly one cluster, citing it by its evidence ref", () => {
    const members = facts.clusters.flatMap((c) => c.members);
    expect([...members].sort()).toEqual(facts.declarations.map((d) => d.ref).sort());
    expect(new Set(members).size).toBe(members.length);
  });

  it("groups by the call graph and shared imports, across files, and splits a grab-bag file", () => {
    expect(facts.clusters.map((c) => [c.id, c.members.map(keyOf)])).toEqual([
      ["cluster:src/counter.ts#*", ["src/counter.ts#each"]],
      [
        "cluster:src/counter.ts#Counter.constructor",
        [
          "src/counter.ts#Counter.add",
          "src/counter.ts#Counter.constructor",
          "src/counter.ts#Counter.label",
          "src/counter.ts#Counter.total",
          "src/counter.ts#makeCounter",
        ],
      ],
      ["cluster:src/helpers.ts#*", ["src/helpers.ts#isBlank"]],
      ["cluster:src/helpers.ts#lower", ["src/helpers.ts#lower", "src/helpers.ts#slug", "src/helpers.ts#title"]],
      ["cluster:src/store.ts#load", ["src/helpers.ts#countItems", "src/helpers.ts#readItems", "src/store.ts#load", "src/store.ts#parseLine"]],
      ["cluster:src/store.ts#save", ["src/helpers.ts#writeItems", "src/store.ts#formatLine", "src/store.ts#save"]],
    ]);
  });

  it("lists the call edges and the shared imports that tie each cluster together", () => {
    const load = cluster("cluster:src/store.ts#load");
    expect(load.files).toEqual(["src/helpers.ts", "src/store.ts"]);
    expect(load.calls).toEqual([
      { from: "src/helpers.ts#readItems", to: "src/store.ts#load", count: 1 },
      { from: "src/store.ts#load", to: "src/store.ts#parseLine", count: 1 },
    ]);
    // countItems calls nothing in the repo: the type it imports is what ties it in.
    expect(load.imports).toEqual([{ name: "src/store.ts#Item", by: ["src/helpers.ts#countItems", "src/helpers.ts#readItems"] }]);
    expect(cluster("cluster:src/counter.ts#Counter.constructor").calls).toEqual([
      { from: "src/counter.ts#Counter.label", to: "src/counter.ts#Counter.total", count: 1 },
      { from: "src/counter.ts#makeCounter", to: "src/counter.ts#Counter.constructor", count: 1 },
    ]);
  });

  it("leaves loose edges out, so a declaration tied only by them is grouped by its file", () => {
    expect(facts.calls.some((c) => c.from === "src/counter.ts#each" && c.loose)).toBe(true);
    expect(cluster("cluster:src/counter.ts#*")).toEqual({
      id: "cluster:src/counter.ts#*",
      members: [facts.declarations.find((d) => d.key === "src/counter.ts#each")!.ref],
      files: ["src/counter.ts"],
      calls: [],
      imports: [],
    });
  });
});

describe("readClusters", () => {
  const decl = (key: string, kind: DeclarationFact["kind"] = "function"): DeclarationFact => ({
    key,
    ref: `${key}@000000`,
    kind,
    exported: true,
    file: key.split("#")[0],
    line: 1,
    endLine: 1,
    column: 0,
    endColumn: 1,
  });
  const call = (from: string, to: string, loose = false): CallFact => ({
    from,
    fromRef: `${from}@000000`,
    to,
    toRef: loose ? null : `${to}@000000`,
    kind: "call",
    file: from.split("#")[0],
    line: 1,
    loose,
  });

  it("gives the same clusters whatever order the facts come in", () => {
    const decls = ["a.ts#a1", "a.ts#a2", "a.ts#a3", "b.ts#b1", "b.ts#b2", "b.ts#b3", "c.ts#c1"].map((k) => decl(k));
    const calls = [
      call("a.ts#a1", "a.ts#a2"),
      call("a.ts#a2", "a.ts#a3"),
      call("a.ts#a3", "a.ts#a1"),
      call("b.ts#b1", "b.ts#b2"),
      call("b.ts#b2", "b.ts#b3"),
      call("b.ts#b3", "b.ts#b1"),
      call("a.ts#a1", "b.ts#b1"),
    ];
    const uses = [
      { from: "c.ts#c1", name: "b.ts#T" },
      { from: "b.ts#b2", name: "b.ts#T" },
    ];
    const once = readClusters(decls, calls, uses);
    expect(readClusters([...decls].reverse(), [...calls].reverse(), [...uses].reverse())).toEqual(once);
    expect(once.map((c) => c.members.map(keyOf))).toEqual([
      ["a.ts#a1", "a.ts#a2", "a.ts#a3"],
      ["b.ts#b1", "b.ts#b2", "b.ts#b3", "c.ts#c1"],
    ]);
  });

  it("keeps a class's members together and ties `new` on a class with no constructor to them", () => {
    const decls = [decl("k.ts#K.run", "method"), decl("k.ts#K.size", "getter"), decl("m.ts#make"), decl("m.ts#other")];
    const clusters = readClusters(decls, [call("m.ts#make", "k.ts#K")], []);
    expect(clusters.map((c) => [c.id, c.members.map(keyOf)])).toEqual([
      ["cluster:k.ts#K.run", ["k.ts#K.run", "k.ts#K.size", "m.ts#make"]],
      ["cluster:m.ts#*", ["m.ts#other"]],
    ]);
    expect(clusters[0].calls).toEqual([{ from: "m.ts#make", to: "k.ts#K", count: 1 }]);
  });
});
