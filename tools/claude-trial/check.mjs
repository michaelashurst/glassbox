// Machine check of a Claude map against the crawler's facts (check 3: citations resolve).
// For every component, behaviour, input, output and connection it reports the citations that
// don't exist in the crawler output, and counts what the map leaves out (check 4): components with
// no input or no output among them.
//
//   node tools/claude-trial/check.mjs <crawler-output-dir> <claude-output.json> [<out.json>]
//
// The hand check (right, wrong, invented) is still a person's job; this only finds the
// citations that can't be right because what they name doesn't exist.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const CONNECTION_KINDS = ["call", "http", "event", "queue", "db"];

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
  const portCount = { inputs: 0, outputs: 0 };
  const withoutPorts = { inputs: [], outputs: [] };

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
    for (const side of ["inputs", "outputs"]) {
      const what = side.slice(0, -1);
      const ports = c[side] ?? [];
      portCount[side] += ports.length;
      if (ports.length === 0) withoutPorts[side].push(c.name);
      for (const p of ports) {
        if (!p.name || !p.type) bad.push({ component: c.name, [what]: p.name ?? null, kind: `${what} without name or type`, cite: null });
        if ((p.evidence ?? []).length === 0) bad.push({ component: c.name, [what]: p.name, kind: "no citation", cite: null });
        for (const s of p.evidence ?? []) {
          if (!facts.symbols.has(s)) bad.push({ component: c.name, [what]: p.name, kind: "symbol", cite: s });
        }
      }
    }
  }

  // Connections: both ends name a component, every field is given, and the evidence resolves.
  const names = new Set((answer.components ?? []).map((c) => c.name));
  for (const k of answer.connections ?? []) {
    const connection = `${k.from} → ${k.to}: ${k.carries}`;
    for (const end of ["from", "to"]) {
      if (!names.has(k[end])) bad.push({ connection, kind: `${end} names no component`, cite: k[end] ?? null });
    }
    for (const field of ["carries", "type"]) {
      if (!k[field]) bad.push({ connection, kind: `no ${field}`, cite: null });
    }
    if (!CONNECTION_KINDS.includes(k.kind)) bad.push({ connection, kind: "kind", cite: k.kind ?? null });
    if ((k.evidence ?? []).length === 0) bad.push({ connection, kind: "no citation", cite: null });
    for (const s of k.evidence ?? []) {
      if (!facts.symbols.has(s)) bad.push({ connection, kind: "symbol", cite: s });
    }
  }

  for (const t of answer.unlinkedTests ?? []) {
    for (const f of resolveTest(facts, t)) linked.add(`${f.file}\u0000${f.test}`);
  }
  const unassigned = new Set((answer.unassigned ?? []).map((u) => u.file));

  return {
    components: (answer.components ?? []).length,
    behaviours,
    inputs: portCount.inputs,
    outputs: portCount.outputs,
    connections: (answer.connections ?? []).length,
    componentsWithoutInputs: withoutPorts.inputs,
    componentsWithoutOutputs: withoutPorts.outputs,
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
