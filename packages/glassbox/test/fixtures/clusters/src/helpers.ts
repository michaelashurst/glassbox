// A grab-bag file: item helpers that only share imports, text helpers that call each other,
// and one helper tied to nothing.
import { load, save } from "./store.ts";
import type { Item } from "./store.ts";

export function readItems(text: string): Item[] {
  return load(text.trim());
}

export function writeItems(items: Item[]): string {
  return save(items.filter((item) => item.count > 0));
}

export function countItems(items: Item[]): number {
  return items.reduce((sum, item) => sum + item.count, 0);
}

export function lower(text: string): string {
  return text.toLowerCase();
}

export function slug(text: string): string {
  return lower(text).replace(/\s+/g, "-");
}

export function title(text: string): string {
  return text.charAt(0).toUpperCase() + lower(text.slice(1));
}

export function isBlank(text: string): boolean {
  return text.trim() === "";
}
