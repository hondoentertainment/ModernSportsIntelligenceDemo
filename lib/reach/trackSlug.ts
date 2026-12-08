/** Slug carried on the signup link. Rejects anything that is not a public-card slug. */
export function trackQuerySlug(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const value = raw.trim();
  if (value.length < 1 || value.length > 96) return null;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) return null;
  return value;
}
