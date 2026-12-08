import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIELD_CACHE_URL, readOfflineFieldCache } from '../../lib/shows/offlineFieldRead';

describe('offline field cache', () => {
  it('parses the precached snapshot and rejects a bad payload', async () => {
    const file = JSON.parse(readFileSync('public/offline/field-cache.json', 'utf8')) as unknown;
    const fetchOk = (async () => ({ ok: true, json: async () => file })) as unknown as typeof fetch;
    const cache = await readOfflineFieldCache(fetchOk);
    expect(cache?.shows.map((row) => row.name)).toContain('NYC Monthly Card Meetup');
    expect(cache?.collection.map((row) => row.player)).toContain('Riley Greene');

    const fetchBad = (async () => ({ ok: true, json: async () => ({ kind: 'nope' }) })) as unknown as typeof fetch;
    expect(await readOfflineFieldCache(fetchBad)).toBeNull();
    const fetchDown = (async () => ({ ok: false, json: async () => file })) as unknown as typeof fetch;
    expect(await readOfflineFieldCache(fetchDown)).toBeNull();
    const fetchThrow = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await readOfflineFieldCache(fetchThrow)).toBeNull();
    expect(FIELD_CACHE_URL).toBe('/offline/field-cache.json');
  });

  it('keeps installable shortcuts and the service worker cache for the snapshot', () => {
    const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8')) as {
      icons: { sizes: string }[];
      shortcuts: { name: string; url: string }[];
    };
    expect(manifest.icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(manifest.shortcuts.map((shortcut) => shortcut.name)).toEqual(['Scan', 'Show mode', 'Collection']);
    expect(manifest.shortcuts.map((shortcut) => shortcut.url)).toEqual([
      '/#/card-show-mode?camera=1',
      '/#/card-show-mode',
      '/#/collection',
    ]);
    const worker = readFileSync('public/sw.js', 'utf8');
    expect(worker).toContain("const CACHE_VERSION = 'msi-v7'");
    expect(worker).toContain('/offline/field-cache.json');
  });
});
