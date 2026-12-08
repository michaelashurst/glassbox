// Built from arrow callbacks: each function a test runs counts in the declaration it is written in.
export const makeAdder =
  (n: number) =>
  (x: number): number =>
    x + n;

export function total(xs: number[]): number {
  return xs.reduce((sum, x) => sum + x, 0);
}

export function evens(xs: number[]): number[] {
  return xs
    .filter((x) => x % 2 === 0)
    .map(function twice(x) {
      return x * 2;
    });
}

export class Bag {
  items: number[];

  constructor(items: number[]) {
    this.items = items;
  }

  size(): number {
    return this.items.length;
  }

  sorted(): number[] {
    return [...this.items].sort((a, b) => a - b);
  }
}

// A method of the same name as Bag's: told apart by where it is, not by its name.
export class Box {
  size(): number {
    return 1;
  }
}

// An arrow in a top-level object is in no declaration.
export const ops = { inc: (x: number): number => x + 1 };
