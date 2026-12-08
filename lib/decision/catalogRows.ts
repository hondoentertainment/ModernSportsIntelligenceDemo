import type { Feature } from '../utils/featureTypes';

/** Decision-support routes. Kept out of the core catalog array so other waves can edit that list. */
export const DECISION_SUPPORT_FEATURES: Feature[] = [
  {
    id: 'ask-the-analyst',
    name: 'Ask The Analyst',
    description:
      'Demo answers that cite sold comps, confidence, the index move, population trend, and liquidity. Not financial advice and not a live Sports Card Investor or Market Movers call.',
    tier: 'Core',
    category: 'Analytics',
    status: 'live',
    path: '/analyst',
    icon: 'MessageSquare',
    phase: 294,
    keywords: ['analyst', 'sell', 'comps', 'confidence', 'outlook', 'demo'],
  },
  {
    id: 'sell-side-desk',
    name: 'Sell Side Desk',
    description:
      'Suggested list and floor from demo comps, fee-aware net for eBay, consignment, and a card show, and copy-ready listing text. Nothing is posted. Not a live marketplace.',
    tier: 'Core',
    category: 'Trading',
    status: 'live',
    path: '/sell',
    icon: 'Tag',
    phase: 295,
    keywords: ['sell', 'list price', 'fees', 'ebay', 'consignment', 'listing', 'demo'],
  },
];
