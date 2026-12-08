/**
 * Public pricing entry for other desks (alerts, scan, deals).
 * `getCardValue(cardId)` returns the demo-tape mark, a 1-5 confidence score,
 * and the comps that survived outlier trimming.
 *
 * The second argument stays optional. Callers that pass only a card id, or the
 * original player / grader / grade / lastKnown / nowMs fields, keep the same
 * mark when this device has no comp-review exclusions.
 */
import { readDemoComps } from './adapters';
import { filterExcluded } from './exclusions';
import { priceFromComps, type CardValue, type CardValueQuery } from './math';

export type { CardValue, CardValueQuery } from './math';

export function getCardValue(cardId: string, query?: Omit<CardValueQuery, 'cardId'>): CardValue {
  const tape = readDemoComps();
  const reviewed = filterExcluded(tape.comps, cardId, query);
  const priced = priceFromComps(reviewed.comps, { cardId, ...query });
  if (reviewed.notes.length === 0) return priced;
  return { ...priced, userExcluded: reviewed.notes };
}
