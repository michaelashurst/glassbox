// Imported only inside a test, so Vitest's wrapper around this module runs during that test.
export const ready = [1, 2].map((x) => x + 1);

export function notCalled(): number {
  return 0;
}
