// Scores a filled hand-check sheet (the format sample.ts writes), reading it line by line:
// a `### ` heading starts a behaviour, `- [x] right|wrong|invented|real gap` marks a verdict,
// and everything after `Notes:` up to the next heading is the note. Lines inside code fences are skipped.
export const TARGET = 0.9;

export interface SheetBehaviour {
  id: string;
  verdicts: ("right" | "wrong" | "invented")[];
  /** Has a `real gap` box, which only unverified behaviours get. */
  unverified: boolean;
  realGap: boolean;
  note: string;
}

export interface ParsedSheet {
  header: Record<string, string>;
  behaviours: SheetBehaviour[];
}

export function parseSheet(text: string): ParsedSheet {
  const header: Record<string, string> = {};
  const behaviours: SheetBehaviour[] = [];
  let cur: SheetBehaviour | undefined;
  let fence: string | undefined;
  let inNotes = false;
  const noteLines: string[] = [];
  const finish = () => {
    if (cur) cur.note = noteLines.join(" ").replace(/\s+/g, " ").trim();
    noteLines.length = 0;
    inNotes = false;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (fence) {
      if (new RegExp(`^${fence[0]}{${fence.length},}$`).test(line.trim())) fence = undefined;
      continue;
    }
    const f = /^\s*(`{3,}|~{3,})/.exec(line);
    if (f) {
      fence = f[1]!;
      continue;
    }
    const h = /^### (.+)$/.exec(line);
    if (h) {
      finish();
      cur = { id: h[1]!.trim(), verdicts: [], unverified: false, realGap: false, note: "" };
      behaviours.push(cur);
      continue;
    }
    if (!cur) {
      const m = /^- ([\w. ]+?): (.*)$/.exec(line);
      if (m) header[m[1]!] = m[2]!.trim();
      continue;
    }
    const box = /^- \[( |x|X)\] (right|wrong|invented|real gap)\s*$/.exec(line);
    if (box && !inNotes) {
      const on = box[1] !== " ";
      const what = box[2]!;
      if (what === "real gap") {
        cur.unverified = true;
        cur.realGap = on;
      } else if (on) cur.verdicts.push(what as "right" | "wrong" | "invented");
      continue;
    }
    const n = /^Notes:\s*(.*)$/.exec(line);
    if (n && !inNotes) {
      inNotes = true;
      if (n[1]) noteLines.push(n[1]);
      continue;
    }
    if (inNotes && line.trim()) noteLines.push(line.trim());
  }
  finish();
  return { header, behaviours };
}

export interface Score {
  repo: string;
  commit: string;
  seed: string;
  mapHash: string;
  checked: number;
  right: number;
  wrong: { id: string; note: string }[];
  invented: { id: string; note: string }[];
  /** Whole percent, rounded. */
  percent: number;
  met: boolean;
  unverified: number;
  realGaps: { id: string; note: string }[];
}

/** Behaviours with no verdict or more than one, each with what is wrong. */
export function badRows(p: ParsedSheet): { id: string; problem: string }[] {
  return p.behaviours.flatMap((b) =>
    b.verdicts.length === 1 ? [] : [{ id: b.id, problem: b.verdicts.length === 0 ? "not marked" : `marked ${b.verdicts.length} times (${b.verdicts.join(", ")})` }],
  );
}

export function scoreSheet(p: ParsedSheet): Score {
  const list = (v: string) => p.behaviours.filter((b) => b.verdicts[0] === v).map((b) => ({ id: b.id, note: b.note }));
  const right = list("right").length;
  const checked = p.behaviours.length;
  return {
    repo: p.header["repo"] ?? "",
    commit: p.header["commit"] ?? "",
    seed: p.header["seed"] ?? "",
    mapHash: p.header["map.yaml sha256"] ?? "",
    checked,
    right,
    wrong: list("wrong"),
    invented: list("invented"),
    percent: Math.round((right / checked) * 100),
    met: right * 10 >= checked * 9,
    unverified: p.behaviours.filter((b) => b.unverified).length,
    realGaps: p.behaviours.filter((b) => b.realGap).map((b) => ({ id: b.id, note: b.note })),
  };
}

export function formatScore(s: Score): string {
  const name = s.repo.split(/[\\/]/).filter(Boolean).pop() ?? s.repo;
  const lines = [
    `${name} @ ${s.commit.slice(0, 7)}, seed ${s.seed}: ${s.checked} checked, ${s.right} right (${s.percent}%), ${s.wrong.length} wrong, ${s.invented.length} invented. Target 9 in 10: ${s.met ? "met" : "not met"}.`,
  ];
  const list = (title: string, items: { id: string; note: string }[]) => {
    if (items.length === 0) return;
    lines.push("", `${title}:`);
    for (const i of items) lines.push(`- ${i.id}${i.note ? `: ${i.note}` : ""}`);
  };
  list("Wrong", s.wrong);
  list("Invented", s.invented);
  lines.push("", `Real gaps: ${s.realGaps.length} of ${s.unverified} unverified`);
  for (const i of s.realGaps) lines.push(`- ${i.id}${i.note ? `: ${i.note}` : ""}`);
  return lines.join("\n");
}
