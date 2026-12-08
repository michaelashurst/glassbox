// Which of a repo's files count as source, and which as tests.
import path from "node:path";

// Folders that hold tests, mocks or fixtures, anywhere in the path.
const TEST_DIR = /(^|\/)(test|tests|__tests__|__mocks__|spec|specs)\//;
// foo.test.ts, foo.spec.tsx, foo.test-d.ts (type tests), foo.bench.ts.
const TEST_FILE = /\.(test|spec|bench)(-d)?\.[cm]?[jt]sx?$/;

/** True for a test file, given its path relative to the repo root with `/` separators. */
export function isTestFile(relPath: string): boolean {
  return TEST_DIR.test(relPath) || TEST_FILE.test(relPath);
}

/** A path relative to `root` with `/` separators, or null when it is outside `root`. */
export function relativeTo(root: string, file: string): string | null {
  const rel = path.relative(root, file);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join("/");
}

/** True for a path inside a node_modules folder. */
export function inNodeModules(file: string): boolean {
  return /(^|[\\/])node_modules[\\/]/.test(file);
}
