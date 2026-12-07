// The Claude trial: gives Claude the crawler's saved output plus ufo's source and test files,
// asks it for components and plain-words behaviours with citations, and saves the prompt, the
// raw answer, the token counts, cost and wall-clock time, and a machine check of its citations.
//
//   pnpm run trial:claude                      render the prompt, call Claude, save everything
//   pnpm run trial:claude --prompt-only        render and save the prompt only (no API call)
//
// Options: --model <id> (default claude-opus-5-5), --max-tokens <n> (default 32000),
// --price-in <USD per million input tokens>, --price-out <USD per million output tokens>.
// Prices are given by whoever runs it, from Anthropic's published price list on that day, so
// the cost recorded says which prices it used. The API key is read from ANTHROPIC_API_KEY in
// the environment; it is never written anywhere.
//
// Needs ufo cloned at the trial's commit in .trial/ufo (see docs/research/map-approach/crawler-trial).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { check, loadFacts, parseAnswer } from "./check.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const top = path.resolve(here, "..", "..");
const repo = path.join(top, ".trial", "ufo");
const crawlerDir = path.join(top, "docs/research/map-approach/crawler-trial");
const out = path.join(top, "docs/research/map-approach/claude-trial");
const expectedCommit = "f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const promptOnly = args.includes("--prompt-only");
const model = flag("model", "claude-opus-5-5");
const maxTokens = Number(flag("max-tokens", "32000"));
const priceIn = flag("price-in") === undefined ? null : Number(flag("price-in"));
const priceOut = flag("price-out") === undefined ? null : Number(flag("price-out"));

if (!existsSync(path.join(repo, ".git"))) {
  console.error(`No ufo clone in .trial/ufo. Clone https://github.com/unjs/ufo there and check out ${expectedCommit}.`);
  process.exit(1);
}
const gitDir = path.join(repo, ".git");
const head = readFileSync(path.join(gitDir, "HEAD"), "utf8").trim();
const commit = head.startsWith("ref: ")
  ? readFileSync(path.join(gitDir, ...head.slice(5).split("/")), "utf8").trim()
  : head;
if (commit !== expectedCommit) {
  console.error(`.trial/ufo is at ${commit}; the crawler output is for ${expectedCommit}. Check that commit out first.`);
  process.exit(1);
}

// --- The prompt -------------------------------------------------------------------------------
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const json = (name) => JSON.parse(read(path.join(crawlerDir, name)));
const modules = json("modules.json");
const boundary = json("boundary.json");
const graph = json("call-graph.json");
const links = json("test-links.json");

const sourceFiles = modules.files.filter((f) => f.file.startsWith("src/"));
const files = sourceFiles.map((f) => `- ${f.file} (${f.lines} lines)`).join("\n");
const exportsList = boundary.exports.map((e) => `- ${e.name} (${e.kind}) at ${e.declaredAt}`).join("\n");
const calls = graph.edges
  .filter((e) => e.to.startsWith("src/"))
  .map((e) => `- ${e.from} → ${e.to} at ${e.at}`)
  .join("\n");

const byFile = new Map();
for (const t of links.tests) {
  const line = `- [${t.status}] ${t.test} — ${t.ran.map((r) => r.key).join(", ") || "(no named declaration)"}`;
  byFile.set(t.file, [...(byFile.get(t.file) ?? []), line]);
}
const tests = [...byFile].map(([file, lines]) => `### ${file}\n\n${lines.join("\n")}`).join("\n\n");

const fence = (file, text) => `## ${file}\n\n\`\`\`ts\n${text.trimEnd()}\n\`\`\``;
const source = sourceFiles.map((f) => fence(f.file, read(path.join(repo, f.file)))).join("\n\n");
const testDir = path.join(repo, "test");
const testSource = readdirSync(testDir)
  .filter((n) => /\.test(-d)?\.ts$/.test(n))
  .sort()
  .map((n) => fence(`test/${n}`, read(path.join(testDir, n))))
  .join("\n\n");

const template = read(path.join(here, "prompt.md"));
const values = { repo: "https://github.com/unjs/ufo", commit, files, exports: exportsList, calls, tests, source, testSource };
const prompt = template.replace(/\{\{(\w+)\}\}/g, (_, k) => values[k]);

mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "prompt.md"), prompt);
const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
console.log(`prompt: ${prompt.length} characters, sha ${sha(prompt)}`);
if (promptOnly) process.exit(0);

// --- The call ---------------------------------------------------------------------------------
const key = process.env.ANTHROPIC_API_KEY;
if (!key) {
  console.error("Set ANTHROPIC_API_KEY in the environment to call Claude (or use --prompt-only).");
  process.exit(1);
}
const startedAt = new Date().toISOString();
const t0 = performance.now();
const res = await fetch("https://api.anthropic.com/v1/messages", {
  method: "POST",
  headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
  body: JSON.stringify({ model, max_tokens: maxTokens, messages: [{ role: "user", content: prompt }] }),
});
const body = await res.json();
const wallMs = Math.round(performance.now() - t0);
if (!res.ok) {
  console.error(`Claude API answered ${res.status}: ${JSON.stringify(body.error ?? body)}`);
  process.exit(1);
}
const answer = body.content.filter((c) => c.type === "text").map((c) => c.text).join("");
writeFileSync(path.join(out, "output.raw.md"), answer);
writeFileSync(path.join(out, "response.json"), JSON.stringify(body, null, 2) + "\n");

// --- The record -------------------------------------------------------------------------------
const usage = body.usage;
const cost =
  priceIn === null || priceOut === null
    ? null
    : {
        usd: Number(((usage.input_tokens * priceIn + usage.output_tokens * priceOut) / 1e6).toFixed(4)),
        usdPerMillionInput: priceIn,
        usdPerMillionOutput: priceOut,
      };
const record = {
  target: { repo: "https://github.com/unjs/ufo", commit },
  model: body.model,
  modelAsked: model,
  maxTokens,
  stopReason: body.stop_reason,
  startedAt,
  wallMs,
  usage,
  cost,
  promptSha: sha(prompt),
  answerSha: sha(answer),
  node: process.version,
};
writeFileSync(path.join(out, "run.json"), JSON.stringify(record, null, 2) + "\n");
console.log(JSON.stringify(record, null, 2));

let parsed;
try {
  parsed = parseAnswer(answer);
} catch (e) {
  console.error(`The answer is not the JSON asked for (${e.message}); it is saved in output.raw.md.`);
  process.exit(1);
}
writeFileSync(path.join(out, "output.json"), JSON.stringify(parsed, null, 2) + "\n");
const result = check(loadFacts(crawlerDir), parsed);
writeFileSync(path.join(out, "citation-check.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
