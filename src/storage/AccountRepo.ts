import { VaultAdapter } from './VaultAdapter';
import { AccountFiles, AccountFileKind } from './AccountFiles';

export const FLUSH_DEBOUNCE_MS = 500;

/**
 * One cache + dirty-set + debounced flush, typed per file kind.
 * Replaces the five hand-rolled copies the old storage carried.
 */
export class FileStore<T> {
  private cache = new Map<string, T>();
  private dirty = new Map<string, symbol>();
  private readonly kind: AccountFileKind;
  private readonly parse: (raw: unknown) => T;
  private readonly onDirty: () => void;

  constructor(kind: AccountFileKind, parse: (raw: unknown) => T, onDirty: () => void) {
    this.kind = kind;
    this.parse = parse;
    this.onDirty = onDirty;
  }

  async load(vault: VaultAdapter, files: AccountFiles, accountId: string): Promise<T> {
    const cached = this.cache.get(accountId);
    if (cached !== undefined) return cached;
    const value = this.parse(await vault.readJson(files.file(accountId, this.kind)));
    this.cache.set(accountId, value);
    return value;
  }

  set(accountId: string, value: T): void {
    this.cache.set(accountId, value);
    this.markDirty(accountId);
  }

  markDirty(accountId: string): void {
    this.dirty.set(accountId, Symbol());
    this.onDirty();
  }

  invalidate(accountId: string): void {
    this.cache.delete(accountId);
    this.dirty.delete(accountId);
  }

  dirtyIds(): string[] {
    return [...this.dirty.keys()];
  }

  /**
   * Delete a single item by id from an array-based store.
   * Only works when T is an array of objects with an id property.
   */
  deleteById(accountId: string, id: string): void {
    const cached = this.cache.get(accountId);
    if (!cached || !Array.isArray(cached)) return;
    const filtered = (cached as { id: string }[]).filter(x => x.id !== id);
    this.set(accountId, filtered as unknown as T);
  }

  /**
   * Delete multiple items by id from an array-based store.
   * Only works when T is an array of objects with an id property.
   */
  deleteBatch(accountId: string, ids: string[]): void {
    const cached = this.cache.get(accountId);
    if (!cached || !Array.isArray(cached)) return;
    const idSet = new Set(ids);
    const filtered = (cached as { id: string }[]).filter(x => !idSet.has(x.id));
    this.set(accountId, filtered as unknown as T);
  }

  async flush(vault: VaultAdapter, files: AccountFiles): Promise<void> {
    for (const [accountId, revision] of [...this.dirty]) {
      if (this.dirty.get(accountId) !== revision) continue;
      const value = this.cache.get(accountId);
      if (value === undefined) continue;
      const snapshot = JSON.stringify(value);
      await vault.mkdir(files.folder(accountId));
      if (!this.dirty.has(accountId)) continue;
      await vault.atomicWrite(files.file(accountId, this.kind), snapshot);
      if (this.dirty.get(accountId) === revision) this.dirty.delete(accountId);
    }
  }
}

/** Owns the shared debounce timer across all stores. */
export class FlushScheduler {
  private timer: number | null = null;
  private pending: Promise<void> = Promise.resolve();
  private readonly run: () => Promise<void>;

  constructor(run: () => Promise<void>) {
    this.run = run;
  }

  schedule(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.timer = null;
      void this.enqueue().catch((error: unknown) => {
        console.error('[FT-storage] flush failed:', error);
      });
    }, FLUSH_DEBOUNCE_MS);
  }

  private enqueue(): Promise<void> {
    const flush = this.pending.then(this.run);
    // A rejected write must not block future flushes.
    this.pending = flush.catch(() => undefined);
    return flush;
  }

  async flushNow(): Promise<void> {
    if (this.timer !== null) { window.clearTimeout(this.timer); this.timer = null; }
    await this.enqueue();
  }
}
