// Which files are generated (architecture note §5). A file is generated when any of these holds:
// a directory in its path is named `generated`; `@generated`, `DO NOT EDIT` or `auto-generated`
// is in its first 5 lines; or `.gitattributes` gives it `linguist-generated`.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const HEADER = /@generated|do not edit|auto-generated/i;

/** The path has a directory segment named `generated`. */
export const inGeneratedFolder = (file: string): boolean => file.split("/").slice(0, -1).includes("generated");

/** The text's first 5 lines say it is generated. */
export const hasGeneratedHeader = (text: string): boolean => text.split(/\r?\n/, 5).some((l) => HEADER.test(l));

interface AttributeRule {
  /** The directory (repo-relative, "" for the root) of the .gitattributes file. */
  base: string;
  regex: RegExp;
  value: boolean;
}

function globToRegex(pattern: string): RegExp {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!;
    if (c === "*") {
      if (pattern[i + 1] === "*") {
        i++;
        if (pattern[i + 1] === "/") {
          i++;
          re += "(?:.*/)?";
        } else re += ".*";
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}(?:/.*)?$`);
}

function parseAttributes(text: string, base: string): AttributeRule[] {
  const rules: AttributeRule[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const [pattern, ...attrs] = line.split(/\s+/);
    let value: boolean | null = null;
    for (const a of attrs) {
      if (a === "linguist-generated" || a === "linguist-generated=true") value = true;
      else if (a === "-linguist-generated" || a === "linguist-generated=false" || a === "!linguist-generated") value = false;
    }
    if (value === null || !pattern) continue;
    // A pattern without a slash matches at any depth; one with a slash is anchored to the file's directory.
    const anchored = pattern.replace(/^\//, "");
    const glob = pattern.includes("/") && !pattern.endsWith("/") || pattern.startsWith("/") ? anchored : `**/${anchored}`;
    rules.push({ base, regex: globToRegex(glob.replace(/\/$/, "")), value });
  }
  return rules;
}

/** A test for `.gitattributes` `linguist-generated` in the repo's root and its folders: the last matching line wins, the deeper file after the shallower. */
export function generatedByAttributes(repo: string, files: readonly string[]): (file: string) => boolean {
  const dirs = new Set<string>([""]);
  for (const f of files) {
    const parts = f.split("/").slice(0, -1);
    for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
  }
  const rules: AttributeRule[] = [];
  for (const dir of [...dirs].sort((a, b) => a.split("/").length - b.split("/").length || (a < b ? -1 : 1))) {
    const file = path.join(repo, dir, ".gitattributes");
    if (existsSync(file)) rules.push(...parseAttributes(readFileSync(file, "utf8"), dir));
  }
  return (file) => {
    let result = false;
    for (const r of rules) {
      const inside = r.base === "" ? file : file.startsWith(`${r.base}/`) ? file.slice(r.base.length + 1) : null;
      if (inside !== null && r.regex.test(inside)) result = r.value;
    }
    return result;
  };
}
