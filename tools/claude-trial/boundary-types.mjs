// The boundary types the prompt shows Claude: one line per signature, member or type of every
// public export in the crawler's boundary.json, each led by the `file#symbol` to cite it by.
// These are the only types an input, output or connection may give (tools/claude-trial/prompt.md).

const oneLine = (text) => text.replace(/\s+/g, " ").trim();

/** `name?: type = default`, as a parameter reads in TypeScript. */
function param(p) {
  const optional = p.optional && p.default === null && !p.rest ? "?" : "";
  const fallback = p.default === null ? "" : ` = ${oneLine(p.default)}`;
  return `${p.rest ? "..." : ""}${p.name}${optional}: ${oneLine(p.type)}${fallback}`;
}

/** `<T>(a: string) => string`, from one signature the crawler read. */
function signature(s, prefix = "") {
  const generics = s.typeParameters.length > 0 ? `<${s.typeParameters.join(", ")}>` : "";
  return `${prefix}${generics}(${s.params.map(param).join(", ")}) => ${oneLine(s.returns.type)}${s.deprecated ? " (deprecated)" : ""}`;
}

/** Lines of `- file#symbol: type`, for every export in boundary.json, in its order. */
export function boundaryTypes(boundary) {
  const lines = [];
  for (const e of boundary.exports) {
    const key = `${e.declaredAt.replace(/:\d+$/, "")}#${e.name}`;
    if (e.kind === "function") {
      for (const s of e.signatures ?? []) lines.push(`- ${key}: ${signature(s)}`);
    } else if (e.kind === "class") {
      // Properties are no declarations of their own, so they are shown on the class, cited by its name.
      const props = (e.members ?? []).filter((m) => m.kind === "PropertyDeclaration").map((m) => `${m.name}: ${oneLine(m.type ?? "unknown")}`);
      lines.push(`- ${key}: class { ${props.join("; ")} }`);
      for (const s of Array.isArray(e.constructor) ? e.constructor : []) lines.push(`- ${key}.constructor: ${signature(s, "new ")}`);
      for (const m of e.members ?? []) {
        if (m.kind === "Constructor" || m.kind === "PropertyDeclaration" || m.type === null) continue;
        const what = { GetAccessor: "getter", SetAccessor: "setter", MethodDeclaration: "method returning" }[m.kind] ?? m.kind;
        lines.push(`- ${key}.${m.name}: ${what} ${oneLine(m.type)}`);
      }
    } else if (e.written) {
      lines.push(`- ${key}: ${e.kind} = ${oneLine(e.written)}`);
    } else {
      const props = (e.properties ?? []).map((p) => `${p.name}${p.optional ? "?" : ""}: ${oneLine(p.type)}`);
      lines.push(`- ${key}: ${e.kind} { ${props.join("; ")} }`);
    }
  }
  return lines.join("\n");
}
