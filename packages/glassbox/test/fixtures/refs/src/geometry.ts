/** Adds two numbers. */
export function add(a: number, b: number): number {
  return a + b;
}

export function area(w: number, h: number): number {
  return w * h;
}

export const double = (n: number): number => add(n, n);

export class Box {
  w: number;

  constructor(w: number) {
    this.w = w;
  }

  get size(): number {
    return area(this.w, this.w);
  }

  set size(v: number) {
    this.w = Math.sqrt(v);
  }
}

export function pick(x: string): string;
export function pick(x: number): number;
export function pick(x: unknown): unknown {
  return x;
}

export interface Shape {
  size: number;
}
