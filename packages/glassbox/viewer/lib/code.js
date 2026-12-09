// Simple TypeScript colouring for the cited code, done in the page with no highlighting library:
// keywords, strings (and regex literals), numbers, comments and called names. It only colours; it
// never changes the text, so the lines read back are the lines /code gave.
// Plain browser JavaScript with no imports from outside viewer/, so the page and Vitest share it.

/** TypeScript and JavaScript keywords, and the built-in type names, coloured as keywords. */
export const KEYWORDS = new Set(
  (
    "abstract any as asserts async await bigint boolean break case catch class const constructor continue debugger declare " +
    "default delete do else enum export extends false finally for from function get if implements import in infer instanceof " +
    "interface is keyof let namespace never new null number object of private protected public readonly return satisfies set " +
    "static string super switch symbol this throw true try type typeof undefined unique unknown var void while with yield"
  ).split(" "),
);

/** Words after which a `/` starts a regex literal, not a division. */
const BEFORE_REGEX = new Set(["return", "typeof", "case", "do", "else", "in", "of", "new", "delete", "void", "throw", "yield", "await", "instanceof"]);

const RULES = /** @type {const} */ ([
  ["c", /\/\/[^\n]*/y],
  ["c", /\/\*[\s\S]*?(?:\*\/|$)/y],
  ["s", /"(?:[^"\\\n]|\\.)*"?/y],
  ["s", /'(?:[^'\\\n]|\\.)*'?/y],
  ["s", /`(?:[^`\\]|\\[\s\S])*`?/y],
]);
const REGEX = /\/(?![*/])(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/y;
const NUMBER = /(?:0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)n?(?![\w$])/y;
const WORD = /[A-Za-z_$][\w$]*/y;
const SPACE = /\s+/y;
const CALL = /\s*\(/y;

/** @typedef {{ c: "" | "k" | "s" | "c" | "m" | "f", t: string }} Token */

/**
 * The text as tokens, each with its colour class: `k` keyword, `s` string, `c` comment, `m` number,
 * `f` a called name, `""` plain. Joining every token's text gives `text` back.
 * @param {string} text
 * @returns {Token[]}
 */
export function tokenize(text) {
  /** @type {Token[]} */
  const out = [];
  const push = (/** @type {Token["c"]} */ c, /** @type {string} */ t) => {
    const last = out[out.length - 1];
    if (last && last.c === c && c === "") last.t += t;
    else out.push({ c, t });
  };
  const at = (/** @type {RegExp} */ re, /** @type {number} */ i) => {
    re.lastIndex = i;
    const m = re.exec(text);
    return m && m[0].length > 0 ? m[0] : undefined;
  };
  let regexOk = true;
  let i = 0;
  outer: while (i < text.length) {
    for (const [c, re] of RULES) {
      const m = at(re, i);
      if (m !== undefined) {
        push(c, m);
        i += m.length;
        if (c === "s") regexOk = false;
        continue outer;
      }
    }
    const space = at(SPACE, i);
    if (space !== undefined) {
      push("", space);
      i += space.length;
      continue;
    }
    if (regexOk && text[i] === "/") {
      const m = at(REGEX, i);
      if (m !== undefined) {
        push("s", m);
        i += m.length;
        regexOk = false;
        continue;
      }
    }
    const num = at(NUMBER, i);
    if (num !== undefined && !/[\w$]/.test(text[i - 1] ?? "")) {
      push("m", num);
      i += num.length;
      regexOk = false;
      continue;
    }
    const word = at(WORD, i);
    if (word !== undefined) {
      const keyword = KEYWORDS.has(word) && text[i - 1] !== ".";
      push(keyword ? "k" : at(CALL, i + word.length) !== undefined ? "f" : "", word);
      i += word.length;
      regexOk = keyword && BEFORE_REGEX.has(word);
      continue;
    }
    const ch = /** @type {string} */ (text[i]);
    push("", ch);
    i += 1;
    regexOk = !")]}".includes(ch);
  }
  return out;
}

/**
 * The text's lines, each a list of tokens (a comment or string over several lines is split at
 * each line end, keeping its colour).
 * @param {string} text
 * @returns {Token[][]}
 */
export function colourLines(text) {
  /** @type {Token[][]} */
  const lines = [[]];
  for (const token of tokenize(text)) {
    token.t.split("\n").forEach((part, n) => {
      if (n > 0) lines.push([]);
      if (part !== "") /** @type {Token[]} */ (lines[lines.length - 1]).push({ c: token.c, t: part });
    });
  }
  return lines;
}

/** How many lines a code block shows before "… n more lines". */
export const SHOWN_LINES = 12;

/** The words for a span of lines: `lines 47–72`, or `line 5` for one. */
export const lineSpan = (/** @type {number} */ start, /** @type {number} */ end) => (start === end ? `line ${start}` : `lines ${start}–${end}`);
