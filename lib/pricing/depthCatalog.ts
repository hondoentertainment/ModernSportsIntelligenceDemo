import type { Feature } from '../utils/featureTypes';

/** Wave I surfaces. Kept beside the pricing lib so the core catalog array stays a one-line spread. */
export const DEPTH_FEATURES: Feature[] = [
  {
    id: 'want-list',
    name: 'Want List',
    description:
      'Demo want list with a max price and grade. A matching demo deal or comp records an in-app alert. Device notifications stay off until an explicit tap. Not a live Market Movers, Card Ladder, or Sports Card Investor alert.',
    tier: 'Core',
    category: 'Trading',
    status: 'live',
    path: '/want-list',
    icon: 'ListChecks',
    phase: 296,
    keywords: ['want', 'alert', 'max price', 'grade', 'demo'],
  },
];
