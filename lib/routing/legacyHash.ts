/**
 * Legacy HashRouter bookmarks look like `/#/analyst` or `/#/c/slug?x=1`.
 * Browser history owns the path now. Fragments that are not a route
 * (`#access_token=…` from the implicit OAuth grant) stay untouched.
 */
export function legacyHashToPath(hash: string): string | null {
  if (!hash.startsWith('#/')) return null;
  const next = hash.slice(1);
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null;
  if (next.includes('://') || next.includes('\\')) return null;
  for (let i = 0; i < next.length; i += 1) {
    const code = next.charCodeAt(i);
    if (code < 32 || code === 127) return null;
  }
  return next;
}
