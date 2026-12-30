/** 値の中に秘密が含まれていれば、その名前だけを返す。値そのものは返さない */
export function leakedNames(value: unknown, secrets: Record<string, string>) {
  const texts: string[] = [];
  const seen = new Set<unknown>();
  const visit = (current: unknown) => {
    if (typeof current !== "object" || current === null) {
      texts.push(String(current));
      return;
    }
    if (seen.has(current)) return;
    seen.add(current);
    // Errorのmessageやcauseは列挙されないため、名前を取り出して読む
    for (const key of Reflect.ownKeys(current)) {
      texts.push(String(key));
      visit(Reflect.get(current, key));
    }
    if (current instanceof Map || current instanceof Set)
      for (const item of current) visit(item);
  };
  visit(value);
  return Object.keys(secrets).filter((name) =>
    [secrets[name], encodeURIComponent(secrets[name])].some((secret) =>
      texts.some((text) => text.includes(secret)),
    ),
  );
}
