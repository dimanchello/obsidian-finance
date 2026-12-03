/**
 * Returns a copy of `currencies` that always contains the account currency.
 *
 * The account currency is the unit every amount is stored in, so it must never
 * disappear from the list. When an older account has no explicit list (or the
 * global list does not mention its currency), the currency is prepended instead
 * of being silently replaced.
 */
export function ensureAccountCurrency(currencies: readonly string[], accountCurrency: string): string[] {
  if (currencies.includes(accountCurrency)) return [...currencies];
  return [accountCurrency, ...currencies];
}
