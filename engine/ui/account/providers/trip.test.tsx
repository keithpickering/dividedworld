import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { forgetTrip, leave, noteTrip, tripKept, TRIP_MS, type Trip } from './trip.ts';

const trip: Trip = { hold: 'h', provider: 'discord', purpose: 'connect', page: '/settings?section=account', next: null, at: 1_000 };

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('the note of a trip', () => {
  test('is read back within ten minutes, and removed once older, dated ahead or misshapen', () => {
    noteTrip(localStorage, trip);
    expect(tripKept(localStorage, 1_000 + TRIP_MS)).toEqual(trip);
    expect(tripKept(localStorage, 1_001 + TRIP_MS)).toBeNull();
    expect(localStorage.length).toBe(0);
    noteTrip(localStorage, trip);
    expect(tripKept(localStorage, 999)).toBeNull();
    expect(localStorage.length).toBe(0);
    for (const bad of ['{', 'null', JSON.stringify({ ...trip, hold: '' }), JSON.stringify({ ...trip, provider: 'x' }), JSON.stringify({ ...trip, provider: ['discord'] }), JSON.stringify({ ...trip, purpose: 'x' })]) {
      localStorage.setItem('kb-connect-trip', bad);
      expect(tripKept(localStorage, 1_000), bad).toBeNull();
    }
  });
  test('keeps a path only where it is one on this site', () => {
    for (const [given, kept] of [['/b/general', '/b/general'], ['https://evil.example/x', null], ['//evil.example', null]] as const) {
      localStorage.setItem('kb-connect-trip', JSON.stringify({ ...trip, next: given, page: given }));
      const read = tripKept(localStorage, 1_000);
      expect(read?.next, given).toBe(kept);
      expect(read?.page, given).toBe(kept ?? '/');
    }
  });
  test('is nothing where storage throws', () => {
    const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => { throw new Error('no'); } } as unknown as Storage;
    expect(() => noteTrip(broken, trip)).not.toThrow();
    expect(tripKept(broken, 1_000)).toBeNull();
    expect(() => forgetTrip(broken)).not.toThrow();
  });
});

describe('leaving for the provider', () => {
  const go = () => { const assign = vi.fn(); const navigate = vi.fn(); vi.stubGlobal('location', { href: 'https://board.test/settings', origin: 'https://board.test', assign }); return { assign, navigate }; };
  test('an address on this site goes through the router', () => {
    const { assign, navigate } = go();
    expect(leave('https://board.test/connect?state=a&code=b', navigate)).toBe(true);
    expect(leave('/connect?state=c', navigate)).toBe(true);
    expect(navigate.mock.calls).toEqual([['/connect?state=a&code=b'], ['/connect?state=c']]);
    expect(assign).not.toHaveBeenCalled();
  });
  test('any other http address is left for, and nothing else', () => {
    const { assign, navigate } = go();
    expect(leave('https://discord.example/oauth2', navigate)).toBe(true);
    expect(assign).toHaveBeenCalledWith('https://discord.example/oauth2');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'discord://x', 'http://[']) expect(leave(bad, navigate), bad).toBe(false);
    expect(assign).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });
});
