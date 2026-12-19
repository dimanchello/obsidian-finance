import { BITCOIN_CURRENCY, BITCOIN_DECIMAL_PLACES, DECIMAL_PLACES } from '../constants';

export function currencyAmountDecimals(currency: string): number {
  const code = currency.trim().toUpperCase();
  return code === BITCOIN_CURRENCY.BTC || code === BITCOIN_CURRENCY.WRAPPED.toUpperCase()
    ? BITCOIN_DECIMAL_PLACES
    : DECIMAL_PLACES;
}

export function roundCurrencyAmount(amount: number, currency: string): number {
  const scale = 10 ** currencyAmountDecimals(currency);
  return Math.round(amount * scale) / scale;
}
