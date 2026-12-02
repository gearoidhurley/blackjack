// Shared helpers for saving things in the browser (localStorage).
//
// localStorage is a small key-value store built into every browser. It only
// holds text, so callers save JSON and check it carefully when loading.
// Functions take the storage as a parameter so tests can pass a fake one.

export type ReadStorage = Pick<Storage, 'getItem'>;
export type WriteStorage = Pick<Storage, 'setItem' | 'removeItem'>;

/** The browser's localStorage, or undefined if it's unavailable (e.g. some private modes). */
export function browserStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/** Read and parse a JSON object; null if missing, unreadable or not an object. */
export function readJsonObject(key: string, storage: ReadStorage | undefined): Record<string, unknown> | null {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    return typeof data === 'object' && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  } catch {
    return null; // corrupted or blocked: start fresh
  }
}

export function writeJson(key: string, value: unknown, storage: WriteStorage | undefined): void {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the game still works, it just won't remember.
  }
}

export function removeKey(key: string, storage: WriteStorage | undefined): void {
  try {
    storage?.removeItem(key);
  } catch {
    // ignore
  }
}
