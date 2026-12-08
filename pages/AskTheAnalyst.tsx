import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { formatUsd } from '../lib/pricing/soldTape/format';
import { DEMO_COMPS_DISCLOSURE } from '../lib/pricing/soldTape/schema';
import {
  ANALYST_EXAMPLES,
  NOT_FINANCIAL_ADVICE,
  buildCannedAnalystAnswer,
  resolveAnalystAnswer,
  type AnalystAnswer,
} from '../lib/decision/analystAnswer';
import { CATEGORY_INDEX_IDS } from '../lib/decision/outlookBands';
import { isActiveDemoSession } from '../lib/demoSession';
import { getServerApiBaseUrl } from '../lib/serverApi';
import OutlookBands from '../components/decision/OutlookBands';

const AskTheAnalyst: React.FC = () => {
  const [params] = useSearchParams();
  const cardFromRoute = params.get('card');
  const [draft, setDraft] = useState(cardFromRoute ? '' : ANALYST_EXAMPLES[0]);
  const [asked, setAsked] = useState(cardFromRoute ? '' : ANALYST_EXAMPLES[0]);
  const [cardId, setCardId] = useState<string | null>(cardFromRoute);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const canned = useMemo(
    () => buildCannedAnalystAnswer({ question: asked, cardId, nowMs }),
    [asked, cardId, nowMs],
  );
  const [answer, setAnswer] = useState<AnalystAnswer>(canned);

  useEffect(() => {
    setAnswer(canned);
    if (isActiveDemoSession() || getServerApiBaseUrl().length === 0) return;
    let cancelled = false;
    void (async () => {
      try {
        const { createGeminiClient } = await import('../lib/utils/geminiClient');
        const next = await resolveAnalystAnswer(
          { question: asked, cardId, nowMs },
          {
            demo: false,
            serverConfigured: true,
            generate: async (prompt) => {
              const client = createGeminiClient();
              const response = await client.models.generateContent({
                model: 'gemini-3-flash-preview',
                contents: prompt,
                config: { responseMimeType: 'application/json' },
              });
              return response.text;
            },
          },
        );
        if (!cancelled) setAnswer(next);
      } catch {
        if (!cancelled) setAnswer(canned);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [asked, canned, cardId, nowMs]);

  function submit(question: string) {
    setDraft(question);
    setAsked(question);
    setCardId(null);
    setNowMs(Date.now());
  }

  return (
    <article className="mx-auto max-w-3xl space-y-8">
      <header className="space-y-3">
        <p role="status" aria-label="Demo" className="text-[10px] font-black uppercase tracking-widest text-rose-300">
          Demo data
        </p>
        <h1 className="font-bebas text-5xl tracking-wider text-white">Ask the analyst</h1>
        <p className="text-sm leading-relaxed text-slate-300">{DEMO_COMPS_DISCLOSURE}</p>
        <p className="text-sm font-semibold text-amber-200">{NOT_FINANCIAL_ADVICE}</p>
      </header>

      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit(draft);
        }}
      >
        <label htmlFor="analyst-question" className="text-[10px] font-black uppercase tracking-widest text-slate-400">
          Question
        </label>
        <textarea
          id="analyst-question"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={3}
          className="w-full rounded-2xl border border-slate-800 bg-brand-charcoal px-4 py-3 text-sm text-white"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            className="inline-flex min-h-11 items-center rounded-xl bg-brand-lime px-4 text-[10px] font-black uppercase tracking-widest text-brand-charcoal"
          >
            Ask
          </button>
          {ANALYST_EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => submit(example)}
              className="inline-flex min-h-11 items-center rounded-xl border border-slate-700 px-3 text-[10px] font-black uppercase tracking-widest text-slate-200"
            >
              {example}
            </button>
          ))}
        </div>
      </form>

      <section className="space-y-4 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5" data-testid="analyst-answer">
        <p role="status" className="text-[10px] font-black uppercase tracking-widest text-rose-300">
          {answer.demoLabel}
          {answer.source === 'model' ? ' · model note on demo facts' : ' · canned note'}
        </p>
        <p className="text-sm leading-relaxed text-slate-200">{answer.summary}</p>
        {answer.modelNote ? <p className="text-sm leading-relaxed text-slate-300">{answer.modelNote}</p> : null}
        {answer.gradeNote ? <p className="text-sm text-amber-200">{answer.gradeNote}</p> : null}
        <p className="text-sm text-slate-300">
          Confidence {answer.confidence == null ? 'unavailable' : `${answer.confidence} of 5`}
        </p>
        <p className="text-sm text-slate-300">
          Index move {answer.indexLabel ?? 'Player index'} {answer.indexMovePct == null ? 'unavailable' : `${answer.indexMovePct}%`}
          {' · '}
          <a className="text-brand-lime" href={answer.indexHref}>
            Indexes
          </a>
        </p>
        {answer.categoryName ? (
          <p className="text-sm text-slate-300">
            {answer.categoryName} {answer.categoryMovePct == null ? '' : `${answer.categoryMovePct}%`}
          </p>
        ) : null}
        <p className="text-sm text-slate-300">Pop trend: {answer.popDetail}</p>
        <p className="text-sm text-slate-300">
          Liquidity: {answer.liquidityLabel}
          {answer.sales30 != null ? ` (${answer.sales30} in 30 days, ${answer.sales90} in 90)` : ''}
        </p>
        {answer.comps.length > 0 ? (
          <div>
            <h2 className="text-sm font-semibold text-white">Comps used</h2>
            <ul className="mt-2 space-y-1 text-sm text-slate-300">
              {answer.comps.map((comp) => (
                <li key={comp.key}>
                  <a className="text-brand-lime" href={comp.href}>
                    {formatUsd(comp.price)}
                  </a>{' '}
                  {comp.soldAt} · {comp.venue} · {comp.saleType}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {answer.sellHref ? (
          <p>
            <Link className="text-brand-lime" to={answer.sellHref.replace('#', '')}>
              Open the sell desk for this card
            </Link>
          </p>
        ) : null}
        <p className="text-sm font-semibold text-amber-200">{answer.notAdvice}</p>
      </section>

      {answer.cardId ? <OutlookBands cardId={answer.cardId} nowMs={nowMs} /> : null}
      {answer.player ? <OutlookBands mode="index" indexId={`player:${answer.player}`} nowMs={nowMs} /> : null}

      <section className="space-y-6" aria-label="Index outlooks">
        <h2 className="text-lg font-semibold text-white">Index outlooks</h2>
        {CATEGORY_INDEX_IDS.map((indexId) => (
          <OutlookBands key={indexId} mode="index" indexId={indexId} nowMs={nowMs} />
        ))}
      </section>
    </article>
  );
};

export default AskTheAnalyst;
