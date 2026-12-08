import { describe, expect, it } from 'vitest';
import { legacyHashToPath } from '../../lib/routing/legacyHash';

describe('legacyHashToPath', () => {
  it('turns a hash bookmark into a clean path', () => {
    expect(legacyHashToPath('#/analyst')).toBe('/analyst');
    expect(legacyHashToPath('#/c/riley?track=1')).toBe('/c/riley?track=1');
    expect(legacyHashToPath('#/')).toBe('/');
  });

  it('leaves OAuth fragments and other non-routes alone', () => {
    expect(legacyHashToPath('#access_token=abc&type=recovery')).toBeNull();
    expect(legacyHashToPath('')).toBeNull();
    expect(legacyHashToPath('#')).toBeNull();
    expect(legacyHashToPath('#//evil.example')).toBeNull();
    expect(legacyHashToPath('#/https://evil.example')).toBeNull();
    expect(legacyHashToPath('#/\\evil')).toBeNull();
  });
});
