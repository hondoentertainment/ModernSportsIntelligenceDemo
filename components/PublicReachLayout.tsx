import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** Chrome for public routes that sit outside the signed-in shell. */
export default function PublicReachLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-brand-charcoal text-slate-200">
      <header className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-5 md:px-8">
        <Link to="/c" className="font-bebas text-3xl tracking-wider text-white">
          MSI
        </Link>
        <nav aria-label="Public" className="flex gap-4 text-xs font-semibold uppercase tracking-widest">
          <Link to="/" className="text-slate-300 hover:text-white">
            Home
          </Link>
          <Link to="/how-we-price" className="text-slate-300 hover:text-white">
            Pricing
          </Link>
          <Link to="/market-brief" className="text-slate-300 hover:text-white">
            Brief
          </Link>
          <Link to="/login" className="text-slate-300 hover:text-white">
            Demo
          </Link>
          <Link to="/signup" className="text-brand-lime hover:text-white">
            Sign up
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-16 md:px-8">{children}</main>
    </div>
  );
}
