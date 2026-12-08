import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  WANT_LIST_DISCLOSURE,
  addWant,
  disableWantNotifications,
  enableWantNotifications,
  evaluateWantList,
  readWantList,
  readWantNotifyOptIn,
  recordWantHits,
  removeWant,
  wantDraftSchema,
  type WantHit,
  type WantItem,
} from '../lib/alerts/wantList';

const AS_OF = Date.now();

export default function WantList() {
  const [wants, setWants] = useState<WantItem[]>(() => readWantList());
  const [hits, setHits] = useState<WantHit[]>([]);
  const [player, setPlayer] = useState('');
  const [year, setYear] = useState('');
  const [setName, setSetName] = useState('');
  const [grade, setGrade] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notifyState, setNotifyState] = useState<'off' | 'on' | 'denied' | 'unsupported'>(
    readWantNotifyOptIn() ? 'on' : 'off',
  );

  useEffect(() => {
    const nextHits = evaluateWantList(wants, AS_OF);
    recordWantHits(nextHits);
    setHits(nextHits);
  }, [wants]);

  function apply(nextWants: WantItem[]) {
    setWants(nextWants);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = wantDraftSchema.safeParse({
      player,
      year: year.trim() === '' ? null : Number(year),
      setName,
      grade,
      maxPrice: Number(maxPrice),
    });
    if (!parsed.success) {
      setError('Enter a player and a max price above zero. Year, set, and grade are optional.');
      return;
    }
    setError(null);
    addWant(parsed.data);
    apply(readWantList());
    setPlayer('');
    setYear('');
    setSetName('');
    setGrade('');
    setMaxPrice('');
  }

  async function onEnable() {
    const result = await enableWantNotifications();
    if (result === 'granted') setNotifyState('on');
    else if (result === 'unsupported') setNotifyState('unsupported');
    else setNotifyState('denied');
  }

  return (
    <article className="mx-auto max-w-3xl space-y-8">
      <header className="space-y-3">
        <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo tape</p>
        <h1 className="font-bebas text-5xl tracking-wider text-white">Want list</h1>
        <p className="text-sm leading-relaxed text-slate-300">{WANT_LIST_DISCLOSURE}</p>
        <p className="text-sm text-slate-400">
          Hits also land in <Link className="text-brand-lime" to="/alerts">Alerts</Link>.
        </p>
      </header>

      <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
        <h2 className="text-lg font-semibold text-white">Add a card</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm text-slate-300">
            Player
            <input
              value={player}
              onChange={(event) => setPlayer(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              required
            />
          </label>
          <label className="block text-sm text-slate-300">
            Max price
            <input
              value={maxPrice}
              onChange={(event) => setMaxPrice(event.target.value)}
              inputMode="decimal"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              required
            />
          </label>
          <label className="block text-sm text-slate-300">
            Grade
            <input
              value={grade}
              onChange={(event) => setGrade(event.target.value)}
              placeholder="PSA 10"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </label>
          <label className="block text-sm text-slate-300">
            Year
            <input
              value={year}
              onChange={(event) => setYear(event.target.value)}
              inputMode="numeric"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </label>
          <label className="block text-sm text-slate-300 sm:col-span-2">
            Set
            <input
              value={setName}
              onChange={(event) => setSetName(event.target.value)}
              placeholder="Prizm"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </label>
        </div>
        {error ? <p className="text-sm text-rose-300">{error}</p> : null}
        <button type="submit" className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-lime px-4 text-sm font-bold text-brand-charcoal">
          Save want
        </button>
      </form>

      <section className="space-y-3" aria-label="Saved wants">
        <h2 className="text-lg font-semibold text-white">Saved</h2>
        {wants.length === 0 ? <p className="text-sm text-slate-400">No wants yet.</p> : null}
        <ul className="space-y-2">
          {wants.map((want) => (
            <li key={want.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 px-4 py-3">
              <p className="text-sm text-slate-200">
                {want.player}
                {want.year ? ` ${want.year}` : ''} {want.setName} {want.grade} · max ${Math.round(want.maxPrice).toLocaleString('en-US')}
              </p>
              <button
                type="button"
                className="inline-flex min-h-[44px] items-center text-sm text-slate-300"
                onClick={() => apply(removeWant(want.id))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3" aria-label="Want alerts" data-testid="want-hits">
        <h2 className="text-lg font-semibold text-white">Alerts</h2>
        {hits.length === 0 ? (
          <p className="text-sm text-slate-400">No demo deal or comp is at or under a saved max.</p>
        ) : (
          <ul className="space-y-2">
            {hits.map((hit) => (
              <li key={hit.id} className="rounded-xl border border-slate-800 bg-brand-charcoal/60 p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo tape</p>
                <p className="mt-1 text-sm font-semibold text-white">{hit.title}</p>
                <p className="mt-1 text-sm text-slate-300">{hit.description}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-800 p-5">
        <h2 className="text-lg font-semibold text-white">On this device</h2>
        <p className="text-sm text-slate-400">
          Installed-app notifications stay off until you tap. This does not register a push server.
        </p>
        {notifyState === 'on' ? (
          <p className="text-sm text-brand-lime">On for this device.</p>
        ) : (
          <p className="text-sm text-slate-300">
            {notifyState === 'denied' ? 'This browser did not allow notifications.' : null}
            {notifyState === 'unsupported' ? 'This browser has no Notification API.' : null}
            {notifyState === 'off' ? 'Off until you allow them.' : null}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-brand-lime px-4 text-sm font-bold text-brand-lime"
            onClick={() => void onEnable()}
          >
            Turn on alerts on this device
          </button>
          <button
            type="button"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-700 px-4 text-sm text-slate-300"
            onClick={() => {
              disableWantNotifications();
              setNotifyState('off');
            }}
          >
            Turn off
          </button>
        </div>
      </section>
    </article>
  );
}
