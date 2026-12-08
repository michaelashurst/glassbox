// Crawler trial, joining step: links each test to the declarations it ran and checks the
// static facts against what the tests actually did.
//
//   node tools/crawler-trial/report.mjs <repo> <outDir>
//
// Reads what static.mjs and the two vitest runs wrote to <outDir>, and writes:
//   test-links.json  every test (file + full name + result) and the declarations it ran
//   checks.json      the numbers the write-up quotes
// It also rewrites absolute paths in the vitest and coverage output to repo-relative ones.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [repoArg, outArg] = process.argv.slice(2);
const repo = path.resolve(repoArg);
const out = path.resolve(outArg);
const read = (name) => JSON.parse(readFileSync(path.join(out, name), "utf8"));
const writeJson = (name, data) => writeFileSync(path.join(out, name), JSON.stringify(data, null, 2) + "\n");

// --- make the raw output portable: no absolute paths, no wall-clock stamps -----------------
const repoFwd = repo.split(path.sep).join("/");
const relPath = (p) => {
  const fwd = p.split(path.sep).join("/");
  return fwd.toLowerCase().startsWith(repoFwd.toLowerCase() + "/") ? fwd.slice(repoFwd.length + 1) : fwd;
};
for (const name of ["vitest-results.json", "vitest-results-per-test.json"]) {
  const r = read(name);
  for (const f of r.testResults) {
    f.name = relPath(f.name);
    delete f.startTime;
    delete f.endTime;
  }
  delete r.startTime;
  // The reporter embeds the coverage map with absolute paths; coverage/ already has it.
  delete r.coverageMap;
  writeJson(name, r);
}
for (const name of ["coverage-final.json", "coverage-summary.json"]) {
  const p = path.join("coverage", name);
  if (!existsSync(path.join(out, p))) continue;
  const c = read(p);
  const fixed = {};
  for (const [k, v] of Object.entries(c)) {
    if (v && typeof v === "object" && "path" in v) v.path = relPath(v.path);
    fixed[k === "total" ? k : relPath(k)] = v;
  }
  writeJson(p, fixed);
}

// --- inputs ---------------------------------------------------------------------------------
const graph = read("call-graph.json");
const boundary = read("boundary.json");
const testsStatic = read("tests-static.json");
const results = read("vitest-results.json");
const perTest = readdirSync(path.join(out, "per-test"))
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => read(path.join("per-test", f)));

// --- V8 function name -> static declaration key ---------------------------------------------
// V8 names: "parseURL", "$URL" (a class constructor), "get href", "append",
// "<instance_members_initializer>" (class field initialisers), "" (anonymous).
const nameIndex = new Map(); // "src/url.ts|get href" -> key
for (const node of graph.nodes) {
  const [file, local] = node.key.split("#");
  const add = (name) => nameIndex.set(`${file}|${name}`, node.key);
  const dot = local.indexOf(".");
  if (dot === -1) {
    add(local);
    continue;
  }
  const cls = local.slice(0, dot);
  const member = local.slice(dot + 1);
  if (member === "constructor") add(cls);
  else if (node.kind === "GetAccessor") add(`get ${member}`);
  else if (node.kind === "SetAccessor") add(`set ${member}`);
  else add(member);
}
const mapName = (file, name) => nameIndex.get(`${file}|${name}`) ?? null;
// Istanbul names a getter by its bare name ("href") and a constructor "constructor".
const mapIstanbulName = (file, name) =>
  mapName(file, name) ??
  graph.nodes.find((n) => n.key.startsWith(`${file}#`) && n.key.endsWith(`.${name}`))?.key ??
  null;

// --- runtime test list (from the reporter) ---------------------------------------------------
const outcome = new Map(); // "file|a › b › c" -> status
const nameCounts = new Map();
for (const f of results.testResults) {
  for (const a of f.assertionResults) {
    const key = `${f.name}|${[...a.ancestorTitles, a.title].join(" › ")}`;
    outcome.set(key, a.status);
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
}
const duplicateNames = [...nameCounts].filter(([, n]) => n > 1).map(([k, n]) => ({ test: k.replace("|", " › "), times: n }));

// --- static reachability from what each test file imports ------------------------------------
const exportsByName = new Map(boundary.exports.map((e) => [e.name, e]));
const adjacency = new Map();
for (const e of graph.edges) {
  if (e.to.startsWith("lib:") || e.to.startsWith("unresolved:")) continue;
  if (!adjacency.has(e.from)) adjacency.set(e.from, new Set());
  adjacency.get(e.from).add(e.to);
}
const seedsFor = (testFile) => {
  const seeds = new Set();
  const sf = testsStatic.files.find((f) => f.file === testFile);
  for (const imp of sf?.imports ?? []) {
    for (const name of imp.names) {
      const exp = exportsByName.get(name);
      const file = exp ? exp.declaredAt.split(":")[0] : `src/${path.basename(imp.specifier)}.ts`;
      if (exp?.kind === "class") {
        for (const n of graph.nodes) if (n.key.startsWith(`${file}#${name}.`)) seeds.add(n.key);
      } else {
        seeds.add(`${file}#${name}`);
      }
    }
  }
  return seeds;
};
const reach = (seeds) => {
  const seen = new Set(seeds);
  const stack = [...seeds];
  while (stack.length) for (const next of adjacency.get(stack.pop()) ?? []) if (!seen.has(next)) seen.add(next), stack.push(next);
  return seen;
};

// --- join ------------------------------------------------------------------------------------
const links = [];
const testsPerDecl = new Map(graph.nodes.map((n) => [n.key, 0]));
const unmappedNames = new Map();
const missedByCallGraph = new Map(); // "seed-file > ran key" examples
const reachPerFile = {};
let joined = 0;
let ranTotal = 0;
let ranOutsideReach = 0;
for (const file of perTest) {
  const seeds = seedsFor(file.testFile);
  const reachable = reach(seeds);
  const ranInFile = new Set();
  reachPerFile[file.testFile] = { importedDeclarations: seeds.size, staticallyReachable: reachable.size, ranByItsTests: ranInFile };
  for (const t of file.tests) {
    const full = t.name.join(" › ");
    const status = outcome.get(`${file.testFile}|${full}`) ?? null;
    if (status) joined += 1;
    const ran = [];
    const unmapped = [];
    for (const r of t.ran) {
      const key = r.name === "(anonymous)" ? null : mapName(r.file, r.name);
      if (key) {
        ran.push({ key, calls: r.calls, blocksNotRun: r.blocksNotRun });
        testsPerDecl.set(key, (testsPerDecl.get(key) ?? 0) + 1);
        ranTotal += 1;
        ranInFile.add(key);
        if (!reachable.has(key)) {
          ranOutsideReach += 1;
          const k = `${file.testFile} > ${key}`;
          missedByCallGraph.set(k, (missedByCallGraph.get(k) ?? 0) + 1);
        }
      } else {
        unmapped.push(`${r.file}#${r.name} x${r.calls}`);
        const k = `${r.file}#${r.name}`;
        unmappedNames.set(k, (unmappedNames.get(k) ?? 0) + 1);
      }
    }
    const directly = ran.filter((r) => seeds.has(r.key)).map((r) => r.key);
    links.push({ file: file.testFile, test: full, status, imports: [...seeds].sort(), ranDirectImports: directly, ran, unmapped });
  }
}
writeJson("test-links.json", { joinedOn: "test file + full test name (describe › … › test)", tests: links });

// --- compare with the whole-suite coverage report -------------------------------------------
const coverage = read(path.join("coverage", "coverage-final.json"));
const istanbulFns = [];
for (const [file, fc] of Object.entries(coverage)) {
  for (const [id, fn] of Object.entries(fc.fnMap)) istanbulFns.push({ file, name: fn.name, line: fn.loc.start.line, hits: fc.f[id] });
}
const perTestUnion = new Set([...testsPerDecl].filter(([, n]) => n > 0).map(([k]) => k));
const istanbulNamedRun = istanbulFns.filter((f) => f.hits > 0 && !/^\(anonymous/.test(f.name));
const notInPerTest = istanbulNamedRun
  .map((f) => ({ ...f, key: mapIstanbulName(f.file, f.name) }))
  .filter((f) => !f.key || !perTestUnion.has(f.key));

const fileCount = (list) => Object.fromEntries([...new Set(list.map((x) => x.split("#")[0]))].sort().map((f) => [f, list.filter((x) => x.startsWith(f + "#")).length]));
const neverRun = graph.nodes.filter((n) => testsPerDecl.get(n.key) === 0).map((n) => n.key);
const runtimeTests = results.numTotalTests;
const staticTestFiles = testsStatic.files.filter((f) => f.testCallSites > 0);

const checks = {
  tests: {
    runtime: runtimeTests,
    passed: results.numPassedTests,
    failed: results.numFailedTests,
    staticCallSites: testsStatic.files.reduce((s, f) => s + f.testCallSites, 0),
    staticCallSitesGenerated: testsStatic.files.flatMap((f) => f.calls).filter((c) => !c.fn.startsWith("describe") && c.generated).length,
    staticCallSitesWithLiteralName: testsStatic.files.flatMap((f) => f.calls).filter((c) => !c.fn.startsWith("describe") && c.name !== null).length,
    staticTestFiles: staticTestFiles.length,
    typeOnlyTestFilesNotRun: testsStatic.files.filter((f) => f.file.endsWith(".test-d.ts")).map((f) => f.file),
    perTestRecords: links.length,
    joinedToReporter: joined,
    duplicateFullNames: duplicateNames.length,
    duplicateFullNameExamples: duplicateNames.slice(0, 5),
  },
  perTestCoverage: {
    declarations: graph.nodes.length,
    declarationsRunByAtLeastOneTest: perTestUnion.size,
    declarationsNeverRun: neverRun,
    medianDeclarationsRunPerTest: median(links.map((l) => l.ran.length)),
    maxDeclarationsRunPerTest: Math.max(...links.map((l) => l.ran.length)),
    testsWhereAnImportedSymbolRan: links.filter((l) => l.ranDirectImports.length > 0).length,
    unmappedV8Names: Object.fromEntries([...unmappedNames].sort()),
    testsPerDeclaration: Object.fromEntries([...testsPerDecl].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))),
  },
  callGraphAgainstRuntime: {
    note: "A declaration a test ran but that is not reachable in the static call graph from the symbols its file imports is a call-graph miss.",
    ranLinks: ranTotal,
    ranButNotStaticallyReachable: ranOutsideReach,
    misses: Object.fromEntries([...missedByCallGraph].sort()),
    perTestFile: Object.fromEntries(
      Object.entries(reachPerFile)
        .sort()
        .map(([f, r]) => [f, { ...r, ranByItsTests: r.ranByItsTests.size }]),
    ),
  },
  wholeSuiteCoverage: {
    tool: "@vitest/coverage-v8 (Istanbul JSON)",
    filesInReport: Object.keys(coverage).sort(),
    functionsInReport: istanbulFns.length,
    functionsRun: istanbulFns.filter((f) => f.hits > 0).length,
    anonymousFunctionsInReport: istanbulFns.filter((f) => /^\(anonymous/.test(f.name)).length,
    namedFunctionsRunButMissingFromPerTest: notInPerTest.map((f) => `${f.file}:${f.line} ${f.name}`),
    functionsNeverRun: istanbulFns.filter((f) => f.hits === 0).map((f) => `${f.file}:${f.line} ${f.name}`),
    perFileFunctions: fileCount(istanbulFns.map((f) => `${f.file}#${f.name}`)),
  },
  outputHash: createHash("sha256").update(JSON.stringify(links)).digest("hex").slice(0, 16),
};
writeJson("checks.json", checks);
console.log(JSON.stringify({ ...checks, perTestCoverage: { ...checks.perTestCoverage, testsPerDeclaration: "(in checks.json)" } }, null, 2));

function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
}
