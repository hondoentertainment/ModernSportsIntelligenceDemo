import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { legacyHashToPath } from '../lib/routing/legacyHash';

/** Sends `/#/path` bookmarks to `/path` after the shell has loaded. */
export default function LegacyHashRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    const go = () => {
      const next = legacyHashToPath(window.location.hash);
      if (!next) return;
      navigate(next, { replace: true });
    };
    go();
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, [navigate]);
  return null;
}
