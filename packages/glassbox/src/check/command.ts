// `glassbox check-sample <repo> [--seed n] [--size n] [--out file]`: writes the hand-check sheet.
// Exit 0 when written; 2 for bad usage or a map that is missing or broken.
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseDocument } from "yaml";
import { parseMapText, validateMap } from "../map/map.ts";
import { DEFAULT_SEED, DEFAULT_SIZE, buildSheet } from "./sample.ts";

const CHECK_USAGE = "usage: glassbox check-sample <repo> [--seed n] [--size n] [--out file]";
const one = (s: string) => s.replace(/\s+/g, " ").trim();

export function checkSampleCommand(args: string[], out: (s: string) => void, err: (s: string) => void): number {
  const positional: string[] = [];
  let seed: number | undefined;
  let size: number | undefined;
  let outFile: string | undefined;
  const num = (v: string | undefined, min: number): number | undefined => (v !== undefined && /^\d+$/.test(v) && Number(v) >= min ? Number(v) : undefined);
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    const eq = a.startsWith("--") ? a.indexOf("=") : -1;
    const name = eq > 0 ? a.slice(0, eq) : a;
    const value = eq > 0 ? a.slice(eq + 1) : args[i + 1];
    const take = () => {
      if (eq < 0) i++;
    };
    if (name === "--seed" && seed === undefined && num(value, 0) !== undefined) (seed = num(value, 0)), take();
    else if (name === "--size" && size === undefined && num(value, 1) !== undefined) (size = num(value, 1)), take();
    else if (name === "--out" && outFile === undefined && value) (outFile = value), take();
    else if (a.startsWith("--")) {
      err(CHECK_USAGE);
      return 2;
    } else positional.push(a);
  }
  if (positional.length !== 1) {
    err(CHECK_USAGE);
    return 2;
  }
  const repo = path.resolve(positional[0]!);
  if (!existsSync(repo) || !statSync(repo).isDirectory()) {
    err(`glassbox: no such folder: ${positional[0]}`);
    return 2;
  }
  const mapFile = path.join(repo, ".glassbox", "map.yaml");
  if (!existsSync(mapFile)) {
    err(`glassbox: no map at ${mapFile}: run glassbox map first`);
    return 2;
  }
  const mapText = readFileSync(mapFile, "utf8");
  let map;
  try {
    const doc = parseDocument(mapText);
    if (doc.errors.length > 0) throw new Error(`not YAML: ${doc.errors.map((e) => e.message).join("; ")}`);
    const problems = validateMap(doc.toJS());
    if (problems.length > 0) {
      err(`glassbox: ${mapFile}: does not fit map.schema.json: ${one(problems.join("; "))}`);
      return 2;
    }
    map = parseMapText(mapText);
  } catch (e) {
    err(`glassbox: ${mapFile}: ${one((e as Error).message)}`);
    return 2;
  }
  const sheet = buildSheet(map, { repo, mapText, seed: seed ?? DEFAULT_SEED, size: size ?? DEFAULT_SIZE });
  const file = outFile ? path.resolve(outFile) : path.join(repo, ".glassbox", "check-sheet.md");
  writeFileSync(file, sheet.text);
  out(`glassbox: wrote ${file}: ${sheet.sampled} of ${sheet.total} behaviours (seed ${seed ?? DEFAULT_SEED})`);
  if (sheet.sampled === sheet.total && (size ?? DEFAULT_SIZE) > sheet.total) {
    out(`glassbox: the map has only ${sheet.total} behaviours, fewer than the ${size ?? DEFAULT_SIZE} asked for: every behaviour is on the sheet`);
  }
  return 0;
}
