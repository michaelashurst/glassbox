import type { Unit } from "./units";
import { PI } from "./math";

export interface Shape {
  area(): number;
}

export class Circle implements Shape {
  constructor(
    readonly r: number,
    readonly unit: Unit,
  ) {}

  area(): number {
    return PI * this.r * this.r;
  }
}
