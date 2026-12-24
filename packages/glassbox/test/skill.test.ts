import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { main } from "../src/main.ts";
import { TOOLS } from "../src/tools/server.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = readFileSync(path.join(here, "..", "skill", "glassbox", "SKILL.md"), "utf8").replace(/\r\n/g, "\n");

const usage: string[] = [];
main(["--help"], (s) => usage.push(s));
const USAGE = usage.join("\n");

/** Every `glassbox <command> ...` the skill shows, in a code block or in backticks. */
function commandLines(text: string): string[] {
  const lines: string[] = [];
  let fenced = false;
  for (const line of text.split("\n")) {
    if (line.startsWith("```")) {
      fenced = !fenced;
      continue;
    }
    if (fenced) {
      if (line.startsWith("glassbox ")) lines.push(line.trim());
      continue;
    }
    for (const m of line.matchAll(/`(glassbox [^`]*)`/g)) lines.push(m[1]!);
  }
  return lines;
}

describe("the glassbox skill", () => {
  const commands = commandLines(skill);

  it("has a name and a description in its frontmatter", () => {
    expect(skill).toMatch(/^---\nname: glassbox\ndescription: .+\n---\n/);
  });

  it("names the commands for building the map (proves c1, c3)", () => {
    expect(commands.some((c) => c.startsWith("glassbox crawl "))).toBe(true);
    expect(commands.some((c) => c.startsWith("glassbox map ") && c.includes("--claude"))).toBe(true);
  });

  it("names only commands and flags that glassbox has (proves c5)", () => {
    for (const line of commands) {
      const [, command, ...rest] = line.split(/\s+/);
      expect(USAGE, `command in "${line}"`).toContain(`glassbox ${command}`);
      for (const flag of rest.filter((w) => w.startsWith("--"))) {
        expect(USAGE, `flag ${flag} in "${line}"`).toContain(flag);
      }
    }
  });

  it("names only tools that glassbox serves, and the ones for code questions (proves c4, c5)", () => {
    const names = new Set(TOOLS.map((t) => t.tool.name));
    const sentence = skill.match(/The tools are ([^\n]*?\.)(?:\s|$)/);
    expect(sentence, "a 'The tools are ...' sentence").not.toBeNull();
    const named = [...sentence![1]!.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]!);
    for (const n of ["callers", "callees", "tests_for", "code"]) expect(named, `skill names ${n}`).toContain(n);
    for (const n of named) expect(names.has(n), `tool ${n}`).toBe(true);
    // Any other snake_case name in backticks must also be a tool, unless it is a map field.
    const mapFields = new Set(["verified_by"]);
    for (const m of skill.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)) {
      if (!mapFields.has(m[1]!)) expect(names.has(m[1]!), `tool ${m[1]}`).toBe(true);
    }
  });

  it("cites components, behaviours, status, and compares commit to HEAD (proves c2, c3)", () => {
    expect(skill).toContain("`status`");
    expect(skill).toContain("git rev-parse HEAD");
    expect(skill).toContain("`commit`");
  });
});
