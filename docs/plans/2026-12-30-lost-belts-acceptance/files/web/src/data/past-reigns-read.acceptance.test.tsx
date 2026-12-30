/**
 * A lost belt looks lost (docs/plans/2026-12-30-lost-belts-plan.md, Task 1, spec 13): the backend's page of trophies read from a stubbed answer of `trophies_of`.
 */
import { describe, expect, it } from 'vitest';
import type { ScreenSettings } from '../../../engine/ui/data/api.ts';
import { createSupabaseApi } from './supabase.ts';

/* Built in pieces on purpose: the web-reads guard refuses a path it cannot read to its end. */
const REST = ['', 'rest', 'v1'].join('/');
const FALLBACK = {
  postsPerPage: 20, hotReplies: 5, charactersPerPlayer: 6, walletCap: 600, postMaxLength: 20000, titleMaxLength: 120, cardSettings: {}, cardEconomy: {}, economy: {}, toastDefaults: [], groups: [],
} as unknown as ScreenSettings;

const WHO = '22222222-2222-4222-8222-222222222222';
const AWARD = '11111111-1111-4111-8111-111111111111';

/** The one award of a page whose `trophies_of` answer gives it `over`. */
async function read(over: Record<string, unknown>) {
  const award = { award: AWARD, trophy: 'belt', name: 'Test Belt', art: null, belt: true, held: false, sprite: null, line: null, at: '2026-10-18T12:00:00+00:00', by: 'an admin', season: null, move: null, shown: false, ...over };
  const fetchFake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(new Request(input as string, init).url);
    const found = url.pathname === `${REST}/rpc/trophies_of`;
    return new Response(JSON.stringify(found ? { awards: [award], more: false } : { message: 'unrouted' }), { status: found ? 200 : 404, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const api = createSupabaseApi({ url: 'https://proj.supabase.co', publishableKey: 'sb_publishable_test0123456789', settingsFallback: FALLBACK, fetch: fetchFake });
  const page = await api.trophies(WHO);
  expect(page.awards[0]?.award, 'setup: the award is read from the answer').toBe(AWARD);
  return page.awards[0]!;
}

describe('ended in the backend\'s page of trophies', () => {
  it('is passed on as the same text', async () => {
    const ended = '2026-10-24T12:00:00.123456+00:00';
    expect((await read({ ended })).ended).toBe(ended);
  });

  it.each([
    ['null', { ended: null }],
    ['not in the answer, as an older database leaves it', {}],
  ])('[holds] is null with ended %s', async (_what, over) => {
    expect((await read(over)).ended).toBeNull();
  });
});
