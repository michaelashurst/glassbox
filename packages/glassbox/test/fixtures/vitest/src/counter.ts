// One of each kind of declaration, for each test's `covers`.
export class Counter {
  #n = 0;

  constructor(start: number) {
    this.#n = start;
  }

  get value(): number {
    return this.#n;
  }

  set value(v: number) {
    this.#n = v;
  }

  bump(): number {
    this.#n += 1;
    return this.#n;
  }
}

export const double = (x: number): number => x * 2;

// No test calls it.
export function neverCalled(): number {
  return 0;
}

// Runs only while the module loads, so no test covers it.
function atLoad(): number {
  return 1;
}
export const loaded = atLoad();
