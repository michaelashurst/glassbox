// Entry points of an app: its routes and the screen each shows, one fixture per form of router.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { crawl } from "../src/crawl.ts";
import type { Facts } from "../src/crawl.ts";
import { loadCrawl } from "../src/query/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => path.join(here, "fixtures", name);
const refOf = (facts: Facts, key: string) => facts.declarations.find((d) => d.key === key)!.ref;
const defaultRef = (facts: Facts, file: string) => facts.modules.find((m) => m.file === file)!.exports.find((e) => e.name === "default")!.ref;
const paths = (facts: Facts) => facts.entry_points!.map((e) => e.path);

describe("entry points", () => {
  it("lists route objects, nested and lazy, with the screen each shows (proves c1)", () => {
    const facts = crawl(fixture("routes-object"));
    expect(facts.entry_points).toEqual([
      { kind: "route", path: "/", component: refOf(facts, "src/screens.tsx#Home") },
      { kind: "route", path: "/*", component: refOf(facts, "src/screens.tsx#NotFound") },
      { kind: "route", path: "/account", component: refOf(facts, "src/screens.tsx#Layout") },
      { kind: "route", path: "/account", component: refOf(facts, "src/screens.tsx#Settings") },
      { kind: "route", path: "/account/profile", component: refOf(facts, "src/screens.tsx#Profile") },
      { kind: "route", path: "/reports", component: defaultRef(facts, "src/lazy.tsx") },
    ]);
  });

  it("lists JSX <Route> elements, nested ones under their parents (proves c1)", () => {
    const facts = crawl(fixture("routes-jsx"));
    expect(facts.entry_points).toEqual([
      { kind: "route", path: "/", component: refOf(facts, "src/App.tsx#Home") },
      { kind: "route", path: "/about", component: refOf(facts, "src/App.tsx#About") },
      { kind: "route", path: "/inbox", component: refOf(facts, "src/App.tsx#Inbox") },
      { kind: "route", path: "/inbox/:id", component: refOf(facts, "src/App.tsx#Message") },
    ]);
  });

  it("reads a pages/ folder, one route per file, skipping _files (proves c1)", () => {
    const facts = crawl(fixture("routes-folder"));
    expect(paths(facts)).toEqual(["/", "/about", "/users/:id"]);
    expect(facts.entry_points!.map((e) => ("component" in e ? e.component : e.handler))).toEqual(
      ["src/pages/index.ts", "src/pages/about.ts", "src/pages/users/[id].ts"].map((f) => defaultRef(facts, f)),
    );
  });

  it("is absent for a package with exports, main or bin, and for repos with no routes it is empty (proves c4)", () => {
    expect(crawl(fixture("calls"))).not.toHaveProperty("entry_points");
    expect(crawl(fixture("no-tsconfig")).entry_points).toEqual([]);
  });

  it("is listed by list_entry_points: routes for an app, exports for a library (proves c3)", () => {
    const app = crawl(fixture("routes-jsx"));
    expect(loadCrawl(fixture("routes-jsx"), app).list_entry_points()).toEqual(app.entry_points);
    const lib = crawl(fixture("calls"));
    const listed = loadCrawl(fixture("calls"), lib).list_entry_points();
    expect(listed.length).toBe(lib.boundary.exports.filter((e) => e.ref !== null).length);
    expect(listed.every((e) => e.kind === "export")).toBe(true);
  });
});
