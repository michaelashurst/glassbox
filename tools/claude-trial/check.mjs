// Machine check of a Claude map against the crawler's facts (check 3: citations resolve).
// For every component and behaviour it reports the citations that don't exist in the
// crawler output, and counts what the map leaves out (check 4).
//
//   node tools/claude-trial/check.mjs <crawler-output-dir> <claude-output.json> [<out.json>]
//
// The hand check (right, wrong, invented) is still a person's job; this only finds the
// citations that can't be right because what they name doesn't exist.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const read = (p) => JSON.parse(readFileSync(p, "utf8"));

/** What can be cited, from the crawler's saved output. */
export function loadFacts(crawlerDir) {
  const modules = read(path.join(crawlerDir, "modules.json"));
  const graph = read(path.join(crawlerDir, "call-graph.json"));
  const boundary = read(path.join(crawlerDir, "boundary.json"));
  const links = read(path.join(crawlerDir, "test-links.json"));

  const files = new Set(modules.files.map((f) => f.file).filter((f) => f.startsWith("src/")));
  const symbols = new Set(graph.nodes.map((n) => n.key));
  for (const e of boundary.exports) {
    // Interfaces and types aren't call-graph nodes; cite them where they are declared.
    symbols.add(`${e.declaredAt.replace(/:\d+$/, "")}#${e.name}`);
  }
  const tests = links.tests.map((t) => ({ file: t.file, test: t.test, status: t.status }));
  return { files, symbols, tests };
}

/** Parses Claude's answer: the JSON object, with or without a ```json fence around it. */
export function parseAnswer(text) {
  const fenced = text.match(/```(?:json)?\s*\n([\s\S]*?)\n```/);
  const body = fenced ? fenced[1] : text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  return JSON.parse(body);
}

/** The tests a citation names: one test by full name, or every test under a describe path. */
function resolveTest(facts, cite) {
  if (cite.test !== undefined) {
    return facts.tests.filter((t) => t.file === cite.file && t.test === cite.test);
  }
  if (cite.group !== undefined) {
    return facts.tests.filter(
      (t) => t.file === cite.file && (t.test === cite.group || t.test.startsWith(`${cite.group} › `)),
    );
  }
  return [];
}

export function check(facts, answer) {
  const bad = [];
  const ownedFiles = new Map();
  const linked = new Set();
  let behaviours = 0;
  const statusMismatch = [];

  for (const c of answer.components ?? []) {
    for (const f of c.files ?? []) {
      if (!facts.files.has(f)) bad.push({ component: c.name, kind: "file", cite: f });
      ownedFiles.set(f, [...(ownedFiles.get(f) ?? []), c.name]);
    }
    for (const s of c.symbols ?? []) {
      if (!facts.symbols.has(s)) bad.push({ component: c.name, kind: "symbol", cite: s });
    }
    for (const b of c.behaviours ?? []) {
      behaviours++;
      const ran = [];
      for (const t of b.tests ?? []) {
        const found = resolveTest(facts, t);
        if (found.length === 0) bad.push({ component: c.name, behaviour: b.text, kind: "test", cite: t });
        for (const f of found) {
          linked.add(`${f.file}\u0000${f.test}`);
          ran.push(f);
        }
      }
      for (const s of b.code ?? []) {
        if (!facts.symbols.has(s)) bad.push({ component: c.name, behaviour: b.text, kind: "symbol", cite: s });
      }
      // The status the cited tests' results imply, against the one Claude gave.
      const implied =
        ran.length === 0 ? "unverified" : ran.some((t) => t.status !== "passed") ? "failing" : "verified";
      if (b.status !== implied) statusMismatch.push({ component: c.name, behaviour: b.text, said: b.status, implied });
      if ((b.tests ?? []).length === 0 && (b.code ?? []).length === 0) {
        bad.push({ component: c.name, behaviour: b.text, kind: "no citation", cite: null });
      }
    }
  }

  for (const t of answer.unlinkedTests ?? []) {
    for (const f of resolveTest(facts, t)) linked.add(`${f.file}\u0000${f.test}`);
  }
  const unassigned = new Set((answer.unassigned ?? []).map((u) => u.file));

  return {
    components: (answer.components ?? []).length,
    behaviours,
    citationsThatDontResolve: bad,
    statusMismatch,
    filesInTwoComponents: [...ownedFiles].filter(([, cs]) => cs.length > 1).map(([f, cs]) => ({ file: f, components: cs })),
    filesLeftOutSilently: [...facts.files].filter((f) => !ownedFiles.has(f) && !unassigned.has(f)),
    testsLeftOutSilently: facts.tests.filter((t) => !linked.has(`${t.file}\u0000${t.test}`)).length,
    testsTotal: facts.tests.length,
    gaps: (answer.gaps ?? []).length,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [crawlerDir, answerPath, outPath] = process.argv.slice(2);
  if (!crawlerDir || !answerPath) {
    console.error("usage: check.mjs <crawler-output-dir> <claude-output> [<out.json>]");
    process.exit(2);
  }
  const result = check(loadFacts(crawlerDir), parseAnswer(readFileSync(answerPath, "utf8")));
  const text = JSON.stringify(result, null, 2) + "\n";
  if (outPath) writeFileSync(outPath, text);
  console.log(text);
}
