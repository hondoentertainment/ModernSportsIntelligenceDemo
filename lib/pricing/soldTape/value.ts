/**
 * Public pricing entry for other desks (alerts, scan, deals).
 * `getCardValue(cardId)` returns the demo-tape mark, a 1-5 confidence score,
 * and the comps that survived outlier trimming.
 */
import { readDemoComps } from './adapters';
import { priceFromComps, type CardValue, type CardValueQuery } from './math';

export type { CardValue, CardValueQuery } from './math';

export function getCardValue(cardId: string, query?: Omit<CardValueQuery, 'cardId'>): CardValue {
  const tape = readDemoComps();
  return priceFromComps(tape.comps, { cardId, ...query });
}
