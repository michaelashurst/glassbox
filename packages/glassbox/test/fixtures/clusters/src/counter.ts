export class Counter {
  private n = 0;

  constructor(readonly name: string) {}

  add(by: number): this {
    this.n += by;
    return this;
  }

  get label(): string {
    return `${this.name}: ${this.total}`;
  }

  get total(): number {
    return this.n;
  }
}

export function makeCounter(name: string): Counter {
  return new Counter(name);
}

export function each(items: string[], fn: (item: string) => void): void {
  for (const item of items) fn(item);
}
