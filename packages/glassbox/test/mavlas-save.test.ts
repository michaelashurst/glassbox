// tools/demo/mavlas.mjs `save` keeps map-run.json (tokens, cost, time) beside the map, so the c8 write-up can be made from it.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tools", "demo", "mavlas.mjs");

it("saves map-run.json with the map", () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "mavlas-save-"));
  const clone = path.join(tmp, "clone");
  const saved = path.join(tmp, "saved");
  mkdirSync(path.join(clone, ".glassbox"), { recursive: true });
  for (const f of ["map.yaml", "facts.json", "test-results.json", "map-log.json", "map-run.json"]) writeFileSync(path.join(clone, ".glassbox", f), `${f}\n`);
  const r = spawnSync(process.execPath, [script, "save"], { encoding: "utf8", env: { ...process.env, MAVLAS_CLONE_DIR: clone, MAVLAS_SAVED_DIR: saved } });
  expect(r.status).toBe(0);
  expect(existsSync(path.join(saved, "map-run.json"))).toBe(true);
  expect(readFileSync(path.join(saved, "map-run.json"), "utf8")).toBe("map-run.json\n");
});
