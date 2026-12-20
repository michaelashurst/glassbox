// The claims file: Claude's meaning for the map (components, behaviours, unassigned files, gaps),
// in the shape the Claude trial's output.json has (docs/research/map-approach/claude-trial/), plus
// optional ids, inputs, outputs, connections and generator. This reads it and holds every code
// citation in it to the crawler's facts (docs/recommendation/map-file.md §2, rules 1 to 3): each
// `file#symbol` becomes its facts ref with `@hash`, a file `path#*@hash`; a citation that names
// nothing in facts.json is dropped and logged, one whose hash no longer matches is kept with a
// stale-evidence gap, and a component with no code left is dropped. Test citations are carried
// through as they are: verify.ts holds them to coverage.
import { readFileSync } from "node:fs";
import type { Facts } from "../crawl.ts";
import type { ConnectionKind, EvidenceRef, MapConnection, MapGap, MapPort, MapUnassigned } from "./map.ts";

/** A test cited in the claims: one test by its full name, or a whole `describe` group. */
export interface TestCite {
  file: string;
  test?: string;
  group?: string;
}

/** An input or an output, as Claude words it. */
export interface ClaimPort {
  id?: string;
  name: string;
  type: string;
  evidence: string[];
}

export interface ClaimBehaviour {
  id?: string;
  text: string;
  /** The status Claude gave. The generator works out the map's own from the tests. */
  status: string;
  tests: TestCite[];
  /** `file#symbol`s (optionally `@hash`), or files. */
  code: string[];
}

export interface ClaimComponent {
  id?: string;
  name: string;
  purpose: string;
  files: string[];
  symbols: string[];
  behaviours: ClaimBehaviour[];
  inputs?: ClaimPort[];
  outputs?: ClaimPort[];
}

export interface ClaimConnection {
  id?: string;
  /** A component, by id or by name. */
  from: string;
  to: string;
  carries: string;
  type: string;
  kind: ConnectionKind;
  evidence: string[];
}

/** The claims file: the trial's output.json, plus the optional parts. */
export interface Claims {
  components: ClaimComponent[];
  unassigned: MapUnassigned[];
  unlinkedTests: TestCite[];
  /** Open questions, in plain words. */
  gaps: string[];
  connections?: ClaimConnection[];
  generator?: { model?: string; prompt?: string };
}

/** The claims file is not the shape `parseClaims` reads: one line per problem. */
export class ClaimsError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`the claims file is not valid:\n${problems.join("\n")}`);
    this.name = "ClaimsError";
    this.problems = problems;
  }
}

const KINDS: readonly string[] = ["call", "http", "event", "queue", "db"];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Checks the shape of plain data, collecting `<where> <what>` problems. */
class Shape {
  readonly problems: string[] = [];
  str(o: Obj, key: string, at: string, optional = false): string {
    const v = o[key];
    if (typeof v === "string") return v;
    if (!(optional && v === undefined)) this.problems.push(`${at}/${key} must be a string`);
    return "";
  }
  list(o: Obj, key: string, at: string, optional = true): unknown[] {
    const v = o[key];
    if (Array.isArray(v)) return v;
    if (!(optional && v === undefined)) this.problems.push(`${at}/${key} must be a list`);
    return [];
  }
  strings(o: Obj, key: string, at: string): string[] {
    return this.list(o, key, at).filter((s, i) => typeof s === "string" || (this.problems.push(`${at}/${key}/${i} must be a string`), false)) as string[];
  }
  objects(o: Obj, key: string, at: string, optional = true): [Obj, string][] {
    const out: [Obj, string][] = [];
    this.list(o, key, at, optional).forEach((v, i) => {
      if (isObj(v)) out.push([v, `${at}/${key}/${i}`]);
      else this.problems.push(`${at}/${key}/${i} must be an object`);
    });
    return out;
  }
  id(o: Obj, at: string): { id?: string } {
    return o.id === undefined ? {} : { id: this.str(o, "id", at) };
  }
  test(o: Obj, at: string): TestCite {
    const cite: TestCite = { file: this.str(o, "file", at) };
    if (o.test !== undefined) cite.test = this.str(o, "test", at);
    if (o.group !== undefined) cite.group = this.str(o, "group", at);
    if ((cite.test === undefined) === (cite.group === undefined)) this.problems.push(`${at} must have one of test or group`);
    return cite;
  }
  port(o: Obj, at: string): ClaimPort {
    return { ...this.id(o, at), name: this.str(o, "name", at), type: this.str(o, "type", at), evidence: this.strings(o, "evidence", at) };
  }
}

/**
 * Reads plain data (the claims file parsed) as claims. Lists the trial's output.json leaves out are
 * read as empty, and keys it doesn't know are ignored. Throws a `ClaimsError` listing every problem.
 */
export function parseClaims(data: unknown): Claims {
  const s = new Shape();
  if (!isObj(data)) throw new ClaimsError(["/ must be an object"]);
  const components = s.objects(data, "components", "", false).map(([c, at]): ClaimComponent => {
    const component: ClaimComponent = {
      ...s.id(c, at),
      name: s.str(c, "name", at),
      purpose: s.str(c, "purpose", at),
      files: s.strings(c, "files", at),
      symbols: s.strings(c, "symbols", at),
      behaviours: s.objects(c, "behaviours", at).map(([b, bat]) => ({
        ...s.id(b, bat),
        text: s.str(b, "text", bat),
        status: s.str(b, "status", bat, true),
        tests: s.objects(b, "tests", bat).map(([t, tat]) => s.test(t, tat)),
        code: s.strings(b, "code", bat),
      })),
    };
    if (c.inputs !== undefined) component.inputs = s.objects(c, "inputs", at).map(([p, pat]) => s.port(p, pat));
    if (c.outputs !== undefined) component.outputs = s.objects(c, "outputs", at).map(([p, pat]) => s.port(p, pat));
    return component;
  });
  const claims: Claims = {
    components,
    unassigned: s.objects(data, "unassigned", "").map(([u, at]) => ({ file: s.str(u, "file", at), why: s.str(u, "why", at) })),
    unlinkedTests: s.objects(data, "unlinkedTests", "").map(([t, at]) => s.test(t, at)),
    gaps: s.strings(data, "gaps", ""),
  };
  if (data.connections !== undefined) {
    claims.connections = s.objects(data, "connections", "").map(([c, at]) => {
      const kind = s.str(c, "kind", at);
      if (!KINDS.includes(kind)) s.problems.push(`${at}/kind must be one of ${KINDS.join(", ")}`);
      return {
        ...s.id(c, at),
        from: s.str(c, "from", at),
        to: s.str(c, "to", at),
        carries: s.str(c, "carries", at),
        type: s.str(c, "type", at),
        kind: kind as ConnectionKind,
        evidence: s.strings(c, "evidence", at),
      };
    });
  }
  if (data.generator !== undefined) {
    if (!isObj(data.generator)) s.problems.push("/generator must be an object");
    else {
      const g = data.generator;
      claims.generator = {};
      if (g.model !== undefined) claims.generator.model = s.str(g, "model", "/generator");
      if (g.prompt !== undefined) claims.generator.prompt = s.str(g, "prompt", "/generator");
    }
  }
  if (s.problems.length > 0) throw new ClaimsError(s.problems);
  return claims;
}

/** Reads the claims file at `file` (JSON). Throws a `ClaimsError` when it doesn't parse or doesn't fit. */
export function readClaims(file: string): Claims {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new ClaimsError([`${file} is not JSON: ${(e as Error).message}`]);
  }
  return parseClaims(data);
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MAX = 48;

/** A slug of `text`: lowercase ASCII words joined by `-`, cut at a word end to at most 48 characters. */
export function slug(text: string): string {
  const words = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  let out = "";
  for (const w of words) {
    const next = out ? `${out}-${w}` : w;
    if (next.length > SLUG_MAX) break;
    out = next;
  }
  return out || (words[0] ?? "item").slice(0, SLUG_MAX);
}

/** A given id as is when it is a slug, else a slug of it; undefined when none was given. */
const givenSlug = (given: string | undefined): string | undefined => (given === undefined || given === "" ? undefined : SLUG.test(given) ? given : slug(given));

/**
 * One id for each of `wanted`, in order: the id it was given, else its `base`. Given ids are placed
 * first, so a made-up id never takes one; a clash takes `-2`, `-3` and so on.
 */
function uniqueIds(wanted: { given?: string; base: string }[]): string[] {
  const taken = new Set<string>();
  const place = (base: string): string => {
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    return id;
  };
  const ids = new Array<string>(wanted.length);
  wanted.forEach((w, i) => {
    if (w.given !== undefined) ids[i] = place(w.given);
  });
  wanted.forEach((w, i) => {
    ids[i] ??= place(w.base);
  });
  return ids;
}

/** One line of what resolving the claims dropped or kept, with the §2 rule it is about. */
export interface ClaimsLogEntry {
  /**
   * The rule in map-file.md §2: 1, a ref must resolve to a real symbol with a matching hash; 2, a
   * component needs code and a behaviour, input, output or connection evidence; 3, a connection
   * must name kept components and a test ref must name a test that ran. `coverage`: a test link is
   * kept only if the test's coverage touches the behaviour's evidence (§2, Behaviour status). 5,
   * every non-test source file is in exactly one component's code or in `unassigned`.
   */
  rule: 1 | 2 | 3 | 5 | "coverage";
  /** `added`: a file the claims left out, put in `unassigned`. */
  action: "dropped" | "kept" | "added";
  /** What was dropped, kept or added: one citation, test link or unassigned file, or the whole component, behaviour, input, output or connection. */
  what: "ref" | "test" | "file" | "component" | "behaviour" | "input" | "output" | "connection";
  /** The id of the component, behaviour, input, output or connection it sits in or is; `unassigned` for a file. */
  at: string;
  /** The citation or test ref, as the claims wrote it. */
  ref?: string;
  note: string;
}

/** A behaviour with its code citations resolved. Its tests and status are still Claude's. */
export interface ResolvedBehaviour {
  /** `<component-id>/<slug>`. */
  id: string;
  text: string;
  /** Resolved refs, in the order first cited. May be empty: the generator can fill it from coverage. */
  evidence: EvidenceRef[];
  tests: TestCite[];
  /** The status Claude gave. */
  claimedStatus: string;
}

export interface ResolvedComponent {
  id: string;
  name: string;
  summary: string;
  /** Its files (`path#*@hash`) and then its symbols, in the order cited. Never empty. */
  code: EvidenceRef[];
  inputs: MapPort[];
  outputs: MapPort[];
  behaviours: ResolvedBehaviour[];
}

/** The claims, every code citation held to the facts. */
export interface ResolvedClaims {
  generator: { model?: string; prompt?: string };
  components: ResolvedComponent[];
  connections: MapConnection[];
  unassigned: MapUnassigned[];
  unlinkedTests: TestCite[];
  /** A `stale-evidence` gap for each ref cited with a hash the code no longer has, and the claims' gaps as `open-question`s. */
  gaps: MapGap[];
  log: ClaimsLogEntry[];
}

const HASHED = /^(.*)@([0-9a-f]{6})$/;

/** Every ref facts.json holds, by its key (`path#symbol` or `path#*`). */
export function refsByKey(facts: Facts): Map<string, string> {
  const refs = new Map<string, string>();
  const add = (ref: string | null): void => {
    const m = ref === null ? null : HASHED.exec(ref);
    if (m) refs.set(m[1]!, ref!);
  };
  for (const m of facts.modules) {
    add(m.ref);
    for (const e of m.exports) add(e.ref);
  }
  for (const d of facts.declarations) add(d.ref);
  for (const e of facts.boundary.exports) add(e.ref);
  return refs;
}

type Resolution = { ref: string; stale?: { now: string } } | { refs: string[] } | { unresolved: string };

/** Resolves one citation: `path#symbol`, `path#symbol@hash`, `path#*`, or a bare path for the whole file. */
function resolver(facts: Facts): (cite: string) => Resolution {
  const refs = refsByKey(facts);
  const files = new Set(facts.modules.map((m) => m.file));
  const csharp = facts.language === "csharp";
  return (cite) => {
    const hashed = HASHED.exec(cite);
    const written = hashed ? hashed[1]! : cite;
    const key = written.includes("#") ? written : `${written}#*`;
    const now = refs.get(key);
    if (now === undefined && csharp && written.includes("#")) {
      // C# lists methods only, and an overload by its parameter types. A bare method name stands for all
      // its overloads (`Calc.Run` for `Calc.Run(int)`), a type name for the members it has code for.
      const found = [...refs].filter(([k]) => k.startsWith(`${key}(`) || k.startsWith(`${key}.`)).map(([, r]) => r);
      if (found.length > 0) return { refs: found };
      // A type with no method bodies (only auto-properties, as an entity) has no declaration: a bare type
      // name in a file facts.json knows stands for the file's code.
      const file = key.slice(0, key.indexOf("#"));
      const type = key.slice(file.length + 1);
      const whole = refs.get(`${file}#*`);
      if (whole !== undefined && /^[A-Z]\w*$/.test(type)) return { ref: whole };
    }
    if (now === undefined) {
      const file = key.slice(0, key.indexOf("#"));
      return { unresolved: files.has(file) ? `${file} has no symbol ${key.slice(file.length + 1)} in facts.json` : `${file} is not a source file in facts.json` };
    }
    if (hashed && now !== `${key}@${hashed[2]}`) return { ref: `${key}@${hashed[2]}`, stale: { now } };
    return { ref: now };
  };
}

/**
 * Holds the claims to the facts: gives components and behaviours slug ids (`-2`, `-3` on clashes),
 * resolves every cited `file#symbol` and file to its facts ref with `@hash`, drops and logs what
 * doesn't resolve (rule 1), keeps a ref whose hash no longer matches with a `stale-evidence` gap,
 * and drops and logs a component with no code, or an input, output or connection with no evidence
 * (rule 2), and a connection to a component that isn't kept (rule 3).
 */
export function resolveClaims(claims: Claims, facts: Facts): ResolvedClaims {
  const resolve = resolver(facts);
  const log: ClaimsLogEntry[] = [];
  const stale = new Map<string, string>();

  /** The resolved refs of `cites`, each once, logging the ones dropped and the stale ones kept. */
  const refsOf = (cites: readonly string[], at: string): string[] => {
    const out: string[] = [];
    for (const cite of cites) {
      const r = resolve(cite);
      if ("unresolved" in r) {
        log.push({ rule: 1, action: "dropped", what: "ref", at, ref: cite, note: r.unresolved });
        continue;
      }
      if ("refs" in r) {
        for (const x of r.refs) if (!out.includes(x)) out.push(x);
        continue;
      }
      if (r.stale) {
        log.push({ rule: 1, action: "kept", what: "ref", at, ref: cite, note: `the code has changed since it was cited: it is ${r.stale.now} now` });
        stale.set(r.ref, r.stale.now);
      }
      if (!out.includes(r.ref)) out.push(r.ref);
    }
    return out;
  };

  const ports = (list: readonly ClaimPort[] | undefined, componentId: string, what: "input" | "output"): MapPort[] => {
    const items = list ?? [];
    const ids = uniqueIds(items.map((p) => ({ given: givenSlug(p.id), base: slug(p.name) })));
    const out: MapPort[] = [];
    items.forEach((p, i) => {
      const at = `${componentId}/${what}s/${ids[i]}`;
      const evidence = refsOf(p.evidence, at);
      if (evidence.length === 0) log.push({ rule: 2, action: "dropped", what, at, note: `${what} "${p.name}" has no evidence that resolves` });
      else out.push({ id: ids[i]!, name: p.name, type: p.type, evidence });
    });
    return out;
  };

  const componentIds = uniqueIds(claims.components.map((c) => ({ given: givenSlug(c.id), base: slug(c.name) })));
  const components: ResolvedComponent[] = [];
  const byName = new Map<string, string>();
  claims.components.forEach((c, i) => {
    const id = componentIds[i]!;
    const code = refsOf([...c.files, ...c.symbols], id);
    if (code.length === 0) {
      const n = c.behaviours.length;
      log.push({ rule: 2, action: "dropped", what: "component", at: id, note: `"${c.name}" cites no code that resolves; dropped with its ${n} behaviour${n === 1 ? "" : "s"}` });
      return;
    }
    const behaviourIds = uniqueIds(c.behaviours.map((b) => ({ given: givenSlug(b.id?.slice(b.id.lastIndexOf("/") + 1)), base: slug(b.text) })));
    components.push({
      id,
      name: c.name,
      summary: c.purpose,
      code,
      inputs: ports(c.inputs, id, "input"),
      outputs: ports(c.outputs, id, "output"),
      behaviours: c.behaviours.map((b, j) => {
        const bid = `${id}/${behaviourIds[j]}`;
        return { id: bid, text: b.text, evidence: refsOf(b.code, bid), tests: b.tests.map((t) => ({ ...t })), claimedStatus: b.status };
      }),
    });
    if (!byName.has(c.name)) byName.set(c.name, id);
  });

  const kept = new Set(components.map((c) => c.id));
  const componentOf = (name: string): string | undefined => (kept.has(name) ? name : byName.get(name));
  const wanted = (claims.connections ?? []).map((c) => {
    const from = componentOf(c.from);
    const to = componentOf(c.to);
    return { c, from, to, given: c.id === "" ? undefined : c.id, base: `${from ?? slug(c.from)}--${to ?? slug(c.to)}--${slug(c.carries)}` };
  });
  const connectionIds = uniqueIds(wanted);
  const connections: MapConnection[] = [];
  wanted.forEach(({ c, from, to }, i) => {
    const at = connectionIds[i]!;
    if (from === undefined || to === undefined) {
      const missing = [from === undefined ? c.from : undefined, to === undefined ? c.to : undefined].filter((x) => x !== undefined);
      log.push({ rule: 3, action: "dropped", what: "connection", at, note: `names no kept component: ${missing.map((m) => `"${m}"`).join(", ")}` });
      return;
    }
    const evidence = refsOf(c.evidence, at);
    if (evidence.length === 0) log.push({ rule: 2, action: "dropped", what: "connection", at, note: "has no evidence that resolves" });
    else connections.push({ id: at, from, to, carries: c.carries, type: c.type, kind: c.kind, evidence });
  });

  const gaps: MapGap[] = [
    ...[...stale].map(([ref, now]): MapGap => ({ kind: "stale-evidence", ref, note: `The code has changed since this was cited: it is ${now} now.` })),
    ...claims.gaps.map((note): MapGap => ({ kind: "open-question", note })),
  ];

  return {
    generator: { ...claims.generator },
    components,
    connections,
    unassigned: claims.unassigned.map((u) => ({ file: u.file, why: u.why })),
    unlinkedTests: claims.unlinkedTests.map((t) => ({ ...t })),
    gaps,
    log,
  };
}
