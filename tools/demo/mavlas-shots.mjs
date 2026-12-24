// Demo check: a screenshot of the Mavlas map in the running viewer, saved into R3Y_OUT.
//   node tools/demo/mavlas-shots.mjs overview|service|callpath
// Tagged by file name to the Epic's criterion: c6-overview.png, c7-service.png, c8-call-path.png.
// Needs Chrome or Chromium (CHROME, else a common install path). R3Y_ADDRESS_MAP or R3Y_PORT_MAP says where the viewer is.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const which = process.argv[2];
const out = process.env.R3Y_OUT;
const base = (process.env.R3Y_ADDRESS_MAP || (process.env.R3Y_PORT_MAP ? `http://127.0.0.1:${process.env.R3Y_PORT_MAP}` : "")).replace(/\/$/, "");
if (!["overview", "service", "callpath"].includes(which) || !out || !base) {
  console.error("usage: mavlas-shots.mjs overview|service|callpath, with R3Y_OUT and R3Y_PORT_MAP (or R3Y_ADDRESS_MAP) set");
  process.exit(2);
}

const winRoots = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean);
const winPaths = winRoots.flatMap((r) => [path.join(r, "Google", "Chrome", "Application", "chrome.exe"), path.join(r, "Microsoft", "Edge", "Application", "msedge.exe")]);
const chrome = [process.env.CHROME, ...winPaths,"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((p) => p && existsSync(p));
if (!chrome) {
  console.error("mavlas-shots: no Chrome or Chromium found; set CHROME to its path.");
  process.exit(1);
}

const res = await fetch(`${base}/map.json`, { headers: { accept: "application/json" } });
if (!res.ok) {
  console.error(`mavlas-shots: ${base}/map.json answered ${res.status}`);
  process.exit(1);
}
const map = await res.json();
const size = (x) => JSON.stringify(x ?? "").length;
const components = map.components ?? [];
if (components.length === 0) {
  console.error("mavlas-shots: the map has no components");
  process.exit(1);
}
// The service to open is the component with the most behaviours; the call path is its behaviour that cites the most.
const component = [...components].sort((a, b) => (b.behaviours?.length ?? 0) - (a.behaviours?.length ?? 0))[0];
const behaviour = [...(component.behaviours ?? [])].sort((a, b) => size(b) - size(a))[0];

const targets = {
  overview: { file: "c6-overview.png", hash: "#/" },
  service: { file: "c7-service.png", hash: `#/c/${encodeURIComponent(component.id)}` },
  callpath: { file: "c8-call-path.png", hash: behaviour ? `#/c/${encodeURIComponent(component.id)}/b/${encodeURIComponent(behaviour.id)}` : null },
};
const t = targets[which];
if (!t.hash) {
  console.error(`mavlas-shots: ${component.id} has no behaviour to open`);
  process.exit(1);
}
mkdirSync(out, { recursive: true });
const file = path.join(out, t.file);
const r = spawnSync(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--window-size=1400,1000", "--virtual-time-budget=8000", `--screenshot=${file}`, `${base}/${t.hash}`], { stdio: "inherit", timeout: 100000 });
if (r.status !== 0 || !existsSync(file)) {
  console.error("mavlas-shots: the browser did not save a picture");
  process.exit(1);
}
console.log(`mavlas-shots: saved ${t.file}`);
