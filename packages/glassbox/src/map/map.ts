// The map file, .glassbox/map.yaml (docs/recommendation/map-file.md §2): its shape, and the text
// glassbox writes for it. The text is kept stable so that a pull request's diff of it stays small:
// keys in the §2 order, every list sorted, no times, and the same map always gives the same bytes.
import { readFileSync, writeFileSync } from "node:fs";
import { Ajv } from "ajv";
import type { ValidateFunction } from "ajv";
import { Document, isMap, isScalar, isSeq, parseDocument } from "yaml";
import type { Node as YamlNode } from "yaml";

/** An evidence ref, `<path>#<symbol>@<hash>` (map-file.md §2, Evidence links). */
export type EvidenceRef = string;

/** A test id, `<file>::<describe path> › <test name>[#<n>]`, or a group, `<file>::<describe path> › *`. */
export type TestRef = string;

export type BehaviourStatus = "verified" | "failing" | "skipped" | "unverified";
export type TestStatus = "passed" | "failed" | "skipped";
export type ConnectionKind = "call" | "http" | "event" | "queue" | "db";
export type GapKind = "unverified-behaviour" | "test-verifies-nothing-stated" | "uncovered-code" | "stale-evidence" | "open-question";

/** An input or an output of a component. */
export interface MapPort {
  id: string;
  name: string;
  /** The TypeScript type at the boundary. */
  type: string;
  evidence: EvidenceRef[];
}

export interface MapBehaviour {
  /** `<component-id>/<slug>`. */
  id: string;
  text: string;
  evidence: EvidenceRef[];
  verified_by: TestRef[];
  status: BehaviourStatus;
  /**
   * The refs in `evidence` the generator filled from the cited tests' coverage, rather than Claude
   * citing them. Not a key in the file: each is written with a `# from coverage` comment.
   */
  fromCoverage?: EvidenceRef[];
}

export interface MapComponent {
  id: string;
  name: string;
  summary: string;
  code: EvidenceRef[];
  inputs: MapPort[];
  outputs: MapPort[];
  behaviours: MapBehaviour[];
}

export interface MapConnection {
  /** `<from>--<to>--<slug>`. */
  id: string;
  from: string;
  to: string;
  carries: string;
  type: string;
  kind: ConnectionKind;
  evidence: EvidenceRef[];
}

export interface MapTest {
  id: TestRef;
  file: string;
  name: string;
  status: TestStatus;
  verifies: string[];
  covers: EvidenceRef[];
  /** `"per-class"` when `covers` are the whole class's: the coverage could not tell this test from its neighbours, so its links are weaker. */
  coverage?: "per-class";
}

export interface MapUnassigned {
  file: string;
  why: string;
}

export interface MapGap {
  kind: GapKind;
  /** A behaviour id, test id, evidence ref or file. Only an open question may leave it out. */
  ref?: string;
  note: string;
}

/** The whole of map.yaml. */
export interface GlassboxMap {
  glassbox: 1;
  repo: string;
  commit: string;
  generator: { crawler: string; model: string; prompt: string };
  components: MapComponent[];
  connections: MapConnection[];
  tests: MapTest[];
  unassigned: MapUnassigned[];
  gaps: MapGap[];
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byId = <T extends { id: string }>(list: readonly T[]): T[] => [...list].sort((a, b) => compare(a.id, b.id));
const sorted = (list: readonly string[]): string[] => [...list].sort(compare);

const port = (p: MapPort): MapPort => ({ id: p.id, name: p.name, type: p.type, evidence: sorted(p.evidence) });

/**
 * The map as the plain data the file holds: keys in the §2 order, lists of things with an id sorted
 * by id, ref lists sorted, unassigned files by path and gaps by kind, ref and note (all in code-unit
 * order). `fromCoverage` is left out: it is written as comments.
 */
export function orderedMap(map: GlassboxMap): GlassboxMap {
  return {
    glassbox: map.glassbox,
    repo: map.repo,
    commit: map.commit,
    generator: { crawler: map.generator.crawler, model: map.generator.model, prompt: map.generator.prompt },
    components: byId(map.components).map((c) => ({
      id: c.id,
      name: c.name,
      summary: c.summary,
      code: sorted(c.code),
      inputs: byId(c.inputs).map(port),
      outputs: byId(c.outputs).map(port),
      behaviours: byId(c.behaviours).map((b) => ({
        id: b.id,
        text: b.text,
        evidence: sorted(b.evidence),
        verified_by: sorted(b.verified_by),
        status: b.status,
      })),
    })),
    connections: byId(map.connections).map((c) => ({
      id: c.id,
      from: c.from,
      to: c.to,
      carries: c.carries,
      type: c.type,
      kind: c.kind,
      evidence: sorted(c.evidence),
    })),
    tests: byId(map.tests).map((t) => ({
      id: t.id,
      file: t.file,
      name: t.name,
      status: t.status,
      verifies: sorted(t.verifies),
      covers: sorted(t.covers),
      ...(t.coverage === undefined ? {} : { coverage: t.coverage }),
    })),
    unassigned: [...map.unassigned].sort((a, b) => compare(a.file, b.file)).map((u) => ({ file: u.file, why: u.why })),
    gaps: [...map.gaps]
      .sort((a, b) => compare(a.kind, b.kind) || compare(a.ref ?? "", b.ref ?? "") || compare(a.note, b.note))
      .map((g) => (g.ref === undefined ? { kind: g.kind, note: g.note } : { kind: g.kind, ref: g.ref, note: g.note })),
  };
}

const FROM_COVERAGE = "from coverage";

const items = (node: unknown): unknown[] => (isSeq(node) ? node.items : []);
const child = (node: unknown, key: string): unknown => (isMap(node) ? node.get(key, true) : undefined);

/** Each behaviour's evidence list in the document, with the behaviour's id. */
function behaviourEvidence(doc: Document): { id: unknown; evidence: unknown[] }[] {
  const out: { id: unknown; evidence: unknown[] }[] = [];
  for (const component of items(doc.get("components", true))) {
    for (const behaviour of items(child(component, "behaviours"))) {
      const id = child(behaviour, "id");
      out.push({ id: isScalar(id) ? id.value : undefined, evidence: items(child(behaviour, "evidence")) });
    }
  }
  return out;
}

/**
 * map.yaml's text for `map`: keys in the §2 order, lists sorted (see `orderedMap`), each ref a
 * behaviour's evidence got from coverage marked `# from coverage`, two-space indents, no line
 * folding, and `\n` line ends, so the same map gives the same bytes on every OS.
 */
export function mapText(map: GlassboxMap): string {
  const doc = new Document(orderedMap(map));
  const fromCoverage = new Map<string, Set<string>>();
  for (const c of map.components) for (const b of c.behaviours) fromCoverage.set(b.id, new Set(b.fromCoverage ?? []));
  for (const { id, evidence } of behaviourEvidence(doc)) {
    const marked = fromCoverage.get(String(id));
    for (const ref of evidence) if (isScalar(ref) && marked?.has(String(ref.value))) ref.comment = ` ${FROM_COVERAGE}`;
  }
  return doc.toString({ indent: 2, indentSeq: true, lineWidth: 0, minContentWidth: 0 });
}

/**
 * Reads map.yaml's text back into a map, with each behaviour's `fromCoverage` taken from its
 * `# from coverage` comments. It does not check the shape: `validateMap` does.
 */
export function parseMapText(text: string): GlassboxMap {
  const doc = parseDocument(text);
  if (doc.errors.length > 0) throw new Error(`map.yaml does not parse: ${doc.errors.map((e) => e.message).join("; ")}`);
  const map = doc.toJS() as GlassboxMap;
  const marked = new Map<string, string[]>();
  for (const { id, evidence } of behaviourEvidence(doc)) {
    const refs = evidence.filter((r) => isScalar(r) && (r as YamlNode).comment?.trim() === FROM_COVERAGE).map((r) => String((r as { value: unknown }).value));
    if (refs.length > 0) marked.set(String(id), refs);
  }
  for (const c of map.components ?? []) {
    for (const b of c.behaviours ?? []) {
      const refs = marked.get(b.id);
      if (refs) b.fromCoverage = refs;
    }
  }
  return map;
}

/** Where map.schema.json is: the top of the glassbox package, which publishes it. */
export const mapSchemaFile: URL = new URL("../../map.schema.json", import.meta.url);

let validator: ValidateFunction | undefined;

/**
 * Checks plain data (such as map.yaml parsed) against map.schema.json. Returns one line per
 * problem, `<where> <what>`, or none when it fits.
 */
export function validateMap(data: unknown): string[] {
  validator ??= new Ajv({ allErrors: true }).compile(JSON.parse(readFileSync(mapSchemaFile, "utf8")) as object);
  if (validator(data)) return [];
  return (validator.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message ?? "is not valid"}`);
}

/** Writes `map` to `file` as `mapText` gives it, after checking the text against map.schema.json. Throws when it doesn't fit. */
export function writeMap(file: string, map: GlassboxMap): string {
  const text = mapText(map);
  const problems = validateMap(parseDocument(text).toJS());
  if (problems.length > 0) throw new Error(`map does not fit map.schema.json:\n${problems.join("\n")}`);
  writeFileSync(file, text);
  return text;
}
