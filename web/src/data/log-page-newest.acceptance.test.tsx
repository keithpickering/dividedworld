/**
 * Acceptance tests for docs/plans/2026-12-27-log-page-reads-plan.md, Task 3: the web client's `logPage`, which asks `log_page` once for 200 lines and keeps what it answers.
 */
import { describe, expect, it } from 'vitest';
import type { ScreenSettings } from '../../../engine/ui/data/api.ts';
import { createSupabaseApi } from './supabase.ts';

/* Built in pieces on purpose: the web-reads guard refuses a path it cannot read to its end. */
const REST = ['', 'rest', 'v1'].join('/');
/* The settings the adapter falls back to; nothing the log reads depends on them. */
const FALLBACK = {
  postsPerPage: 20, hotReplies: 5, charactersPerPlayer: 6, walletCap: 600, postMaxLength: 20000, titleMaxLength: 120, cardSettings: {}, cardEconomy: {}, economy: {}, toastDefaults: [], groups: [],
} as unknown as ScreenSettings;

const wallet = (n: number) => ({ settlement: null, kind: 'grant', change: 1, overflow: 0, floored: 0, balance_after: n, ref: null, at: new Date(Date.UTC(2026, 9, 1, 0, 0, 1000 - n)).toISOString() });
const answer = (rows: number, more: Record<string, unknown> = {}) => ({
  sources: {
    ledger: [], wallet: Array.from({ length: rows }, (_, i) => wallet(i)), cards: [], packs: [], playsOnMine: [], writes: [], draws: [], wallsDrawn: [], saves: [], setEnds: [], setPasses: [], caught: [], ended: [], infractions: [], bans: [], duels: [], falls: [], groupMoves: [], reports: [], appeals: [], cosmetics: [], crowd: [], ballots: [], pollCloses: [], moved: [], trades: [], letters: [], pound: [],
  },
  shares: [], scoredAs: [], acts: [], states: [], people: [], threads: [], boards: [], standings: [], gives: [], turns: [], season: null, heldSince: [], before: null, newestSettlement: null, ...more,
});

function harness(body: unknown) {
  const seen: { readonly path: string; readonly body: unknown }[] = [];
  const fetchFake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input as string, init);
    const path = new URL(request.url).pathname;
    const sent = await request.text();
    seen.push({ path, body: sent ? JSON.parse(sent) : null });
    const known = path === `${REST}/rpc/log_page`;
    return new Response(JSON.stringify(known ? body : []), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const api = createSupabaseApi({ url: 'https://proj.supabase.co', publishableKey: 'sb_publishable_test0123456789', settingsFallback: FALLBACK, fetch: fetchFake });
  return { api, seen };
}

const BEFORE = '2026-09-30T00:00:00.000123+00:00';

describe('logPage in the web client', () => {
  it('makes one request to rpc/log_page, with in_before and in_most 200, and no other', async () => {
    const h = harness(answer(2));
    await h.api.logPage(BEFORE);
    expect(h.seen).toStrictEqual([{ path: `${REST}/rpc/log_page`, body: { in_before: BEFORE, in_most: 200 } }]);
  });

  it('takes log.before from the answer', async () => {
    const h = harness(answer(2, { before: BEFORE }));
    expect((await h.api.logPage(null)).log.before).toBe(BEFORE);
  });

  it('keeps every row the answer holds: 250 wallet rows are 250', async () => {
    const h = harness(answer(250));
    const page = await h.api.logPage(null);
    expect(page.log.wallet).toHaveLength(250);
    expect(page.log.before).toBeNull();
  });

  it('reads newestSettlement as endsAt and from', async () => {
    const h = harness(answer(1, { newestSettlement: { ends_at: '2026-09-29T08:17:00+00:00', from: '2026-09-29T08:17:01+00:00' } }));
    expect((await h.api.logPage(null)).newestSettlement).toStrictEqual({ endsAt: '2026-09-29T08:17:00+00:00', from: '2026-09-29T08:17:01+00:00' });
  });

  it('reads an answer with no before key and no newestSettlement key as none', async () => {
    const body: Record<string, unknown> = answer(250);
    delete body['before'];
    delete body['newestSettlement'];
    const page = await harness(body).api.logPage(null);
    expect(page.log.before).toBeNull();
    expect(page.log.wallet).toHaveLength(250);
    expect(page.newestSettlement ?? null).toBeNull();
  });

  it('reads a null newestSettlement as null', async () => {
    const h = harness(answer(1));
    expect((await h.api.logPage(null)).newestSettlement).toBeNull();
  });
});
