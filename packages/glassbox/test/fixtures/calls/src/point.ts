/** A point on a plane. */
export class Point {
  x: number;
  y: number;

  constructor(x: number, y: number) {
    if (x < 0) throw new Error("negative");
    this.x = x;
    this.y = y;
  }

  get length(): number {
    return Math.hypot(this.x, this.y);
  }

  set length(value: number) {
    this.x = value;
  }

  get normal(): Point {
    return new Point(this.x / this.length, this.y / this.length);
  }

  scaled(k: number): Point {
    return new Point(this.x * k, this.y * k).normal;
  }

  reset(): void {
    this.length = 0;
  }
}

export class Empty {}
