/**
 * Sold-comp contract shared by the demo tape and any future licensed source.
 * The same object is what `getCardValue` prices from, so a live adapter can
 * replace the tape without a UI change.
 */
import { z } from 'zod';

export const SOLD_COMP_SOURCES = ['demo_synthetic', 'ebay_marketplace_insights', 'card_hedge'] as const;
export const SALE_TYPES = ['auction', 'buy_it_now', 'accepted_best_offer', 'private_sale'] as const;
export const GRADERS = ['PSA', 'BGS', 'SGC', 'CSG', 'CGC', 'HGA', 'RAW', 'Other'] as const;
export const TAPE_SPORTS = ['Baseball', 'Basketball', 'Football', 'Hockey', 'Soccer'] as const;
export const TAPE_LEAGUES = ['MLB', 'MiLB', 'NBA', 'NFL', 'Other'] as const;

export const soldCompSchema = z
  .object({
    cardId: z.string().min(1).max(80),
    player: z.string().min(1).max(120),
    year: z.number().int().min(1800).max(2100),
    set: z.string().min(1).max(120),
    sport: z.enum(TAPE_SPORTS),
    league: z.enum(TAPE_LEAGUES),
    grader: z.enum(GRADERS),
    grade: z.string().min(1).max(12).nullable(),
    position: z.string().min(1).max(12).optional(),
    rookie: z.boolean(),
    price: z.number().positive().finite(),
    soldAt: z.string().min(10).max(40),
    venue: z.string().min(1).max(80),
    saleType: z.enum(SALE_TYPES),
    source: z.enum(SOLD_COMP_SOURCES),
  })
  .strict();

export type SoldComp = z.infer<typeof soldCompSchema>;
export type SoldCompSource = (typeof SOLD_COMP_SOURCES)[number];
export type SaleType = (typeof SALE_TYPES)[number];
export type Grader = (typeof GRADERS)[number];

export const SALE_TYPE_LABEL: Record<SaleType, string> = {
  auction: 'Auction',
  buy_it_now: 'Buy it now',
  accepted_best_offer: 'Accepted best offer',
  private_sale: 'Private sale',
};

/** Same tag as `DEMO_SYNTHETIC_SOURCE` in the price-history tape. */
export const DEMO_COMP_SOURCE = 'demo_synthetic' satisfies SoldCompSource;

export const DEMO_COMPS_DISCLOSURE =
  'Prices use the seeded demo_synthetic sold-comp tape. eBay Marketplace Insights and Card Hedge are not configured. This is not a live Sports Card Investor, Market Movers, or Card Ladder feed.';
