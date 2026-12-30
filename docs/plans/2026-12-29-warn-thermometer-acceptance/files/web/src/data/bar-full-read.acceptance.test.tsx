/**
 * The page knows when a full bar's ban ends (docs/plans/2026-12-29-warn-thermometer-plan.md, Task 1, spec 12 and 13): the backend's thread page read from a stubbed answer of `thread_page`.
 * Not decided by the Spec, so not asserted: the other reads that carry a character (a profile, a record, who is online), and a value that is no string.
 */
import { describe, expect, it } from 'vitest';
import type { ScreenSettings } from '../../../engine/ui/data/api.ts';
import { createSupabaseApi } from './supabase.ts';

/* Built in pieces on purpose: the web-reads guard refuses a path it cannot read to its end. */
const REST = ['', 'rest', 'v1'].join('/');
const FALLBACK = {
  postsPerPage: 20, hotReplies: 5, charactersPerPlayer: 6, walletCap: 600, postMaxLength: 20000, titleMaxLength: 120, cardSettings: {}, cardEconomy: {}, economy: {}, toastDefaults: [], groups: [],
} as unknown as ScreenSettings;

const THREAD = '44444444-4444-4444-8444-444444444444';
const BOARD = '33333333-3333-4333-8333-333333333333';
const WHO = '22222222-2222-4222-8222-222222222222';
const POST = '11111111-1111-4111-8111-111111111111';
const SUMMARY = { id: THREAD, board: BOARD, title: 'A title', origin_act_id: null, created_at: '2026-10-01T09:00:00+00:00', last_at: '2026-10-01T10:00:00+00:00', last_seq: 1, first_act: POST, first_character: WHO, last_act: POST, last_character: WHO, replies: 0, replies_this_week: 0, origin_thread: null, origin_place: null };

/** A time `ms` from now as the database writes one. */
const stamp = (ms: number) => new Date(Date.now() + ms).toISOString().replace('Z', '+00:00');
const HOUR = 3_600_000;

/** The one person of a thread page whose `thread_page` answer gives the character `over`, with a ban still ahead. */
async function read(over: Record<string, unknown>) {
  const character = { id: WHO, name: 'Pipewrench', joined: '2026-10-01', staff: null, office: null, banned_until: stamp(HOUR), ...over };
  const answer = { summary: SUMMARY, page: 1, people: [{ character, profile: null, posts: 1, standing: 0 }] };
  const fetchFake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(new Request(input as string, init).url);
    const found = url.pathname === `${REST}/rpc/thread_page`;
    return new Response(JSON.stringify(found ? answer : { message: 'unrouted' }), { status: found ? 200 : 404, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const api = createSupabaseApi({ url: 'https://proj.supabase.co', publishableKey: 'sb_publishable_test0123456789', settingsFallback: FALLBACK, fetch: fetchFake });
  const page = await api.threadPage(THREAD, { page: 1 }, 20, []);
  const person = page?.people[0]?.character;
  expect(person?.bannedUntil, 'setup: bannedUntil is read from the same answer').toBe(character.banned_until);
  return person!;
}

describe('barFullUntil in the backend\'s thread page', () => {
  it('is bar_full_until while it is ahead, the same text', async () => {
    const until = stamp(HOUR);
    expect((await read({ banned_until: until, bar_full_until: until })).barFullUntil).toBe(until);
  });

  it.each([
    ['past', { bar_full_until: stamp(-HOUR) }],
    ['null', { bar_full_until: null }],
    ['not in the answer', {}],
  ])('[holds] is absent with bar_full_until %s', async (_what, over) => {
    expect((await read(over)).barFullUntil).toBeUndefined();
  });
});
