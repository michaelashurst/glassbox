export function fetchUser(id: string): Promise<string> {
  const secretBody = `user:${id}`;
  return Promise.resolve(secretBody);
}
