import { z } from "zod";
import { Empty, Point } from "./point";
import type { Options } from "./options";

const floor = Math.floor;

/**
 * Reads a whole number from text.
 *
 * A second paragraph, left out of the summary.
 *
 * @param text the text to read
 * @throws {RangeError} when it is not a number
 */
export function parse(text: string): number;
export function parse(text: string, radix: number): number;
export function parse(text: string, radix = 10): number {
  const n = parseInt(text, radix);
  if (Number.isNaN(n)) throw new RangeError(`not a number: ${text}`);
  return floor(n);
}

export const schema = z.string();

export function each(items: string[], fn: (s: string) => number, ...options: Options[]): number[] {
  fn(items[0] ?? String(options.length));
  return items
    .map(fn)
    .filter(isPositive);
}

/**
 * Makes a point.
 * @deprecated use `new Point`
 */
export const point = (x: number, y?: number): Point => new Point(x, y ?? 0);

export const empty = (): Empty => new Empty();

function isPositive(n: number): boolean {
  return n > 0;
}

const mystery: any = undefined;
mystery.go();
