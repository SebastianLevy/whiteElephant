/**
 * In-memory `Storage` for store and component tests.
 * `quota` (in UTF-16 code units over all keys + values) makes setItem throw a
 * QuotaExceededError DOMException when exceeded, like a full localStorage.
 */
export function memoryStorage(
  seed: Readonly<Record<string, string>> = {},
  opts: { quota?: number } = {},
): Storage {
  const data = new Map<string, string>(Object.entries(seed));

  const used = (): number => {
    let n = 0;
    for (const [k, v] of data) n += k.length + v.length;
    return n;
  };

  const storage: Storage = {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.get(String(key)) ?? null;
    },
    key(index: number) {
      return [...data.keys()][index] ?? null;
    },
    removeItem(key: string) {
      data.delete(String(key));
    },
    setItem(key: string, value: string) {
      const k = String(key);
      const v = String(value);
      if (opts.quota !== undefined) {
        const next = used() - (data.has(k) ? k.length + (data.get(k) ?? '').length : 0) + k.length + v.length;
        if (next > opts.quota) {
          throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        }
      }
      data.set(k, v);
    },
  };
  return storage;
}
