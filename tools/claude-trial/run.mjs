// The Claude trial: gives Claude the crawler's saved output plus ufo's source and test files,
// asks it for components, plain-words behaviours, each component's inputs and outputs, and the
// connections between components, all with citations, and saves the prompt, the raw answer, the
// token counts, cost and wall-clock time, a machine check of its citations, and claims.json: the
// answer with the model and prompt hash, for `glassbox map <repo> --claims <file>`.
//
//   pnpm run trial:claude                      render the prompt, call Claude, save everything
//   pnpm run trial:claude --prompt-only        render and save the prompt only (no call)
//
// It writes to docs/research/map-approach/claude-claims/ (--out <dir> names another folder, from
// the top of this repo). The first trial's run, which asked for no inputs, outputs or connections,
// is kept as it was in docs/research/map-approach/claude-trial/.
//
// Claude is called through the signed-in Claude Code CLI (`claude -p --output-format json`), so
// no API key is needed. Its JSON gives the tokens (`usage`), the cost (`total_cost_usd`) and the
// time (`duration_ms`) recorded in run.json.
//
// Options: --model <id> (default claude-opus-5-5), --max-tokens <n> (default 64000),
// --max-budget-usd <n> (default 5), --claude <command> (default `claude`; on Windows with an npm
// install of Claude Code, give `claude.cmd`).
//
// Needs ufo cloned at the trial's commit in .trial/ufo (see docs/research/map-approach/crawler-trial).
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { boundaryTypes } from "./boundary-types.mjs";
import { check, loadFacts, parseAnswer } from "./check.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const top = path.resolve(here, "..", "..");
const repo = path.join(top, ".trial", "ufo");
const crawlerDir = path.join(top, "docs/research/map-approach/crawler-trial");
const expectedCommit = "f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const out = path.resolve(top, flag("out", "docs/research/map-approach/claude-claims"));
const promptOnly = args.includes("--prompt-only");
const model = flag("model", "claude-opus-5-5");
// Inputs, outputs and connections make the answer longer than the first trial's 15,000 tokens.
const maxTokens = Number(flag("max-tokens", "64000"));
const budget = flag("max-budget-usd", "5");
const claudeCommand = flag("claude", "claude");
// Replaces Claude Code's own coding-agent system prompt, so the call is one map and nothing else.
const systemPrompt = "You map code repositories. Answer with the one JSON object asked for, and nothing else.";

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
const types = boundaryTypes(boundary);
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
const values = { repo: "https://github.com/unjs/ufo", commit, files, exports: exportsList, types, calls, tests, source, testSource };
const prompt = template.replace(/\{\{(\w+)\}\}/g, (_, k) => values[k]);

mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "prompt.md"), prompt);
const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
console.log(`prompt: ${prompt.length} characters, sha ${sha(prompt)}`);
if (promptOnly) process.exit(0);

// --- The call ---------------------------------------------------------------------------------
// One turn, no tools, run from an empty folder so no project files or CLAUDE.md are read in.
const claudeArgs = [
  "-p",
  "--output-format", "json",
  "--model", model,
  "--max-budget-usd", budget,
  "--tools", "",
  "--system-prompt", systemPrompt,
];
const scratch = mkdtempSync(path.join(tmpdir(), "claude-trial-"));
const startedAt = new Date().toISOString();
const t0 = performance.now();
const { code, stdout, stderr } = await new Promise((resolve, reject) => {
  const child = spawn(claudeCommand, claudeArgs, {
    cwd: scratch,
    env: { ...process.env, CLAUDE_CODE_MAX_OUTPUT_TOKENS: String(maxTokens) },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (d) => (stdout += d));
  child.stderr.on("data", (d) => (stderr += d));
  child.on("error", reject);
  child.on("close", (code) => resolve({ code, stdout, stderr }));
  child.stdin.end(prompt);
}).catch((e) => {
  console.error(`Could not start \`${claudeCommand}\` (${e.message}). Is Claude Code installed and signed in? Use --claude <command> to name it.`);
  process.exit(1);
});
const wallMs = Math.round(performance.now() - t0);
rmSync(scratch, { recursive: true, force: true });

let body;
try {
  body = JSON.parse(stdout);
} catch {
  console.error(`claude exited ${code} without JSON.\nstdout: ${stdout.slice(0, 2000)}\nstderr: ${stderr.slice(0, 2000)}`);
  process.exit(1);
}
// The sign-in's expiry says nothing about the trial, so it is not saved.
const { credential_expires_at: _expiry, ...saved } = body;
writeFileSync(path.join(out, "response.json"), JSON.stringify(saved, null, 2) + "\n");
if (body.is_error || body.subtype !== "success") {
  console.error(`claude did not finish the answer (${body.subtype}): ${String(body.result ?? "").slice(0, 2000)}`);
  process.exit(1);
}
const answer = body.result;
writeFileSync(path.join(out, "output.raw.md"), answer);

// --- The record -------------------------------------------------------------------------------
const record = {
  target: { repo: "https://github.com/unjs/ufo", commit },
  via: "claude -p (Claude Code CLI, signed in)",
  claudeArgs: claudeArgs.map((a) => (a === systemPrompt ? "<systemPrompt>" : a)),
  systemPrompt,
  modelAsked: model,
  models: Object.keys(body.modelUsage ?? {}),
  maxTokens,
  maxBudgetUsd: Number(budget),
  numTurns: body.num_turns,
  startedAt,
  durationMs: body.duration_ms,
  durationApiMs: body.duration_api_ms,
  wallMs,
  usage: body.usage,
  modelUsage: body.modelUsage,
  totalCostUsd: body.total_cost_usd,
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
// The claims file for `glassbox map --claims`: the answer, with what made it for map.yaml's header.
const claims = { generator: { model: record.models[0] ?? model, prompt: record.promptSha }, ...parsed };
writeFileSync(path.join(out, "claims.json"), JSON.stringify(claims, null, 2) + "\n");
const result = check(loadFacts(crawlerDir), parsed);
writeFileSync(path.join(out, "citation-check.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
