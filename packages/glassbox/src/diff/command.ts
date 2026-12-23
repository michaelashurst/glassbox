// `glassbox diff <old> <new>`: each argument is a map.yaml, or a folder holding .glassbox/map.yaml.
// Exit 0: no changes; 1: the maps differ; 2: bad usage, or a map that is missing or broken.
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { GlassboxMap } from "../map/map.ts";
import { parseMapText, validateMap } from "../map/map.ts";
import { diffMaps, hasChanges } from "./diff.ts";
import { formatDiff } from "./format.ts";

const DIFF_USAGE = "usage: glassbox diff <old> <new>   (each a map.yaml, or a folder holding .glassbox/map.yaml)";

class DiffInputError extends Error {}

function loadOne(given: string): GlassboxMap {
  let file = path.resolve(given);
  if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, ".glassbox", "map.yaml");
  if (!existsSync(file)) throw new DiffInputError(`glassbox: ${given}: no such map file`);
  const one = (s: string) => s.replace(/\s+/g, " ").trim();
  let data: GlassboxMap;
  try {
    data = parseMapText(readFileSync(file, "utf8"));
  } catch (e) {
    throw new DiffInputError(`glassbox: ${given}: ${one((e as Error).message)}`);
  }
  const problems = validateMap(data);
  if (problems.length > 0) throw new DiffInputError(`glassbox: ${given}: does not fit map.schema.json: ${one(problems.join("; "))}`);
  return data;
}

export function diffCommand(args: string[], out: (s: string) => void, err: (s: string) => void): number {
  if (args.length !== 2 || args.some((a) => a.startsWith("--"))) {
    err(DIFF_USAGE);
    return 2;
  }
  let result;
  try {
    result = diffMaps(loadOne(args[0]!), loadOne(args[1]!));
  } catch (e) {
    if (!(e instanceof DiffInputError)) throw e;
    err(e.message);
    return 2;
  }
  for (const line of formatDiff(result)) out(line);
  return hasChanges(result) ? 1 : 0;
}
