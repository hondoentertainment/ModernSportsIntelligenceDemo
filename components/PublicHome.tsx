import { lazy, Suspense, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { PageLoadingFallback } from './LazyLoadFallback';

const Landing = lazy(() => import('../pages/Landing.tsx'));

/** Logged-out `/` is the marketing page. Every other path keeps the app gate. */
export default function PublicHome({ app }: { app: ReactNode }) {
  const { pathname } = useLocation();
  const { user, loading } = useAuth();
  if (pathname !== '/') return <>{app}</>;
  if (loading) {
    return <div className="min-h-screen bg-brand-charcoal" role="status" aria-label="Loading" />;
  }
  if (!user) {
    return (
      <Suspense fallback={<PageLoadingFallback />}>
        <Landing />
      </Suspense>
    );
  }
  return <>{app}</>;
}
