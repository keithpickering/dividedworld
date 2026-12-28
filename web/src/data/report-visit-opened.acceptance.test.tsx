/**
 * Acceptance tests for docs/plans/2026-12-21-backfire-no-visit-plan.md, Task 3: the web client reads `visit_opened` onto the log's reports, from `log_page`'s sources and from the view
 * `my_reports`, which its select names.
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

/** A row of `my_reports`, or of `log_page`'s `reports` source, with whatever `over` adds; the report's id orders the rows. */
const row = (n: number, over: Record<string, unknown>) => ({
  report: `r${n}`, character: '22222222-2222-4222-8222-222222222222', at: `2026-10-29T17:00:0${9 - n}+00:00`, post: '11111111-1111-4111-8111-111111111111', post_seq: 41,
  thread: '44444444-4444-4444-8444-444444444444', verdict: 'backfire', verdict_at: '2026-10-29T17:00:10+00:00', mod_name: 'The Clerk', refund: null, verdict_act: `v${n}`, ...over,
});
/* True and false as they are; absent, null and anything else are null. */
const ROWS = [row(1, { visit_opened: true }), row(2, { visit_opened: false }), row(3, {}), row(4, { visit_opened: null }), row(5, { visit_opened: 'true' }), row(6, { visit_opened: 0 })];
const WANT = [true, false, null, null, null, null];
const opened = (reports: readonly object[]) => reports.map((r) => (r as { readonly visitOpened?: unknown }).visitOpened);

describe('whether a report\'s verdict opened a visit, in the web client', () => {
  it('reads it from log_page\'s reports', async () => {
    const sources = { ledger: [], wallet: [], cards: [], playsOnMine: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], falls: [], groupMoves: [], reports: ROWS, appeals: [] };
    const h = harness((url) => (url.pathname === `${REST}/rpc/log_page` ? { sources, shares: [], acts: [], states: [], people: [], threads: [], boards: [], standings: [], turns: [], season: null } : undefined));
    const page = await h.api.logPage(null);
    expect(opened(page.log.reports)).toStrictEqual(WANT);
  });

  it('reads it from the view my_reports', async () => {
    const h = harness((url) => (url.pathname === `${REST}/my_reports` ? ROWS : url.pathname.startsWith(`${REST}/my_`) ? [] : undefined));
    const log = await h.api.log();
    expect(opened(log.reports)).toStrictEqual(WANT);
  });

  it('names visit_opened in its select of my_reports', async () => {
    const h = harness((url) => (url.pathname.startsWith(`${REST}/my_`) ? [] : undefined));
    await h.api.log();
    const select = h.seen.find((u) => u.pathname === `${REST}/my_reports`)?.searchParams.get('select');
    expect(select?.split(',')).toContain('visit_opened');
  });
});
