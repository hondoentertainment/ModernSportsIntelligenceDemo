/**
 * Offline read of a demo collection snapshot and the seeded show list.
 * The service worker precaches FIELD_CACHE_URL. This module only parses it.
 */
import { z } from 'zod';

export const FIELD_CACHE_URL = '/offline/field-cache.json';

export const OFFLINE_FIELD_DISCLOSURE =
  'Demo snapshot saved on this device for offline read. Not a live show calendar and not a live collection feed.';

const cacheSchema = z
  .object({
    kind: z.literal('msi-field-cache'),
    disclosure: z.string().min(1).max(240),
    collection: z
      .array(
        z
          .object({
            id: z.string().min(1).max(80),
            player: z.string().min(1).max(120),
            year: z.number().int(),
            set: z.string().min(1).max(120),
            grade: z.string().min(1).max(40),
          })
          .strict(),
      )
      .max(40),
    shows: z
      .array(
        z
          .object({
            id: z.string().min(1).max(80),
            name: z.string().min(1).max(160),
            city: z.string().min(1).max(80),
            state: z.string().min(1).max(40),
          })
          .strict(),
      )
      .max(40),
  })
  .strict();

export type OfflineFieldCache = z.infer<typeof cacheSchema>;

export async function readOfflineFieldCache(
  fetchImpl: typeof fetch = fetch,
): Promise<OfflineFieldCache | null> {
  try {
    const response = await fetchImpl(FIELD_CACHE_URL);
    if (!response.ok) return null;
    const parsed = cacheSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
