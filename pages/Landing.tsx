import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import PublicMeta from '../components/PublicMeta';
import { joinWaitlist } from '../lib/growth/waitlist';
import { landingMeta } from '../lib/reach/publicMeta';

const meta = landingMeta();

export default function Landing() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setMessage(null);
    setError(null);
    const result = await joinWaitlist(email);
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setEmail('');
    setMessage(result.message);
  };

  return (
    <div className="min-h-screen bg-brand-charcoal text-slate-200">
      <PublicMeta meta={meta} />
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5 md:px-8">
        <Link to="/" className="font-bebas text-3xl tracking-wider text-white">MSI</Link>
        <nav aria-label="Public" className="flex flex-wrap justify-end gap-4 text-xs font-semibold uppercase tracking-widest">
          <Link to="/how-we-price" className="text-slate-300 hover:text-white">How we price</Link>
          <Link to="/market-brief" className="text-slate-300 hover:text-white">Brief</Link>
          <Link to="/c" className="text-slate-300 hover:text-white">Cards</Link>
          <Link to="/login" className="text-brand-lime hover:text-white">Open the app</Link>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl space-y-10 px-4 pb-20 md:px-8">
        <p role="status" className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo</p>
        <div className="space-y-4">
          <h1 className="font-bebas text-6xl tracking-wide text-white sm:text-7xl">Modern Sports Intelligence</h1>
          <p className="max-w-2xl text-lg leading-relaxed text-slate-300">
            A free card desk with the pricing method in the open. Show tools run on a seeded tape.
            You can read a demo estimate with no account.
          </p>
        </div>
        <ul className="grid gap-4 md:grid-cols-3">
          <li className="rounded-2xl border border-slate-800 bg-slate-950/50 p-5">
            <h2 className="text-sm font-black uppercase tracking-widest text-white">Transparent method</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Confidence is 1 to 5. Kept comps and dropped outliers are labeled demo estimates.
              <Link to="/how-we-price" className="mt-2 block text-brand-lime">Read how we price</Link>
            </p>
          </li>
          <li className="rounded-2xl border border-slate-800 bg-slate-950/50 p-5">
            <h2 className="text-sm font-black uppercase tracking-widest text-white">Show tools</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Scan, collection, value confidence, deals, and the analyst are in the demo.
              They use the seeded tape in this browser.
            </p>
          </li>
          <li className="rounded-2xl border border-slate-800 bg-slate-950/50 p-5">
            <h2 className="text-sm font-black uppercase tracking-widest text-white">Free, no account</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Public card pages and the weekly brief are open.
              <Link to="/login" className="mt-2 block text-brand-lime">Open the app</Link>
            </p>
          </li>
        </ul>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-400">
          This demo does not connect to Market Movers, Card Ladder, or Sports Card Investor.
          It does not claim those products as a live feed.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link to="/login" className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-lime px-4 py-2 text-sm font-black uppercase tracking-widest text-brand-charcoal">
            Try the demo
          </Link>
          <Link to="/market-brief" className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-700 px-4 py-2 text-sm font-bold text-slate-100">
            Weekly brief
          </Link>
          <Link to="/c" className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-700 px-4 py-2 text-sm font-bold text-slate-100">
            Demo cards
          </Link>
        </div>
        <form onSubmit={(event) => void submit(event)} className="max-w-xl space-y-3 rounded-2xl border border-slate-800 p-5">
          <h2 className="text-sm font-black uppercase tracking-widest text-white">Waitlist</h2>
          <p className="text-sm leading-relaxed text-slate-400">
            Leave an email if you want a note when a sold-comp feed is real. This demo does not send email.
          </p>
          <label className="block text-xs font-bold uppercase tracking-widest text-slate-400" htmlFor="waitlist-email">
            Email
          </label>
          <input
            id="waitlist-email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white"
          />
          <button
            type="submit"
            disabled={pending}
            className="min-h-[44px] rounded-xl bg-brand-lime px-4 py-2 text-xs font-black uppercase tracking-widest text-brand-charcoal disabled:opacity-60"
          >
            {pending ? 'Saving…' : 'Join the waitlist'}
          </button>
          {message && <p className="text-sm text-emerald-300" role="status">{message}</p>}
          {error && <p className="text-sm text-rose-300" role="alert">{error}</p>}
        </form>
      </main>
    </div>
  );
}
