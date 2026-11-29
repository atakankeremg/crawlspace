import { formatMoney } from './money';
import { useSettings } from './settings';

/** Formats minor units in the company's currency. */
export function useMoney(): (cents: number, opts?: { compact?: boolean }) => string {
  const currency = useSettings().business.currency;
  return (cents, opts) => formatMoney(cents, currency, opts);
}
