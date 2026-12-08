export interface Item {
  name: string;
  count: number;
}

function parseLine(line: string): Item {
  const [name, count] = line.split("=");
  return { name, count: Number(count) };
}

function formatLine(item: Item): string {
  return `${item.name}=${item.count}`;
}

export function load(text: string): Item[] {
  return text.split("\n").filter(Boolean).map((line) => parseLine(line));
}

export function save(items: Item[]): string {
  return items.map((item) => formatLine(item)).join("\n");
}
