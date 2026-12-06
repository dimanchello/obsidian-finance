import { afterEach, describe, expect, it, vi } from 'vitest';
import type { App } from 'obsidian';
import { VaultAdapter } from '../storage/VaultAdapter';

const PATH = 'accounts/x/records.json';
const TEMP = PATH + '.tmp';
const BACKUP = PATH + '.bak';
const ORIGINAL = '{"records":[1]}';
const UPDATED = '{"records":[1,2]}';

function fixture(initial: [string, string][] = []) {
  const disk = new Map(initial);
  const adapter = {
    exists: async (path: string) => disk.has(path),
    read: async (path: string) => disk.get(path)!,
    write: vi.fn(async (path: string, content: string) => { disk.set(path, content); }),
    remove: vi.fn(async (path: string) => { disk.delete(path); }),
    rename: vi.fn(async (from: string, to: string) => {
      if (!disk.has(from) || disk.has(to)) throw new Error('rename refused');
      disk.set(to, disk.get(from)!);
      disk.delete(from);
    }),
  };
  const open = () => new VaultAdapter({ vault: { adapter } } as unknown as App);
  return { disk, adapter, open };
}

afterEach(() => vi.restoreAllMocks());

describe('VaultAdapter.atomicWrite', () => {
  it('creates a new file without removing anything', async () => {
    const { disk, adapter, open } = fixture();
    await open().atomicWrite(PATH, UPDATED);
    expect(disk).toEqual(new Map([[PATH, UPDATED]]));
    expect(adapter.remove).not.toHaveBeenCalled();
  });

  it('replaces the old snapshot with the new one', async () => {
    const { disk, open } = fixture([[PATH, ORIGINAL]]);
    await open().atomicWrite(PATH, UPDATED);
    expect(disk).toEqual(new Map([[PATH, UPDATED]]));
  });

  it('preserves the original if staging fails', async () => {
    const { disk, adapter, open } = fixture([[PATH, ORIGINAL]]);
    adapter.write.mockRejectedValueOnce(new Error('disk full'));
    await expect(open().atomicWrite(PATH, UPDATED)).rejects.toThrow('disk full');
    expect(disk.get(PATH)).toBe(ORIGINAL);
    expect(adapter.rename).not.toHaveBeenCalled();
  });

  it('restores the original when promotion fails', async () => {
    const { disk, adapter, open } = fixture([[PATH, ORIGINAL]]);
    const rename = adapter.rename.getMockImplementation()!;
    adapter.rename.mockImplementation((from, to) =>
      from === TEMP ? Promise.reject(new Error('cannot promote')) : rename(from, to));
    await expect(open().atomicWrite(PATH, UPDATED)).rejects.toThrow('cannot promote');
    expect(disk.get(PATH)).toBe(ORIGINAL);
    expect(disk.get(TEMP)).toBe(UPDATED);
  });

  it('can read the backup after promotion and rollback both fail', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { disk, adapter, open } = fixture([[PATH, ORIGINAL]]);
    const rename = adapter.rename.getMockImplementation()!;
    adapter.rename.mockImplementation((from, to) =>
      to === PATH ? Promise.reject(new Error('cannot restore destination')) : rename(from, to));
    await expect(open().atomicWrite(PATH, UPDATED)).rejects.toThrow('cannot restore destination');
    expect(disk.has(PATH)).toBe(false);
    expect(disk.get(BACKUP)).toBe(ORIGINAL);
    expect(disk.get(TEMP)).toBe(UPDATED);
    expect(await open().readJson(PATH)).toEqual(JSON.parse(ORIGINAL));
  });

  it('preserves a lone valid legacy temp file if the next write fails', async () => {
    const { adapter, open } = fixture([[TEMP, ORIGINAL]]);
    adapter.write.mockRejectedValueOnce(new Error('disk full'));
    await expect(open().atomicWrite(PATH, UPDATED)).rejects.toThrow('disk full');
    expect(await open().readJson(PATH)).toEqual(JSON.parse(ORIGINAL));
  });
});

describe('VaultAdapter.readJson', () => {
  it('reads the valid legacy temp file when the primary file is missing', async () => {
    const { open } = fixture([[TEMP, UPDATED]]);
    expect(await open().readJson(PATH)).toEqual(JSON.parse(UPDATED));
  });

  it('ignores an incomplete temporary file', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { open } = fixture([[TEMP, '{']]);
    expect(await open().readJson(PATH)).toBeNull();
  });

  it('returns null when there is no snapshot', async () => {
    const { open } = fixture();
    expect(await open().readJson(PATH)).toBeNull();
  });
});
