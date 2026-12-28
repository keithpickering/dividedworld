/**
 * Acceptance tests for Task 3 of the Aura multiplier plan: the web client reads what the open window counts by from `boot`, and what each
 * settlement counted by from `log_page`'s ledger rows. Written from the Spec before the code.
 */
import { describe, expect, it } from 'vitest';
import type { ScreenSettings } from '../../../engine/ui/data/api.ts';
import { createSupabaseApi } from './supabase.ts';

/* Built in pieces on purpose: the web-reads guard refuses a path it cannot read to its end. */
const REST = ['', 'rest', 'v1'].join('/');
/* The settings the adapter falls back to; nothing these reads answer depends on them. */
const FALLBACK = {
  postsPerPage: 20, hotReplies: 5, charactersPerPlayer: 6, walletCap: 600, postMaxLength: 20000, titleMaxLength: 120, cardSettings: {}, cardEconomy: {}, economy: {}, toastDefaults: [], groups: [],
} as unknown as ScreenSettings;

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

function harness(router: (url: URL) => unknown) {
  const seen: URL[] = [];
  const fetchFake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(new Request(input as string, init).url);
    seen.push(url);
    const body = router(url);
    return body === undefined ? new Response('{"message":"unrouted"}', { status: 404, headers: { 'content-type': 'application/json' } }) : json(body);
  }) as typeof fetch;
  const api = createSupabaseApi({ url: 'https://proj.supabase.co', publishableKey: 'sb_publishable_test0123456789', settingsFallback: FALLBACK, fetch: fetchFake });
  return { api, seen };
}

describe('what the open window counts by, from boot', () => {
  const boot = async (over: Record<string, unknown>) => {
    const h = harness((url) => (url.pathname === `${REST}/rpc/boot` ? { account: 'u-1', nextSettlementAt: null, lastSettledAt: null, newestSettlement: null, ...over } : undefined));
    return (await h.api.boot()) as { readonly auraMultiplier?: number | null };
  };

  it.each([1.85, 1, 0.6])('answers %s where the payload has it', async (multiplier) => {
    expect((await boot({ auraMultiplier: multiplier })).auraMultiplier).toBe(multiplier);
  });

  it('answers null where the payload has no such field', async () => {
    expect((await boot({})).auraMultiplier).toBeNull();
  });

  it('answers null where the payload has null', async () => {
    expect((await boot({ auraMultiplier: null })).auraMultiplier).toBeNull();
  });

  it.each(['1.5', true])('answers null where the payload has %j, which is not a number', async (multiplier) => {
    expect((await boot({ auraMultiplier: multiplier })).auraMultiplier).toBeNull();
  });
});

const PIPE = '22222222-2222-4222-8222-222222222222';
/** One ledger row for each of three settlements, newest first: one that counted by 1.5, one with a null, and one with no such column. */
const ledger = [[9, 30, { multiplier: 1.5 }], [8, 29, { multiplier: null }], [7, 28, {}]].map(([settlement, day, over]) => ({
  settlement, starts_at: `2026-10-${(day as number) - 1}T08:17:00+00:00`, ends_at: `2026-10-${day as number}T08:17:00+00:00`, character: PIPE, reason: 'heel.drewHeat', amount: 20,
  shares_kept: true, params: null, ...(over as object),
}));
const counted = (settlements: readonly object[]) => settlements.map((s) => (s as { readonly multiplier?: number | null }).multiplier ?? null);

describe('what each settlement counted by, in the log', () => {
  it('reads it from log_page\'s ledger rows', async () => {
    const sources = { ledger, wallet: [], cards: [], playsOnMine: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], falls: [], groupMoves: [], reports: [], appeals: [] };
    const h = harness((url) => (url.pathname === `${REST}/rpc/log_page` ? { sources, shares: [], acts: [], states: [], people: [], threads: [], boards: [], standings: [], turns: [], season: null } : undefined));
    const page = await h.api.logPage(null);
    expect(counted(page.log.settlements)).toStrictEqual([1.5, null, null]);
  });

  it('reads a multiplier that is not a number as none [holds]', async () => {
    const odd = ['1.5', true, {}].map((multiplier, n) => ({ ...ledger[0]!, settlement: 9 - n, ends_at: `2026-10-${30 - n}T08:17:00+00:00`, multiplier }));
    const sources = { ledger: odd, wallet: [], cards: [], playsOnMine: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], falls: [], groupMoves: [], reports: [], appeals: [] };
    const h = harness((url) => (url.pathname === `${REST}/rpc/log_page` ? { sources, shares: [], acts: [], states: [], people: [], threads: [], boards: [], standings: [], turns: [], season: null } : undefined));
    const page = await h.api.logPage(null);
    expect(page.log.settlements.map((x) => (x as { readonly multiplier?: unknown }).multiplier ?? null)).toStrictEqual([null, null, null]);
  });
});
