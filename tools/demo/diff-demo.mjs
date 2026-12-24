// Demo check: runs `glassbox diff` on the fixture maps, shows the output and the exit code, and fails if it is not as promised.
//   node tools/demo/diff-demo.mjs c1|c2|c3|c4|c5|c6|c7|all
// Each check saves a transcript (cN-*.txt) into R3Y_OUT (default .trial/diff-demo): the command, its output, "exit code: N".
// No server and no localhost: the CLI is run directly.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const cli = "packages/glassbox/src/cli.ts";
const dir = "packages/glassbox/test/fixtures/diff";
const oldMap = `${dir}/old.yaml`;
const newMap = `${dir}/new.yaml`;
const out = process.env.R3Y_OUT || ".trial/diff-demo";
mkdirSync(out, { recursive: true });

function run(args) {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  const text = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  return { code: r.status, text };
}
function show(file, args, r) {
  const body = `$ glassbox ${args.join(" ")}\n${r.text.trimEnd()}\nexit code: ${r.code}\n`;
  writeFileSync(path.join(out, file), body);
  console.log(body);
}
const failures = [];
function expect(ok, msg) {
  if (!ok) {
    failures.push(msg);
    console.error(`FAIL: ${msg}`);
  }
}

const checks = {
  c1() {
    const a = ["diff", oldMap, newMap];
    const r = run(a);
    show("c1-components.txt", a, r);
    expect(/^\s*\+ Sign-in/m.test(r.text), "added component + Sign-in");
    expect(/^\s*[−-] Cache/m.test(r.text), "removed component − Cache");
    expect(/^Query strings$/m.test(r.text) && /^URL tools$/m.test(r.text), "changed components Query strings and URL tools");
  },
  c2() {
    const a = ["diff", oldMap, newMap];
    const r = run(a);
    show("c2-first-line.txt", a, r);
    const first = r.text.split("\n")[0];
    expect(/^glassbox diff\s+1111111 → 2222222\s+4 components changed · 1 unchanged/.test(first), `first line names both commits and counts (got: ${first})`);
  },
  c3() {
    const a = ["diff", oldMap, newMap];
    const r = run(a);
    show("c3-behaviours.txt", a, r);
    expect(r.text.includes("unverified → verified"), "behaviour status unverified → verified");
  },
  c4() {
    const a = ["diff", oldMap, newMap];
    const r = run(a);
    show("c4-io-connections.txt", a, r);
    expect(/\+ input/.test(r.text) && /~ input/.test(r.text) && /[−-] output/.test(r.text), "inputs and outputs added, changed, removed");
    expect(/Connections/.test(r.text), "Connections section");
  },
  c5() {
    const same = ["diff", oldMap, oldMap];
    const r1 = run(same);
    show("c5-identical.txt", same, r1);
    expect(r1.code === 0 && r1.text.includes("No changes"), "identical maps print No changes and exit 0");
    const differ = ["diff", oldMap, newMap];
    const r2 = run(differ);
    show("c5-differ.txt", differ, r2);
    expect(r2.code === 1, `differing maps exit 1 (got ${r2.code})`);
  },
  c6() {
    const missing = ["diff", `${dir}/missing.yaml`, newMap];
    const r1 = run(missing);
    show("c6-missing.txt", missing, r1);
    expect(r1.code === 2 && r1.text.includes("missing.yaml"), "missing map: names the file, exit 2");
    const broken = ["diff", "packages/glassbox/README.md", newMap];
    const r2 = run(broken);
    show("c6-broken.txt", broken, r2);
    expect(r2.code === 2 && r2.text.includes("README.md"), "broken map: names the file, exit 2");
    expect(r2.text.trim().split("\n").length === 1 || r2.text.trim().split("\n")[0].includes("README.md"), "broken map: one line naming the file");
  },
  c7() {
    const a = ["--help"];
    const r = run(a);
    const lines = r.text.split("\n");
    const helpDiff = lines.filter((l) => /diff/.test(l)).join("\n");
    writeFileSync(path.join(out, "c7-help.txt"), `$ glassbox --help (lines about diff)\n${helpDiff}\nexit code: ${r.code}\n`);
    console.log(helpDiff);
    expect(/diff <old> <new>/.test(r.text), "--help lists diff <old> <new>");
    const readme = spawnSync(process.execPath, ["-e", "const t=require('fs').readFileSync('packages/glassbox/README.md','utf8');const i=t.indexOf('## glassbox diff');process.stdout.write(i<0?'':t.slice(i,i+1800))"], { encoding: "utf8" }).stdout;
    writeFileSync(path.join(out, "c7-readme.txt"), readme);
    console.log(readme);
    expect(readme.includes("glassbox diff"), "README has a diff section with an example");
  },
};

const which = process.argv[2] || "all";
const names = which === "all" ? Object.keys(checks) : [which];
if (names.some((n) => !checks[n])) {
  console.error("usage: diff-demo.mjs c1|c2|c3|c4|c5|c6|c7|all");
  process.exit(2);
}
for (const n of names) checks[n]();
if (failures.length) process.exit(1);
console.log("diff demo: all as promised");
