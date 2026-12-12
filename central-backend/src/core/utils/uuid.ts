const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

/** Returns the id only when it is a real UUID (clients may send temp ids like `walkin-98…` or `1699-abc`). */
export function uuidOrNull(value: unknown): string | null {
  return isUuid(value) ? value.trim() : null;
}

/**
 * Keeps client line ids that are valid, unique UUIDs; everything else becomes `undefined`
 * so the database generates one (a non-UUID id makes Postgres reject the insert).
 */
export function sanitizeLineIds<T extends { id?: string }>(lines: T[]): Array<T & { id?: string }> {
  const seen = new Set<string>();
  return lines.map((line) => {
    const id = uuidOrNull(line.id);
    if (!id || seen.has(id.toLowerCase())) return { ...line, id: undefined };
    seen.add(id.toLowerCase());
    return { ...line, id };
  });
}
