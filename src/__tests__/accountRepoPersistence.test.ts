import { describe, expect, it, vi } from 'vitest';
import { BITCOIN_CURRENCY } from '../constants';
import { roundCurrencyAmount } from '../domain/currencyPrecision';
import { parseExchanges } from '../domain/validate';
import { CurrencyOperationType, type CurrencyExchange } from '../types';
import { AccountFiles } from '../storage/AccountFiles';
import { FileStore, FlushScheduler } from '../storage/AccountRepo';
import type { VaultAdapter } from '../storage/VaultAdapter';

const ACCOUNT_ID = 'test-account';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

describe('account file persistence', () => {
  it('persists a second edit queued while the first snapshot is writing', async () => {
    const writeStarted = deferred();
    const allowWrite = deferred();
    const disk = new Map<string, string>();
    const mkdir = async () => undefined;
    const atomicWrite = vi.fn(async (path: string, value: string) => { disk.set(path, value); });
    atomicWrite.mockImplementationOnce(async (path, value) => {
      writeStarted.resolve();
      await allowWrite.promise;
      disk.set(path, value);
    });
    const readJson = async (path: string): Promise<unknown> => JSON.parse(disk.get(path)!) as unknown;
    const vault = { mkdir, atomicWrite, readJson } as unknown as VaultAdapter;
    const files = new AccountFiles('finance-manager');
    const values = [1];
    const store = new FileStore('records', value => value as number[], () => undefined);
    const scheduler = new FlushScheduler(async () => store.flush(vault, files));

    store.set(ACCOUNT_ID, values);
    const first = scheduler.flushNow();
    await writeStarted.promise;
    // FinanceStorage also mutates its cached records in place.
    values.push(2);
    store.markDirty(ACCOUNT_ID);
    const second = scheduler.flushNow();
    expect(atomicWrite).toHaveBeenCalledTimes(1);
    allowWrite.resolve();
    await Promise.all([first, second]);

    const fresh = new FileStore('records', value => value as number[], () => undefined);
    expect(await fresh.load(vault, files, ACCOUNT_ID)).toEqual([1, 2]);
    expect(atomicWrite).toHaveBeenCalledTimes(2);
  });

  it('reloads a Bitcoin target amount with all eight decimal places', async () => {
    const disk = new Map<string, string>();
    const vault = {
      mkdir: async () => undefined,
      atomicWrite: async (path: string, value: string) => { disk.set(path, value); },
      readJson: async (path: string): Promise<unknown> => JSON.parse(disk.get(path)!) as unknown,
    } as unknown as VaultAdapter;
    const files = new AccountFiles('finance-manager');
    const currency = BITCOIN_CURRENCY.WRAPPED;
    const amount = 0.00275001;
    const exchange: CurrencyExchange = {
      id: 'precise-exchange',
      createdAt: 1,
      date: '2026-01-01',
      time: '',
      type: CurrencyOperationType.BUY,
      targetCurrency: currency,
      targetAmount: roundCurrencyAmount(amount, currency),
      amountInAccountCurrency: 125,
      exchangeRate: 125 / amount,
      provider: '',
      note: '',
    };
    const store = new FileStore('exchanges', parseExchanges, () => undefined);
    store.set(ACCOUNT_ID, [exchange]);
    await store.flush(vault, files);

    const reopened = new FileStore('exchanges', parseExchanges, () => undefined);
    expect((await reopened.load(vault, files, ACCOUNT_ID))[0]?.targetAmount).toBe(amount);
  });

  it('keeps a failed revision pending and allows the next flush to retry it', async () => {
    const atomicWrite = vi.fn(async () => undefined);
    atomicWrite.mockRejectedValueOnce(new Error('write failed'));
    const vault = { mkdir: async () => undefined, atomicWrite } as unknown as VaultAdapter;
    const files = new AccountFiles('finance-manager');
    const store = new FileStore('records', value => value as number[], () => undefined);
    const scheduler = new FlushScheduler(async () => store.flush(vault, files));
    store.set(ACCOUNT_ID, [1]);

    await expect(scheduler.flushNow()).rejects.toThrow('write failed');
    expect(store.dirtyIds()).toEqual([ACCOUNT_ID]);
    await scheduler.flushNow();
    expect(store.dirtyIds()).toEqual([]);
    expect(atomicWrite).toHaveBeenCalledTimes(2);
  });
});
