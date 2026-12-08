import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { crawl } from "../src/crawl.ts";
import type { Facts } from "../src/crawl.ts";
import { contentHash } from "../src/refs.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(here, "fixtures", "refs");
const facts: Facts = crawl(fixture);

const refOf = (f: Facts, key: string): string => {
  const d = f.declarations.find((x) => x.key === key);
  if (!d) throw new Error(`no declaration ${key}`);
  return d.ref;
};
const declRefs = (f: Facts): Record<string, string> => Object.fromEntries(f.declarations.map((d) => [d.key, d.ref]));

describe("contentHash", () => {
  it("is the first 6 hex characters of a SHA-256, with whitespace and line endings normalised", () => {
    const ab = createHash("sha256").update("a b").digest("hex").slice(0, 6);
    expect(contentHash("a b")).toBe(ab);
    expect(contentHash("  a\r\n\t b\n")).toBe(ab);
    expect(contentHash("ab")).not.toBe(ab);
  });
});

describe("crawl: evidence refs", () => {
  it("gives every declaration a ref `<key>@<hash>`, its key being `<path>#<symbol>`", () => {
    expect(facts.declarations.map((d) => d.key)).toEqual([
      "src/geometry.ts#Box.constructor",
      "src/geometry.ts#Box.size",
      "src/geometry.ts#Box.size(set)",
      "src/geometry.ts#add",
      "src/geometry.ts#area",
      "src/geometry.ts#double",
      "src/geometry.ts#pick",
    ]);
    for (const d of facts.declarations) expect(d.ref, d.key).toMatch(new RegExp(`^${d.key.replace(/[.()]/g, "\\$&")}@[0-9a-f]{6}$`));
    expect(new Set(facts.declarations.map((d) => d.ref.split("@")[1])).size).toBe(facts.declarations.length);
  });

  it("hashes the symbol's own source text, without its doc comment, and every overload of an overloaded function", () => {
    expect(refOf(facts, "src/geometry.ts#add")).toBe(
      `src/geometry.ts#add@${contentHash("export function add(a: number, b: number): number { return a + b; }")}`,
    );
    expect(refOf(facts, "src/geometry.ts#double")).toBe(`src/geometry.ts#double@${contentHash("double = (n: number): number => add(n, n)")}`);
    const pick = [
      "export function pick(x: string): string;",
      "export function pick(x: number): number;",
      "export function pick(x: unknown): unknown { return x; }",
    ].join("\n");
    expect(refOf(facts, "src/geometry.ts#pick")).toBe(`src/geometry.ts#pick@${contentHash(pick)}`);
  });

  it("cites a whole file as `<path>#*`", () => {
    const geometry = facts.modules.find((m) => m.file === "src/geometry.ts")!;
    const text = readFileSync(path.join(fixture, "src", "geometry.ts"), "utf8");
    expect(geometry.ref).toBe(`src/geometry.ts#*@${contentHash(text)}`);
  });

  it("cites call edges by refs: the caller's (or its file's, for top-level code) and a repo callee's", () => {
    const fileRef = facts.modules.find((m) => m.file === "src/index.ts")!.ref;
    expect(facts.calls.map((c) => [c.from, c.fromRef, c.to, c.toRef])).toEqual([
      ["src/geometry.ts#Box.size", refOf(facts, "src/geometry.ts#Box.size"), "src/geometry.ts#area", refOf(facts, "src/geometry.ts#area")],
      ["src/geometry.ts#Box.size(set)", refOf(facts, "src/geometry.ts#Box.size(set)"), "lib:Math.sqrt", null],
      ["src/geometry.ts#double", refOf(facts, "src/geometry.ts#double"), "src/geometry.ts#add", refOf(facts, "src/geometry.ts#add")],
      ["src/index.ts#<module>", fileRef, "src/geometry.ts#double", refOf(facts, "src/geometry.ts#double")],
    ]);
  });

  it("cites exports and boundary types by the same refs as the declarations", () => {
    const index = facts.modules.find((m) => m.file === "src/index.ts")!;
    const at = (name: string) => index.exports.find((e) => e.name === name)!.ref;
    for (const name of ["add", "area", "double", "pick"]) expect(at(name), name).toBe(refOf(facts, `src/geometry.ts#${name}`));
    expect(at("Box")).toMatch(/^src\/geometry\.ts#Box@[0-9a-f]{6}$/);
    expect(at("Shape")).toMatch(/^src\/geometry\.ts#Shape@[0-9a-f]{6}$/);
    expect(at("four")).toMatch(/^src\/index\.ts#four@[0-9a-f]{6}$/);
    expect(facts.boundary.exports.map((e) => [e.name, e.ref])).toEqual(index.exports.map((e) => [e.name, e.ref]));
  });
});

describe("crawl: refs as the code changes", () => {
  const tmp = mkdtempSync(path.join(tmpdir(), "glassbox-refs-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const original = readFileSync(path.join(fixture, "src", "geometry.ts"), "utf8");
  const crawlWith = (name: string, geometry: string): Facts => {
    const repo = path.join(tmp, name);
    cpSync(fixture, repo, { recursive: true });
    writeFileSync(path.join(repo, "src", "geometry.ts"), geometry);
    return crawl(repo);
  };
  const before = declRefs(facts);

  it("changes only that function's hash when one function's body changes", () => {
    const changed = crawlWith("body", original.replace("return w * h;", "return h * w;"));
    const after = declRefs(changed);
    const differ = Object.keys(before).filter((k) => before[k] !== after[k]);
    expect(differ).toEqual(["src/geometry.ts#area"]);
    // Whoever cites it sees the new ref too.
    expect(changed.calls.find((c) => c.to === "src/geometry.ts#area")!.toRef).toBe(after["src/geometry.ts#area"]);
  });

  it("changes nothing when a function moves down the file", () => {
    const add = original.slice(0, original.indexOf("export function area"));
    const moved = crawlWith("moved", original.replace(add, "") + "\n" + add);
    expect(moved.declarations.find((d) => d.key === "src/geometry.ts#add")!.line).not.toBe(2);
    expect(declRefs(moved)).toEqual(before);
    const exportRefs = (f: Facts) => f.boundary.exports.map((e) => e.ref);
    expect(exportRefs(moved)).toEqual(exportRefs(facts));
  });

  it("changes nothing when only whitespace or line endings change", () => {
    const reformatted = crawlWith("crlf", original.replace(/\n/g, "\r\n").replace("return a + b;", "return  a +   b;"));
    expect(declRefs(reformatted)).toEqual(before);
  });
});
