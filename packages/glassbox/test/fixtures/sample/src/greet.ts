import "./side-effect";
import { readFileSync } from "node:fs";
import * as math from "./math";
import { add as plus, type Shape } from "./index";
import { nothing } from "./does-not-exist";

export type Greeting = string;

export function greet(name: string, shape?: Shape): Greeting {
  const count: number = "not a number";
  return `hello ${name} ${plus(1, 2)} ${math.PI} ${readFileSync.name} ${nothing} ${count} ${shape?.area()}`;
}

export default greet;
