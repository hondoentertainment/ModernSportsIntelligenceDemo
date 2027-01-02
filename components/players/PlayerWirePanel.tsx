import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { CardInventory, TargetWatchlist } from '../../types';
import { usePlayerWire } from '../../hooks/usePlayerWire';
import {
  ASK_WHICH_PLAYER,
  EVENT_LABEL,
  PLAYER_WIRE_DISCLOSURE,
  latestNews,
  type WirePlayer,
  type WireRow,
} from '../../lib/players/playerWire';
import SoldCompsModal from '../SoldCompsModal';
import PlayerMatcher from './PlayerMatcher';
import { EVENT_TONE, longDay, milestoneWhen, money, profileLine } from './wireText';

type View = 'news' | 'milestones' | 'match';
const PAGE = 10;

interface Props {
  inventory: CardInventory[];
  targets?: TargetWatchlist[];
  onSaveCard: (cardId: string, patch: Partial<CardInventory>) => Promise<boolean>;
}

function holdingLine(player: WirePlayer): string {
  if (!player.cards.length) return 'On your watchlist';
  const count = `${player.cards.length} ${player.cards.length === 1 ? 'card' : 'cards'}`;
  return `${count} · ${money(player.bookValue)} in your book`;
}

const PlayerWirePanel: React.FC<Props> = ({ inventory, targets, onSaveCard }) => {
  const { players, rows, choose, retry, failed, loading, checkedAt } = usePlayerWire(inventory, targets);
  const [view, setView] = useState<View>('news');
  const [shown, setShown] = useState(PAGE);
  const [compsCardId, setCompsCardId] = useState<string | null>(null);
  const compsCard = inventory.find((card) => card.id === compsCardId);

  const news = useMemo(() => latestNews(rows), [rows]);
  const milestones = useMemo(
    () =>
      rows
        .filter((row) => row.milestones.length > 0)
        .sort((a, b) => {
          const when = (row: WireRow) => {
            const expected = row.milestones[0].expected;
            return !expected ? '9999' : 'date' in expected ? expected.date : expected.season;
          };
          return when(a).localeCompare(when(b));
        }),
    [rows],
  );
  const unmatched = rows.filter((row) => row.match.status !== 'matched');
  const matched = rows.length - unmatched.length;

  if (!players.length) {
    return (
      <p className="rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5 text-sm text-slate-300">
        Add a baseball card to your collection or watchlist, and real news about that player shows up here.
      </p>
    );
  }

  const tabs: Array<{ id: View; label: string; count: number }> = [
    { id: 'news', label: 'News', count: news.length },
    { id: 'milestones', label: 'Milestones', count: milestones.length },
    { id: 'match', label: 'Check names', count: unmatched.length },
  ];
  const total = view === 'news' ? news.length : view === 'milestones' ? milestones.length : unmatched.length;

  return (
    <section aria-label="News about your players" className="rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Your players</h2>
          <p role="status" className="mt-1 text-xs text-brand-muted">
            {loading
              ? `Checking ${players.length} ${players.length === 1 ? 'player' : 'players'} with MLB…`
              : failed
                ? "MLB didn't answer, so there is no news to show right now."
                : `${matched} of ${players.length} players found${checkedAt ? ` · checked ${new Date(checkedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : ''}`}
          </p>
        </div>
        <button
          type="button"
          onClick={retry}
          disabled={loading}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-700 px-3 text-xs font-semibold text-white hover:border-brand-lime disabled:opacity-60"
        >
          <RefreshCw size={14} aria-hidden /> {failed ? 'Try again' : 'Check again'}
        </button>
      </div>

      {rows.length > 0 && (
        <>
          <div role="group" aria-label="Show" className="mt-4 flex flex-wrap gap-2">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={view === tab.id}
                onClick={() => {
                  setView(tab.id);
                  setShown(PAGE);
                }}
                className={`min-h-11 rounded-full border px-4 text-xs font-semibold ${
                  view === tab.id
                    ? 'border-brand-lime bg-brand-lime/10 text-brand-lime'
                    : 'border-slate-700 text-slate-300 hover:text-white'
                }`}
              >
                {tab.label} · {tab.count}
              </button>
            ))}
          </div>

          {view === 'news' && (
            <ul className="mt-4 space-y-3">
              {news.slice(0, shown).map(({ row, event, comps }) => (
                <li key={row.player.key} className="rounded-xl border border-slate-800 bg-brand-slate/30 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${EVENT_TONE[event.kind]}`}>
                      {EVENT_LABEL[event.kind]}
                    </span>
                    <span className="text-xs text-brand-muted">{longDay(event.date)}</span>
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-white">{row.player.name}</h3>
                  <p className="mt-0.5 text-sm text-slate-300">{event.text}</p>
                  {row.match.status === 'matched' && (
                    <p className="mt-1 text-xs text-brand-muted">
                      {row.match.profile.fullName}: {profileLine(row.match.profile)}
                      {' · '}
                      <button
                        type="button"
                        aria-label={`Wrong player for ${row.player.name}?`}
                        onClick={() => {
                          choose(row.player.key, ASK_WHICH_PLAYER);
                          setView('match');
                        }}
                        className="text-brand-lime underline-offset-2 hover:underline"
                      >
                        Wrong player?
                      </button>
                    </p>
                  )}
                  {row.events.length > 1 && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs text-slate-300">
                        {row.events.length - 1} more in the last year
                      </summary>
                      <ul className="mt-2 space-y-1">
                        {row.events.slice(1, 9).map((item) => (
                          <li key={`${item.date}-${item.kind}`} className="text-xs text-brand-muted">
                            {longDay(item.date)}: {item.text}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                    <p className="text-xs text-slate-300">
                      {holdingLine(row.player)}
                      {row.player.cards.length > 0 &&
                        (comps === 'after_news'
                          ? ' · you have a sale from after this'
                          : comps === 'before_news'
                            ? ' · your sold comps are older than this'
                            : ' · no sold comps entered')}
                    </p>
                    {row.player.cards.length > 0 && comps !== 'after_news' && (
                      <div className="flex flex-wrap gap-2">
                        {row.player.cards.slice(0, 3).map((card) => (
                          <button
                            key={card.id}
                            type="button"
                            onClick={() => setCompsCardId(card.id)}
                            className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs font-semibold text-white hover:border-brand-lime"
                          >
                            Reprice {card.year} {card.set} #{card.cardNumber}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              ))}
              {!news.length && !loading && (
                <li className="text-sm text-slate-300">No moves, injuries or debuts for your players in the last year.</li>
              )}
            </ul>
          )}

          {view === 'milestones' && (
            <ul className="mt-4 space-y-3">
              {milestones.slice(0, shown).map((row) => (
                <li key={row.player.key} className="rounded-xl border border-slate-800 bg-brand-slate/30 p-4">
                  <h3 className="text-sm font-semibold text-white">{row.player.name}</h3>
                  <ul className="mt-1 space-y-1">
                    {row.milestones.map((item) => (
                      <li key={item.label} className="text-sm text-slate-300">
                        <span className="font-semibold text-white">{item.label}</span>: {item.need} to go, likely{' '}
                        {milestoneWhen(item)}
                        <span className="text-xs text-brand-muted"> (at {item.pacePerSeason} a season)</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-brand-muted">{holdingLine(row.player)}</p>
                </li>
              ))}
              {!milestones.length && !loading && (
                <li className="text-sm text-slate-300">None of your players is within two seasons of a round number.</li>
              )}
              <li className="text-xs text-brand-muted">
                Dates assume the pace of the last two seasons. Injuries and playing time will move them.
              </li>
            </ul>
          )}

          {view === 'match' && (
            <ul className="mt-4 space-y-3">
              {unmatched.slice(0, shown).map((row) => (
                <PlayerMatcher key={row.player.key} row={row} onChoose={choose} />
              ))}
              {!unmatched.length && <li className="text-sm text-slate-300">Every name on your cards was found.</li>}
            </ul>
          )}

          {total > shown && (
            <button
              type="button"
              onClick={() => setShown((value) => value + PAGE)}
              className="mt-4 min-h-11 rounded-lg border border-slate-700 px-4 text-xs font-semibold text-white hover:border-brand-lime"
            >
              Show {Math.min(PAGE, total - shown)} more
            </button>
          )}
        </>
      )}
      <p className="mt-4 text-xs text-brand-muted">{PLAYER_WIRE_DISCLOSURE}</p>

      {compsCard && (
        <SoldCompsModal
          key={compsCard.id}
          card={compsCard}
          onClose={() => setCompsCardId(null)}
          onSave={(patch) => onSaveCard(compsCard.id, patch)}
        />
      )}
    </section>
  );
};

export default PlayerWirePanel;
