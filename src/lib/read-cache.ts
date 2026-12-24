export type ReadSnapshot<T> = { value: T; fetchedAt: string; stale: boolean; error?: unknown };
type Entry<T> = { value?: T; at: number; retryAt: number; error?: unknown; pending?: Promise<ReadSnapshot<T>> };
export function responseStatus(error: unknown): number | undefined {
  return typeof error === "object" && error !== null && "status" in error && typeof error.status === "number" ? error.status : undefined;
}
/** Bounded, server-only last-success cache. Denied credentials never serve a fallback. */
export class ReadCache<T> {
  private entries = new Map<string, Entry<T>>();
  private freshMs: number;
  private staleMs: number;
  private maximum: number;
  constructor(freshMs: number, staleMs = 15 * 60_000, maximum = 200) { this.freshMs = freshMs; this.staleMs = staleMs; this.maximum = maximum; }
  clear(prefix: string) { for (const key of this.entries.keys()) if (key.startsWith(prefix)) this.entries.delete(key); }
  async read(key: string, load: () => Promise<T>, { fresh = false, now = Date.now() } = {}): Promise<ReadSnapshot<T>> {
    for (const [id, entry] of this.entries) if (!entry.pending && now - entry.at > this.staleMs) this.entries.delete(id);
    const entry = this.entries.get(key) ?? { at: 0, retryAt: 0 };
    const snapshot = (stale: boolean): ReadSnapshot<T> => ({ value: structuredClone(entry.value!), fetchedAt: new Date(entry.at).toISOString(), stale, ...(stale ? { error: entry.error } : {}) });
    if (entry.pending) return structuredCloneResult(await entry.pending);
    if (entry.value !== undefined && !fresh && now < entry.retryAt) return snapshot(!!entry.error);
    if (this.entries.size >= this.maximum && !this.entries.has(key)) this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(key, entry);
    const pending = (async () => {
      try {
        const value = await load();
        entry.value = structuredClone(value); entry.at = now; entry.retryAt = now + this.freshMs; entry.error = undefined;
        return snapshot(false);
      } catch (error) {
        const status = responseStatus(error);
        const temporary = status === undefined || status === 0 || status === 408 || status === 429 || status >= 500;
        if (temporary && entry.value !== undefined && now - entry.at <= this.staleMs) {
          entry.error = error; entry.retryAt = now + 15_000;
          return snapshot(true);
        }
        if (this.entries.get(key) === entry) this.entries.delete(key);
        throw error;
      } finally { entry.pending = undefined; }
    })();
    entry.pending = pending;
    return pending;
  }
}
function structuredCloneResult<T>(result: ReadSnapshot<T>): ReadSnapshot<T> { return { ...result, value: structuredClone(result.value) }; }
