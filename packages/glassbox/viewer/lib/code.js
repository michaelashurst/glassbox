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

/** C# keywords (reserved and the contextual ones that read as keywords in declarations), coloured as keywords. */
export const CSHARP_KEYWORDS = new Set(
  (
    "abstract add and as async await base bool break byte case catch char checked class const continue decimal default delegate do " +
    "double dynamic else enum event explicit extern false file finally fixed float for foreach from get global goto if implicit in init " +
    "int interface internal is lock long nameof namespace new nint not nuint null object operator or out override params partial private " +
    "protected public readonly record ref remove required return sbyte scoped sealed select set short sizeof stackalloc static string " +
    "struct switch this throw true try typeof uint ulong unchecked unsafe ushort using value var virtual void volatile when where while with yield"
  ).split(" "),
);

const CS_NUMBER = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|(?:\d[\d_]*)?\.?\d[\d_]*(?:[eE][+-]?\d+)?)(?:[uUlL]{1,2}|[fFdDmM])?(?![\w])/y;
const CS_PREPROCESSOR = /#[ \t]*[a-z]+[^\n]*/y;

/**
 * Where the C# string literal starting at `i` ends (the index after its closing quote, or the end of the
 * text when it is never closed), or -1 when no string starts there. Handles "regular", @"verbatim" ("" is a
 * quote), $"interpolated" ({holes} may hold strings; {{ is a brace), $@"" and @$"", """raw""" strings, and 'c' chars.
 * @param {string} text
 * @param {number} i
 */
function csharpStringEnd(text, i) {
  const prefix = /^(?:\$+@?|@\$*|\$*@?)(?="|')/.exec(text.slice(i, i + 8));
  const p = prefix ? prefix[0] : "";
  const at = i + p.length;
  const q = text[at];
  if (q === "'" && p === "") {
    const m = /'(?:[^'\\\n]|\\.[^'\n]*)'?/y;
    m.lastIndex = at;
    const r = m.exec(text);
    return r ? at + r[0].length : -1;
  }
  if (q !== '"') return -1;
  const raw = /^"{3,}/.exec(text.slice(at, at + 64));
  if (raw) {
    const close = text.indexOf(raw[0], at + raw[0].length);
    return close < 0 ? text.length : close + raw[0].length;
  }
  const verbatim = p.includes("@");
  const interpolated = p.includes("$");
  let j = at + 1;
  let depth = 0;
  while (j < text.length) {
    const ch = text[j];
    if (depth === 0) {
      if (ch === '"') {
        if (verbatim && text[j + 1] === '"') {
          j += 2;
          continue;
        }
        return j + 1;
      }
      if (ch === "\\" && !verbatim) {
        j += 2;
        continue;
      }
      if (ch === "\n" && !verbatim && !interpolated) return j;
      if (interpolated && ch === "{") {
        if (text[j + 1] === "{") j += 2;
        else {
          depth = 1;
          j += 1;
        }
        continue;
      }
      j += 1;
    } else {
      if (ch === '"') {
        const inner = csharpStringEnd(text, j);
        j = inner < 0 ? j + 1 : inner;
        continue;
      }
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
      j += 1;
    }
  }
  return text.length;
}

/**
 * C# as tokens, with the same classes as `tokenize`.
 * @param {string} text
 * @returns {Token[]}
 */
export function tokenizeCsharp(text) {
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
  let lineStart = true;
  let i = 0;
  while (i < text.length) {
    const ch = /** @type {string} */ (text[i]);
    const comment = at(/\/\/[^\n]*/y, i) ?? at(/\/\*[\s\S]*?(?:\*\/|$)/y, i);
    if (comment !== undefined) {
      push("c", comment);
      i += comment.length;
      continue;
    }
    const space = at(SPACE, i);
    if (space !== undefined) {
      push("", space);
      if (space.includes("\n")) lineStart = true;
      i += space.length;
      continue;
    }
    if (ch === "#" && lineStart) {
      const pre = at(CS_PREPROCESSOR, i);
      if (pre !== undefined) {
        push("k", pre);
        i += pre.length;
        continue;
      }
    }
    lineStart = false;
    if (ch === '"' || ch === "'" || ch === "@" || ch === "$") {
      const end = csharpStringEnd(text, i);
      if (end > i) {
        push("s", text.slice(i, end));
        i = end;
        continue;
      }
    }
    const num = /\d/.test(ch) || (ch === "." && /\d/.test(text[i + 1] ?? "")) ? at(CS_NUMBER, i) : undefined;
    if (num !== undefined && !/[\w]/.test(text[i - 1] ?? "")) {
      push("m", num);
      i += num.length;
      continue;
    }
    const word = at(/@?[A-Za-z_][\w]*/y, i);
    if (word !== undefined) {
      const keyword = CSHARP_KEYWORDS.has(word) && text[i - 1] !== ".";
      push(keyword ? "k" : at(/\s*(?:<[\w.,\s?<>[\]]*>)?\(/y, i + word.length) !== undefined ? "f" : "", word);
      i += word.length;
      continue;
    }
    push("", ch);
    i += 1;
  }
  return out;
}

/** True when `path` is a C# file. */
export const isCsharp = (/** @type {string | undefined} */ path) => path !== undefined && /\.cs$/i.test(path);

/**
 * The text's lines, each a list of tokens (a comment or string over several lines is split at
 * each line end, keeping its colour). `path` picks the language: C# for `.cs`, else TypeScript.
 * @param {string} text
 * @param {string} [path]
 * @returns {Token[][]}
 */
export function colourLines(text, path) {
  /** @type {Token[][]} */
  const lines = [[]];
  for (const token of isCsharp(path) ? tokenizeCsharp(text) : tokenize(text)) {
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
