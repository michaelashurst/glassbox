// `glassbox check-score <sheet> [--json]`: scores a filled hand-check sheet against the 9 in 10 target.
// Exit 0 when scored (met or not), 1 for a sheet with a behaviour unmarked or marked twice, 2 for bad usage or an unreadable file.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { badRows, formatScore, parseSheet, scoreSheet } from "./score.ts";

const USAGE = "usage: glassbox check-score <sheet> [--json]";

export function checkScoreCommand(args: string[], out: (s: string) => void, err: (s: string) => void): number {
  const json = args.includes("--json");
  const rest = args.filter((a) => a !== "--json");
  if (rest.length !== 1 || rest[0]!.startsWith("--")) {
    err(USAGE);
    return 2;
  }
  const file = path.resolve(rest[0]!);
  let text: string;
  try {
    if (!statSync(file).isFile()) throw new Error("not a file");
    text = readFileSync(file, "utf8");
  } catch (e) {
    err(`glassbox: cannot read ${rest[0]}: ${(e as Error).message.replace(/\s+/g, " ")}`);
    return 2;
  }
  const parsed = parseSheet(text);
  if (parsed.behaviours.length === 0) {
    err(`glassbox: ${rest[0]}: no behaviours found (no \`### \` headings)`);
    return 2;
  }
  const bad = badRows(parsed);
  if (bad.length > 0) {
    err(`glassbox: ${rest[0]}: ${bad.length} behaviour(s) need exactly one of right, wrong or invented:`);
    for (const b of bad) err(`- ${b.id}: ${b.problem}`);
    return 1;
  }
  const score = scoreSheet(parsed);
  // The map beside the sheet (the sheet's own folder, or its .glassbox folder) is the one it was drawn from.
  const dir = path.dirname(file);
  const mapFile = [path.join(dir, "map.yaml"), path.join(dir, ".glassbox", "map.yaml")].find((f) => existsSync(f));
  let warning: string | undefined;
  if (mapFile && score.mapHash) {
    const now = createHash("sha256").update(readFileSync(mapFile, "utf8")).digest("hex");
    if (now !== score.mapHash) warning = `warning: ${mapFile} has changed since this sheet was drawn (map hash differs); scored anyway`;
  }
  if (json) out(JSON.stringify({ ...score, ...(warning ? { warning } : {}) }, null, 2));
  else {
    if (warning) out(warning);
    out(formatScore(score));
  }
  return 0;
}
