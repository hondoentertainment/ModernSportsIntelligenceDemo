import PublicMeta from '../components/PublicMeta';
import PublicReachLayout from '../components/PublicReachLayout';
import { howWePriceMeta } from '../lib/reach/publicMeta';
import {
  COUNT_FULL_AT,
  COUNT_HALF_AT,
  DISPERSION_FULL_AT,
  DISPERSION_HALF_AT,
  FALLBACK_CONFIDENCE_CAP,
  MIN_COMPS_TO_TRIM,
  RECENCY_HALF_LIFE_DAYS,
  STALE_AFTER_DAYS,
  TUKEY_MULTIPLIER,
} from '../lib/pricing/soldTape/math';
import { DEMO_COMPS_DISCLOSURE, DEMO_COMP_SOURCE } from '../lib/pricing/soldTape/schema';

export default function HowWePrice() {
  return (
    <PublicReachLayout>
      <PublicMeta meta={howWePriceMeta()} />
    <article className="mx-auto max-w-3xl space-y-8">
      <header className="space-y-3">
        <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo tape</p>
        <h1 className="font-bebas text-5xl tracking-wider text-white">How we price</h1>
        <p className="text-sm leading-relaxed text-slate-300">{DEMO_COMPS_DISCLOSURE}</p>
      </header>

      <section className="space-y-2 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
        <h2 className="text-lg font-semibold text-white">Source</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          Every sold comp that ships in this build is tagged <span className="font-mono text-slate-100">{DEMO_COMP_SOURCE}</span>.
          The demo adapter reads that seeded tape. eBay Marketplace Insights and Card Hedge return not configured and do
          not send a request. eBay Browse, when it is used elsewhere, is active listings only and is not a sold-comp
          source.
        </p>
        <p className="text-sm leading-relaxed text-slate-300">
          A licensed feed would be read on the server in <span className="font-mono text-slate-100">api/pricing/soldComps.ts</span>{' '}
          with <span className="font-mono text-slate-100">EBAY_MARKETPLACE_INSIGHTS_KEY</span> or{' '}
          <span className="font-mono text-slate-100">CARD_HEDGE_API_KEY</span>. Those names stay off the client. The
          screens call <span className="font-mono text-slate-100">getCardValue(cardId)</span>, so connecting a source
          does not require a UI change. This demo does not show a Live badge.
        </p>
      </section>

      <section className="space-y-2 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
        <h2 className="text-lg font-semibold text-white">Your sold comps</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          On a Collection card, Your sold comps takes sales you looked up: date, price, venue, and grade, typed or
          pasted. Your book then uses the plain median of those sales for that card instead of the demo tape, and the
          card reads Your comps. One or two sales, or none in the last 90 days, read as thin. A price refresh does not
          replace sales you entered.
        </p>
        <p className="text-sm leading-relaxed text-slate-400">
          The app does not verify those sales. They stay on your card and do not change the public card pages, the
          indexes, or the demo tape.
        </p>
      </section>

      <section className="space-y-2 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
        <h2 className="text-lg font-semibold text-white">Outliers and recency</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          With {MIN_COMPS_TO_TRIM} or more dated sales, Tukey fences drop a price outside the first and third quartiles by{' '}
          {TUKEY_MULTIPLIER} times the interquartile range. Fewer than four sales are not trimmed. The mark is the
          weighted median of what remains. A sale weighs 1 at the as-of time and halves every {RECENCY_HALF_LIFE_DAYS}{' '}
          days. Accepted best offer is a sale type and stays in the mark unless the fence removes it.
        </p>
      </section>

      <section className="space-y-2 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
        <h2 className="text-lg font-semibold text-white">Comp review</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          On a card, each kept sale and each dropped outlier shows its venue and sale type. A dropped outlier also
          shows why it was dropped: the price sits outside the Tukey fence. You can mark a sale wrong card, wrong
          parallel, or wrong grade. That choice stays in this browser and is not saved to the account.{' '}
          <span className="font-mono text-slate-100">getCardValue</span>{' '}
          leaves the sale out and recalculates the mark from what remains. The seeded tape, the indexes, and anyone
          else&apos;s price stay as they were. If fewer than {MIN_COMPS_TO_TRIM} sales remain, the fence does not run.
        </p>
        <p className="text-sm leading-relaxed text-slate-400">
          This review is a demo on the seeded tape. It is not a live Sports Card Investor, Market Movers, or Card Ladder correction.
        </p>
      </section>

      <section className="space-y-2 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
        <h2 className="text-lg font-semibold text-white">Thin cards</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          A card with fewer than two kept sales uses its last known price, scaled by the equal-weight move of that
          player&apos;s other demo-tape cards from their first kept sale to their last. The card being priced is left
          out of its own index. If that player has no such move, the last known price is unscaled.
        </p>
      </section>

      <section className="space-y-2 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
        <h2 className="text-lg font-semibold text-white">Confidence, 1 to 5</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          Four signals each score 1, 0.5, or 0: comp count ({COUNT_FULL_AT}+ full, {COUNT_HALF_AT}+ half), recency
          (newest sale within {RECENCY_HALF_LIFE_DAYS} days full, within {STALE_AFTER_DAYS} days half), dispersion
          (coefficient of variation at or under {DISPERSION_FULL_AT} full, {DISPERSION_HALF_AT} half), and grade match
          (every kept sale matches the grader and grade, or at least half of them). The score is 1 plus the sum of the
          signals, rounded, and held between 1 and 5. A fallback mark is capped at {FALLBACK_CONFIDENCE_CAP}.
        </p>
      </section>

      <section className="space-y-2 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
        <h2 className="text-lg font-semibold text-white">Badge</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          <span className="font-semibold text-rose-300">Demo</span> is this tape. It reads Demo · stale when the newest
          kept sale is older than {STALE_AFTER_DAYS} days. Stale and Live are reserved for a non-demo source. Live is
          not rendered for {DEMO_COMP_SOURCE}.
        </p>
        <p className="text-sm leading-relaxed text-slate-400">
          Indexes on <a className="text-brand-lime" href="/indexes">the index desk</a> and movers on{' '}
          <a className="text-brand-lime" href="/market-pulse">Market Pulse</a> use the same sales.
        </p>
      </section>
    </article>
    </PublicReachLayout>
  );
}
