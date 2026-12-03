import { describe, it, expect } from 'vitest';
import { ensureAccountCurrency } from '../domain/accountCurrencies';

describe('ensureAccountCurrency', () => {
  it('keeps the list unchanged when it already contains the account currency', () => {
    expect(ensureAccountCurrency(['USD', 'EUR'], 'USD')).toEqual(['USD', 'EUR']);
  });

  it('prepends the account currency when it is missing from the list', () => {
    expect(ensureAccountCurrency(['EUR', 'GBP'], 'USD')).toEqual(['USD', 'EUR', 'GBP']);
  });

  it('returns only the account currency for an empty list', () => {
    expect(ensureAccountCurrency([], 'USD')).toEqual(['USD']);
  });

  it('returns a copy so callers cannot mutate the stored list', () => {
    const source = ['USD', 'EUR'];
    const result = ensureAccountCurrency(source, 'USD');
    result.push('GBP');
    expect(source).toEqual(['USD', 'EUR']);
  });
});
