interface Base {
  name: string;
}

export interface Options extends Base {
  strict?: boolean;
  check(value: string): boolean;
}
