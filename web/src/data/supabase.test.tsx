/**
 * The Supabase adapter, driven with a fake `fetch` that records every request and answers in the
 * shapes PostgREST and the edge functions answer in. Every assertion is on the request the adapter
 * sends and the answer it returns. Realtime is checked through an injected client stub: the socket
 * itself is not driven (the channel the adapter opens, how it authorizes it and what it does with
 * a broadcast are).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALLOWED_READS, ALLOWED_RPCS as GUARD_RPCS } from '../../../tools/check-web-reads.mjs';
import { failureKind, LOST_ANSWER, NOT_RUN, NOT_SENT } from '../../../engine/ui/data/api.ts';
import { ONCE } from '../../../engine/rules/actions.ts';
import type { Act, KayfaApi, ScreenSettings, ThreadSummary, Unanswered } from '../../../engine/ui/data/api.ts';
import { ENGINE_DEFAULT_PRONOUNS, PRONOUN_PRESETS } from '../../../engine/rules/pronouns.ts';
import { createSupabaseApi } from './supabase.ts';
import { fallbackSettings } from './settings.ts';

/* Built in pieces on purpose: the web-reads guard refuses a path it cannot read to its end. */
const REST = ['', 'rest', 'v1'].join('/');
const URL_ = 'https://proj.supabase.co';
const PUBLISHABLE = 'sb_publishable_test0123456789';
const FALLBACK: ScreenSettings = {
  pronouns: ENGINE_DEFAULT_PRONOUNS,
  postsPerPage: 20,
  searchLanguage: 'english',
  searchRankPool: 5000,
  hotReplies: 5,
  editGrace: { unit: 'minute', count: 2 },
  reactionCap: 3,
  crowdPayEach: 2,
  crowdFloor: 2,
  crowdPayMost: 10,
  charactersPerPlayer: 6,
  invitesPerPlayer: 3,
  inviteLifetime: { unit: 'day', count: 7 },
  turnCooldown: { unit: 'day', count: 30 },
  walletCap: 600,
  postMaxLength: 20000,
  titleMaxLength: 120,
  pollOptionsMax: 10,
  pollQuestionMax: 200,
  pollOptionMax: 100,
  pollLastsMin: { unit: 'hour', count: 1 },
  pollLastsMax: { unit: 'day', count: 14 },
  registrationMode: 'invite',
  settlementLength: { unit: 'day', count: 1 },
  systemEnabled: true,
  seasonLength: { unit: 'month', count: 3 },
  setLasts: { unit: 'day', count: 7 },
  oldVoiceWindow: 1024,
  oldVoicePromptFloor: 256,
  cardSettings: { 'whoops.clean': 95 },
  presencePollSeconds: 30,
  presenceWindow: { unit: 'minute', count: 5 },
  cardEconomy: {},
  economy: {},
  toastDefaults: ['quote', 'update'],
  groups: [],
};

const B64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const JWT = `${B64({ alg: 'HS256', typ: 'JWT' })}.${B64({ sub: 'u-1', aud: 'authenticated', role: 'authenticated', exp: 4102444800 })}.sig`;
const SESSION = { access_token: JWT, refresh_token: 'refresh-1', expires_in: 3600, token_type: 'bearer', user: { id: 'u-1', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } };

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const D = '44444444-4444-4444-8444-444444444444';
const SET = '55555555-5555-4555-8555-555555555555';
const PACK = '66666666-6666-4666-8666-666666666666';
const SPRING = '66666666-6666-4666-8666-666666666666';
const T = '44444444-4444-4444-8444-444444444444';

interface Rec {
  readonly url: URL;
  readonly method: string;
  readonly headers: Headers;
  readonly body: unknown;
}
type Reply = Response | Error;
type Router = (req: Rec, nth: number) => Reply | undefined;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}
/** A PostgREST select answer: rows, with a content-range when a count was asked for. */
function rows(list: unknown[], total?: number): Response {
  return json(list, 200, total === undefined ? {} : { 'content-range': list.length ? `0-${list.length - 1}/${total}` : `*/${total}` });
}

function harness(router: Router, url: string = URL_) {
  const log: Rec[] = [];
  const fetchFake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input as string, init);
    const raw = init?.body;
    const body = typeof raw === 'string' ? (raw ? JSON.parse(raw) : null) : (raw ?? null);
    const rec: Rec = { url: new URL(req.url), method: req.method, headers: req.headers, body };
    log.push(rec);
    const nth = log.filter((r) => r.url.pathname === rec.url.pathname && r.method === rec.method).length;
    const reply = router(rec, nth) ?? json({ message: 'unrouted' }, 404);
    if (reply instanceof Error) throw reply;
    return reply;
  }) as typeof fetch;
  const api = createSupabaseApi({ url, publishableKey: PUBLISHABLE, settingsFallback: FALLBACK, fetch: fetchFake, wait: async () => {} });
  const rest = () => log.filter((r) => r.url.pathname.startsWith(`${REST}/`));
  const to = (name: string) => log.filter((r) => r.url.pathname === `${REST}/${name}`);
  return { api, log, rest, to };
}

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
/** A posted body as what was asked: a press of an action in ONCE must carry an id of its own, which is taken off; anything else is left as it is. */
function asked(body: unknown): unknown {
  const { request, ...rest } = body as { readonly action: string; readonly request?: unknown };
  if (!ONCE.has(rest.action)) return body;
  expect(request).toMatch(UUID_V4);
  return rest;
}

const ACT_ROW = { id: A, character: B, kind: 'post', thread: T, target_act_id: null, seq: 2, created_at: '2026-10-01T10:00:00+00:00', payload: { body: 'hi' }, current_payload: { body: 'hello' }, edited_at: '2026-10-01T10:05:00+00:00', shown_edited_at: null };
const ACT: Act = { id: A, character: B, kind: 'post', thread: T, targetActId: null, seq: 2, createdAt: '2026-10-01T10:00:00+00:00', payload: { body: 'hi' }, currentPayload: { body: 'hello' }, editedAt: '2026-10-01T10:05:00+00:00', shownEditedAt: null };
const THREAD_ROW = { id: T, board: C, title: 'A title', origin_act_id: null, created_at: '2026-10-01T09:00:00+00:00', last_at: '2026-10-01T10:00:00+00:00', last_seq: 2, first_act: A, first_character: B, last_act: A, last_character: B, replies: 3, replies_this_week: 4, origin_thread: null, origin_place: null };

/** Everything a read can name: the web-reads guard's own lists, so the adapter is held to the allowlist the build checks its source against. */
const ALLOWED_TABLES = new Set(ALLOWED_READS);
const ALLOWED_RPCS = new Set(GUARD_RPCS);

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* none */
  }
});

describe('what the adapter may request', () => {
  it('names only the allowed tables and functions, whatever the screens ask for', async () => {
    const h = harness((r) => {
      if (r.url.pathname.startsWith(`${REST}/rpc/`)) return json(null);
      if (r.url.pathname.startsWith('/functions/v1/estimate')) return json({ entries: [], lines: [], asOf: null, freshAfter: null });
      return rows([], 0);
    });
    const api = h.api;
    await Promise.allSettled([
      api.settings(), api.boards(), api.board('general'), api.board(C), api.threads(C, { offset: 0, limit: 5 }), api.thread(T), api.acts(T, 1, 5), api.act(A), api.actsById([A]), api.history(A), api.spunFrom(A), api.spunFromMany([A], 10), api.postPlays([A]), api.kindPlays(A, 'whoops', null, 20), api.effectStates([A]), api.tails([A]), api.playMoment(A), api.rewindView(A), api.spinMoment(A), api.myReleases([A]), api.releaseEffect(A),
      api.characters([B]), api.characterCounts(B), api.characterStats([B]), api.standingAmounts([B]), api.standingPlace(B), api.characterActs(B, ['post'], { offset: 0, limit: 5 }), api.finishedSeasons(), api.resultsPage(1, 2), api.resultPlace(1, B), api.standingsCount(), api.standingsPage(0, 5), api.tallies([A]), api.viewCounts([T]), api.season(),
      api.boardNames(), api.moveNotice(A), api.movesLog('director'), api.movesLog('director', { at: '2026-10-01T10:00:00+00:00', act: A }), api.staffProfile('director'), api.staffCrowd('director'), api.adminQueue(), api.holdMove(1), api.reverseMove(A), api.updates(), api.updates('2026-10-01T10:00:00+00:00'), api.postUpdate('T', 'B', []),
      api.lastSettledAt(), api.classReveals([B]), api.turnsAnnounced([B]), api.placements([B]), api.nextSettlementAt(), api.myCharacters(), api.wallet(),
      api.boot(), api.indexPage(), api.boardPage('general', 1, []), api.searchPosts({ q: 'x', author: null, board: null, fromAt: null, toAt: null, titlesOnly: false, sort: null, perPage: null }), api.searchThreads({ q: 'x', author: null, board: null, fromAt: null, toAt: null, titlesOnly: false, sort: null, perPage: null }), api.suggest('ma'), api.threadPage(T, { page: 1 }, 20, []), api.profilePage(B), api.recordPage(B, 'all', 1), api.presenceBox({ kind: 'index' }),
      api.myCharactersPage(), api.seasonPage('news', null, null, null), api.alertsPage(null), api.updatesPage(null, null, null), api.queuePage(), api.logPage(null), api.poundPage(null), api.myBan(B), api.barState(B, A), api.log('2026-10-01T10:00:00+00:00'),
      api.quoteCheck('[quote=x]y[/quote]'), api.myReactions([A]), api.myCards(), api.reading([T]), api.preferences(), api.invites(), api.isAdmin(), api.session(), api.estimate(),
    ]);
    const tables = new Set(h.rest().filter((r) => !r.url.pathname.includes('/rpc/')).map((r) => r.url.pathname.replace(`${REST}/`, '')));
    expect(tables.size).toBeGreaterThan(15);
    for (const t of tables) expect(ALLOWED_TABLES.has(t), `read of ${t}`).toBe(true);
    const rpcs = h.rest().filter((r) => r.url.pathname.includes('/rpc/')).map((r) => r.url.pathname.replace(`${REST}/rpc/`, ''));
    expect(rpcs.length).toBeGreaterThan(0);
    for (const f of rpcs) expect(ALLOWED_RPCS.has(f), `rpc ${f}`).toBe(true);
    /* Nothing is counted per view: no read asks PostgREST for a count of rows (a head request, or a count preference). */
    expect(h.rest().filter((r) => r.method === 'HEAD' || /count=/.test(r.headers.get('prefer') ?? '')).map((r) => r.url.pathname), 'a read that counts rows').toEqual([]);
    expect(h.log.filter((r) => r.url.pathname.startsWith('/auth/v1/otp') || r.url.pathname.startsWith('/auth/v1/verify'))).toEqual([]);
  });

  it('says whether a read mark was recorded: true when it was, false when the server refused it', async () => {
    const ok = harness((r) => (r.url.pathname.endsWith('/rpc/mark_read') ? json({ thread: T, furthest_seq: 3 }) : json({}, 404)));
    expect(await ok.api.markRead(T, 3, B)).toBe(true);
    const refused = harness((r) => (r.url.pathname.endsWith('/rpc/mark_read') ? json({ code: '28000', message: 'sign in with an account first', hint: 'kayfabb.refusal' }, 401) : json({}, 404)));
    expect(await refused.api.markRead(T, 3, B)).toBe(false);
  });

  it('sends the HUD character only in a body the action needs, never in a URL or a header', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/mark_read') ? json({ thread: T, furthest_seq: 3 }) : json({}, 404)));
    await h.api.markRead(T, 3, B);
    const [req] = h.to('rpc/mark_read');
    expect(req?.body).toEqual({ in_thread: T, seq: 3, through: B });
    expect(req?.url.toString()).not.toContain(B);
    expect([...(req?.headers.values() ?? [])].join(' ')).not.toContain(B);
  });

  it('polls presence with the place and the HUD mask in the body, answers names and a count, and throws on a refusal', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/here') ? json({ names: [{ id: A, name: 'Ann', staff: false }, { id: B, name: 'Bossy', staff: true }, { id: T, name: 'Old answer' }], others: 2 }) : json({}, 404)));
    expect(await h.api.here({ kind: 'thread', thread: T }, B)).toEqual({ names: [{ id: A, name: 'Ann', staff: false }, { id: B, name: 'Bossy', staff: true }, { id: T, name: 'Old answer', staff: false }], others: 2 });
    await h.api.here({ kind: 'index' }, null);
    const [first, second] = h.to('rpc/here');
    expect(first?.body).toEqual({ in_kind: 'thread', in_place: T, through: B });
    expect(second?.body).toEqual({ in_kind: 'index', in_place: null, through: null });
    expect(first?.url.toString()).not.toContain(B);
    const refused = harness((r) => (r.url.pathname.endsWith('/rpc/here') ? json({ code: '42501', message: 'you do not play that character', hint: 'kayfabb.refusal' }, 403) : json({}, 404)));
    await expect(refused.api.here({ kind: 'index' }, B)).rejects.toThrow('you do not play that character');
  });

  it('reads a version\'s hidden flag from acts_public, absent when it is not hidden', async () => {
    const row = { id: B, character: A, kind: 'post', thread: T, target_act_id: null, seq: 1, created_at: '2026-11-01T00:00:00+00:00', payload: { body: null }, current_payload: { body: null }, edited_at: null, shown_edited_at: null };
    const h = harness((r) => (r.url.pathname === `${REST}/acts_public` ? rows([{ ...row, hidden: true, any_hidden: true }, { ...row, id: A, payload: { body: 'Shown.' }, current_payload: { body: 'Shown.' } }]) : undefined));
    const versions = await h.api.history(B);
    expect(versions.map((a) => a.hidden)).toEqual([true, undefined]);
    expect(versions.map((a) => a.anyHidden)).toEqual([true, undefined]);
  });

  it('reads what a version\'s own words are from payload_hidden and payload_concealing, not from its body', async () => {
    const row = { id: B, character: A, kind: 'post', thread: T, target_act_id: null, seq: 1, created_at: '2026-11-01T00:00:00+00:00', payload: { body: null }, current_payload: { body: 'Shown.' }, edited_at: null, shown_edited_at: null };
    const h = harness((r) => (r.url.pathname === `${REST}/acts_public` ? rows([{ ...row, payload_concealing: true }, { ...row, id: A, payload_hidden: true }, { ...row, id: T }]) : undefined));
    const versions = await h.api.history(B);
    expect(versions.map((a) => a.payloadConcealing)).toEqual([true, undefined, undefined]);
    expect(versions.map((a) => a.payloadHidden)).toEqual([undefined, true, undefined]);
  });

  it('reports a version to admins through report_post, the note empty as null, and refuses in the server\'s words', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/report_post')
      ? (r.body as { section?: string }).section === 'hate' ? json({ code: '53400', message: 'you have 3 reports open, the most an account can; an admin will close one', hint: 'kayfabb.refusal' }, 400) : json(7)
      : json({}, 404)));
    expect(await h.api.reportPost(B, 'person', '   ')).toEqual({ ok: true, value: null });
    expect(h.to('rpc/report_post')[0]?.body).toEqual({ version_act: B, section: 'person', note: null });
    expect(await h.api.reportPost(B, 'person', 'a note')).toEqual({ ok: true, value: null });
    expect(h.to('rpc/report_post')[1]?.body).toEqual({ version_act: B, section: 'person', note: 'a note' });
    expect(await h.api.reportPost(B, 'hate', '')).toEqual({ ok: false, error: 'you have 3 reports open, the most an account can; an admin will close one', field: 'limit' });
    expect(await h.api.reportPost('not-an-id', 'person', '')).toEqual({ ok: false, error: 'that post could not be found' });
  });

  it('counts the account\'s own open reports, null where it could not be read', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/my_open_reports') ? json({ open: 3, most: 3 }) : json({}, 404)));
    expect(await h.api.myOpenReports()).toEqual({ open: 3, most: 3 });
    const down = harness(() => json({}, 500));
    expect(await down.api.myOpenReports()).toBeNull();
  });

  it('reads the author\'s own hidden words and its waiting state, nothing for anything else', async () => {
    let answer: unknown = { status: 'hiddenUntilEdited', version: B, words: 'My words.' };
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/my_hidden_version') ? json(answer) : json({}, 404)));
    expect(await h.api.myHiddenVersion(B)).toEqual({ status: 'hiddenUntilEdited', version: B, words: 'My words.' });
    expect(h.to('rpc/my_hidden_version')[0]?.body).toEqual({ act: B });
    answer = { status: 'waiting', version: A, words: 'My edit.' };
    expect(await h.api.myHiddenVersion(B)).toEqual({ status: 'waiting', version: A, words: 'My edit.' });
    answer = { status: 'hiddenUntilEdited', version: B, words: 'My words.', forged: [A] };
    expect(await h.api.myHiddenVersion(B)).toEqual({ status: 'hiddenUntilEdited', version: B, words: 'My words.', forged: [A] });
    answer = { status: 'waiting', version: A, words: 'My edit.', forged: [] };
    expect(await h.api.myHiddenVersion(B)).toEqual({ status: 'waiting', version: A, words: 'My edit.' });
    answer = null;
    expect(await h.api.myHiddenVersion(B)).toBeNull();
    answer = { status: 'something', version: A };
    expect(await h.api.myHiddenVersion(B)).toBeNull();
    /* A failure is not the answer that there is nothing: the screen would tell an author they can't edit a post they can. */
    await expect(harness(() => json({}, 500)).api.myHiddenVersion(B)).rejects.toThrow();
  });

  it('hides a mask from presence through set_presence_hidden, and answers whether it is hidden', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/set_presence_hidden') ? json({ character: B, hidden: true }) : json({}, 404)));
    expect(await h.api.setPresenceHidden(B, true)).toEqual({ ok: true, value: true });
    expect(h.to('rpc/set_presence_hidden')[0]?.body).toEqual({ in_character: B, hidden: true });
  });
});

describe('reads and their rows', () => {
  it('maps a thread page from thread_list, newest first, with the board\'s counter as the total and no count of the list', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/board_counts') ? rows([{ threads: 37 }]) : rows([THREAD_ROW])));
    const page = await h.api.threads(C, { offset: 10, limit: 10 });
    const [req] = h.to('thread_list');
    expect(req?.method).toBe('GET');
    expect(req?.headers.get('prefer') ?? '').not.toContain('count');
    const [counter] = h.to('board_counts');
    expect(counter?.url.searchParams.get('select')).toBe('threads');
    expect(counter?.url.searchParams.get('board')).toBe(`eq.${C}`);
    expect(req?.url.searchParams.get('board')).toBe(`eq.${C}`);
    expect(req?.url.searchParams.get('order')).toBe('last_at.desc');
    expect(req?.url.searchParams.get('offset')).toBe('10');
    expect(req?.url.searchParams.get('limit')).toBe('10');
    expect(page.total).toBe(37);
    expect(page.threads).toEqual([{ id: T, board: C, title: 'A title', originActId: null, createdAt: '2026-10-01T09:00:00+00:00', lastAt: '2026-10-01T10:00:00+00:00', lastSeq: 2, firstAct: A, firstCharacter: B, lastAct: A, lastCharacter: B, replies: 3, repliesThisWeek: 4, originThread: null, origin: null }]);
  });

  it('reads only the counter for a page of no rows, and none of the list', async () => {
    const h = harness(() => rows([{ threads: 37 }]));
    expect(await h.api.threads(C, { offset: 0, limit: 0 })).toEqual({ threads: [], total: 37 });
    expect(h.rest().map((r) => r.url.pathname.replace(`${REST}/`, ''))).toEqual(['board_counts']);
    expect(await harness(() => rows([])).api.threads(C, { offset: 0, limit: 5 })).toEqual({ threads: [], total: 0 });
  });

  it('reads one board by its slug, or by its id, as one row of boards_now, the name it is called now', async () => {
    const row = { id: C, slug: 'general', name: 'General', description: 'All', is_system: true };
    const h = harness(() => rows([row]));
    expect(await h.api.board('general')).toEqual({ id: C, slug: 'general', name: 'General', description: 'All', isSystem: true, moveAct: null });
    expect(await h.api.board(C)).toEqual({ id: C, slug: 'general', name: 'General', description: 'All', isSystem: true, moveAct: null });
    const [bySlug, byId] = h.to('boards_now');
    expect(bySlug?.url.searchParams.get('slug')).toBe('eq.general');
    expect(bySlug?.url.searchParams.get('id')).toBeNull();
    expect(byId?.url.searchParams.get('id')).toBe(`eq.${C}`);
    expect(byId?.url.searchParams.get('limit')).toBe('1');
    expect(h.rest().every((r) => r.url.pathname.endsWith('/boards_now'))).toBe(true);
    expect(await harness(() => rows([])).api.board('nowhere')).toBeNull();
  });

  it('reads a spun thread\'s origin with its row, not in reads of its own', async () => {
    const origin = { ...THREAD_ROW, origin_act_id: A, origin_thread: C, origin_place: { kind: 'post', thread: C, title: 'Where it came from', seq: 7 } };
    const h = harness(() => rows([origin]));
    const row = await h.api.thread(T);
    expect([row?.originActId, row?.originThread, row?.origin]).toEqual([A, C, { kind: 'post', thread: C, title: 'Where it came from', seq: 7 }]);
    /* By its id, from thread_open: thread_list leaves the season's reveal and Turns threads out of a board's list, and a link to one still opens it. */
    expect(h.rest().map((r) => r.url.pathname.replace(`${REST}/`, ''))).toEqual(['thread_open']);
  });

  it('reads each kind of origin place from a row', async () => {
    const places: [unknown, ThreadSummary['origin']][] = [
      [{ kind: 'post', thread: C, title: 'T', seq: 3 }, { kind: 'post', thread: C, title: 'T', seq: 3 }],
      [{ kind: 'update', act: A, title: 'Traps bite' }, { kind: 'update', act: A, title: 'Traps bite' }],
      [{ kind: 'play', card: 'whoops', on: { kind: 'post', thread: C, title: 'T', seq: 3 } }, { kind: 'play', card: 'whoops', on: { kind: 'post', thread: C, title: 'T', seq: 3 }, from: null, at: null }],
      [{ kind: 'play', card: null, on: { kind: 'update', act: A, title: 'U' } }, { kind: 'play', card: null, on: { kind: 'update', act: A, title: 'U' }, from: null, at: null }],
      [{ kind: 'play', card: 'glint', on: { kind: 'character', id: B, name: 'Ana Face' } }, { kind: 'play', card: 'glint', on: { kind: 'character', id: B, name: 'Ana Face' }, from: null, at: null }],
      [{ kind: 'play', card: 'glint', on: { kind: 'character', id: B, name: null } }, { kind: 'play', card: 'glint', on: { kind: 'character', id: B, name: null }, from: null, at: null }],
      [{ kind: 'play', card: 'glint', on: { kind: 'thread', id: T, title: 'T' } }, { kind: 'play', card: 'glint', on: { kind: 'thread', id: T, title: 'T' }, from: null, at: null }],
      [{ kind: 'play', card: 'glint', on: { kind: 'board', slug: 'general', name: 'General' } }, { kind: 'play', card: 'glint', on: { kind: 'board', slug: 'general', name: 'General' }, from: null, at: null }],
      [{ kind: 'play', card: 'glint', on: null }, { kind: 'play', card: 'glint', on: null, from: null, at: null }],
      /* The cast-from post and the pressed post (0351), each a post place; a row from before it has neither key. */
      [{ kind: 'play', card: 'glint', on: { kind: 'character', id: B, name: 'Ana Face' }, from: { kind: 'post', thread: C, title: 'T', seq: 3 }, at: { kind: 'post', thread: T, title: 'U', seq: 5 } },
        { kind: 'play', card: 'glint', on: { kind: 'character', id: B, name: 'Ana Face' }, from: { kind: 'post', thread: C, title: 'T', seq: 3 }, at: { kind: 'post', thread: T, title: 'U', seq: 5 } }],
      [{ kind: 'play', card: 'glint', on: { kind: 'character', id: B, name: 'Ana Face' }, from: { kind: 'post', thread: C, title: 'T', seq: 3 }, at: null },
        { kind: 'play', card: 'glint', on: { kind: 'character', id: B, name: 'Ana Face' }, from: { kind: 'post', thread: C, title: 'T', seq: 3 }, at: null }],
      [{ kind: 'poll', question: 'Best kart?', on: { kind: 'post', thread: C, title: 'T', seq: 3 } }, { kind: 'poll', question: 'Best kart?', on: { kind: 'post', thread: C, title: 'T', seq: 3 } }],
      [{ kind: 'ballot', character: { id: B, name: 'Wario' }, question: 'Best kart?', on: { kind: 'post', thread: C, title: 'T', seq: 3 } }, { kind: 'ballot', character: { id: B, name: 'Wario' }, question: 'Best kart?', on: { kind: 'post', thread: C, title: 'T', seq: 3 } }],
      /* An ask or an answer (0422): a report's place names its post, an appeal of a move its group and, where the move has no line, no post. */
      [{ kind: 'answer', spun: 'ask', ask: 'report', asker: { id: B, name: 'Ana Face' }, staff: null, punishment: null, group: null, on: { kind: 'post', thread: C, title: 'T', seq: 3 } }, { kind: 'answer', spun: 'ask', ask: 'report', asker: { id: B, name: 'Ana Face' }, staff: null, punishment: null, group: null, on: { kind: 'post', thread: C, title: 'T', seq: 3 } }],
      [{ kind: 'answer', spun: 'answer', ask: 'appeal', asker: { id: B, name: 'Ana Face' }, staff: { id: A, name: 'The Clerk' }, punishment: 'move', group: 'trialMembers', on: null }, { kind: 'answer', spun: 'answer', ask: 'appeal', asker: { id: B, name: 'Ana Face' }, staff: { id: A, name: 'The Clerk' }, punishment: 'move', group: 'trialMembers', on: null }],
      [{ kind: 'answer', spun: 'answer', ask: 'appeal', asker: { id: B, name: 'Ana Face' }, staff: { id: A, name: 'The Clerk' }, punishment: 'ban', group: null, on: { kind: 'post', thread: C, title: 'T', seq: 3 } },
        { kind: 'answer', spun: 'answer', ask: 'appeal', asker: { id: B, name: 'Ana Face' }, staff: { id: A, name: 'The Clerk' }, punishment: 'ban', group: null, on: { kind: 'post', thread: C, title: 'T', seq: 3 } }],
      /* A post that is malformed leaves the place and its words, which name no post; an answer whose own keys are malformed is no place (below). */
      [{ kind: 'answer', spun: 'ask', ask: 'report', asker: { id: B, name: 'Ana Face' }, staff: null, punishment: null, group: null, on: { kind: 'update', act: A, title: 'U' } },
        { kind: 'answer', spun: 'ask', ask: 'report', asker: { id: B, name: 'Ana Face' }, staff: null, punishment: null, group: null, on: null }],
      /* A poll or a ballot whose parts are malformed is no place. */
      [{ kind: 'poll', question: 5, on: { kind: 'post', thread: C, title: 'T', seq: 3 } }, null],
      [{ kind: 'poll', question: 'Q', on: { kind: 'update', act: A, title: 'U' } }, null],
      [{ kind: 'ballot', character: { id: B }, question: 'Q', on: { kind: 'post', thread: C, title: 'T', seq: 3 } }, null],
      [null, null],
    ];
    for (const [raw, want] of places) {
      const row = await harness(() => rows([{ ...THREAD_ROW, origin_place: raw }])).api.thread(T);
      expect(row?.origin, JSON.stringify(raw)).toEqual(want);
    }
  });

  it('reads an answer place with every key checked, and each malformed key as no place', async () => {
    const read = async (raw: unknown) => (await harness(() => rows([{ ...THREAD_ROW, origin_place: raw }])).api.thread(T))?.origin;
    const whole = { kind: 'answer', spun: 'answer', ask: 'appeal', asker: { id: B, name: 'Ana Face' }, staff: { id: A, name: 'The Clerk' }, punishment: 'infraction', group: null, on: { kind: 'post', thread: C, title: 'T', seq: 3 } };
    expect(await read(whole)).toEqual(whole);
    const odd: Record<string, unknown[]> = {
      spun: ['both', 5, undefined], ask: ['visit', null, undefined], asker: [null, { id: B }, { name: 'x' }, { id: 5, name: 'x' }, 'Ana', undefined],
      staff: [{ id: A }, { id: A, name: 5 }, 'The Clerk', undefined], punishment: ['fall', 5, undefined], group: [5, undefined],
    };
    for (const [key, bads] of Object.entries(odd)) for (const bad of bads) expect(await read({ ...whole, [key]: bad }), `${key} ${JSON.stringify(bad)}`).toBeNull();
    /* A report has no punishment, an unanswered ask no staff, and a move's group is text. */
    expect(await read({ ...whole, spun: 'ask', ask: 'report', staff: null, punishment: null })).toMatchObject({ ask: 'report', staff: null, punishment: null });
    /* `on` is a post place or null; anything else reads as null with the rest kept. */
    expect(await read({ ...whole, on: 5 })).toEqual({ ...whole, on: null });
    expect(await read({ ...whole, on: undefined })).toEqual({ ...whole, on: null });
  });

  it('reads a play\'s `from` and `at` as post places, and as null when missing or malformed, the rest of the play kept', async () => {
    const read = async (extra: Record<string, unknown>) => (await harness(() => rows([{ ...THREAD_ROW, origin_place: { kind: 'play', card: 'glint', on: null, ...extra } }])).api.thread(T))?.origin;
    const good = { kind: 'post', thread: C, title: 'T', seq: 3 };
    expect(await read({})).toEqual({ kind: 'play', card: 'glint', on: null, from: null, at: null });
    expect(await read({ from: good, at: good })).toEqual({ kind: 'play', card: 'glint', on: null, from: good, at: good });
    for (const bad of [
      { kind: 'update', act: A, title: 'U' }, { kind: 'character', id: B, name: null }, { kind: 'post', thread: C, title: 'T', seq: '3' }, { kind: 'post', title: 'T', seq: 3 }, { kind: 'post', thread: C, seq: 3 },
      { kind: 'post', thread: C, title: 5, seq: 3 }, { kind: 'post', thread: C, title: 'T', seq: NaN }, 'post', 3, [],
    ]) {
      expect(await read({ from: bad, at: good }), JSON.stringify(bad)).toEqual({ kind: 'play', card: 'glint', on: null, from: null, at: good });
      expect(await read({ from: good, at: bad }), JSON.stringify(bad)).toEqual({ kind: 'play', card: 'glint', on: null, from: good, at: null });
    }
  });

  it('reads a malformed origin place as null, and a play whose target is malformed as a play on nothing', async () => {
    const read = async (raw: unknown) => (await harness(() => rows([{ ...THREAD_ROW, origin_place: raw }])).api.thread(T))?.origin;
    for (const bad of [
      { kind: 'mystery', thread: C }, { kind: 'post', thread: C, title: 'T', seq: '7' }, { kind: 'post', thread: C, title: 'T' },
      { kind: 'update', act: A }, { kind: 'play', card: 5, on: null }, { kind: 'play', on: null },
      { kind: 'character', id: B, name: null }, 'post', 7, [],
      // Each key alone missing or mistyped, with every other key right.
      { kind: 'post', title: 'T', seq: 3 }, { kind: 'post', thread: 5, title: 'T', seq: 3 }, { kind: 'post', thread: C, title: 5, seq: 3 }, { kind: 'post', thread: C, title: 'T', seq: NaN },
      { kind: 'update', title: 'U' }, { kind: 'update', act: 5, title: 'U' }, { kind: 'update', act: A }, { kind: 'update', act: A, title: 5 },
    ]) expect(await read(bad), JSON.stringify(bad)).toBeNull();
    for (const on of [
      { kind: 'mystery' }, { kind: 'post', thread: C, title: 'T', seq: '7' }, { kind: 'character', id: B }, { kind: 'board', slug: 'g' }, 'post', 3, undefined,
      { kind: 'post', title: 'T', seq: 3 }, { kind: 'post', thread: 5, title: 'T', seq: 3 }, { kind: 'post', thread: C, seq: 3 }, { kind: 'post', thread: C, title: 5, seq: 3 }, { kind: 'post', thread: C, title: 'T', seq: NaN },
      { kind: 'update', title: 'U' }, { kind: 'update', act: 5, title: 'U' }, { kind: 'update', act: A }, { kind: 'update', act: A, title: 5 },
      { kind: 'character', name: 'N' }, { kind: 'character', id: 5, name: 'N' }, { kind: 'character', id: B, name: 5 },
      { kind: 'thread', title: 'T' }, { kind: 'thread', id: 5, title: 'T' }, { kind: 'thread', id: T }, { kind: 'thread', id: T, title: 5 },
      { kind: 'board', name: 'N' }, { kind: 'board', slug: 5, name: 'N' }, { kind: 'board', slug: 'g', name: 5 },
    ]) expect(await read({ kind: 'play', card: 'whoops', on }), JSON.stringify(on)).toEqual({ kind: 'play', card: 'whoops', on: null, from: null, at: null });
  });

  it('reads a page of the season\'s news, newest first, and keeps only what the shape holds', async () => {
    const top = [{ character: A, name: 'Spritey', place: 1, standing: 985, shown: [{ kind: 'reveal', act: B, at: '2026-10-03T13:00:00Z', class: 'face' }, { kind: 'odd', act: B, at: 'x' }] }, { name: 'no id' }];
    const h = harness(() => rows([
      { kind: 'results', act: null, thread: null, seq: null, at: '2026-10-28T12:00:00Z', season: 1, name: null, quote: null, count: 4, detail: { top } },
      { kind: 'tally', act: A, thread: C, seq: 2, at: '2026-10-26T08:00:00Z', season: 1, name: null, quote: null, count: 2,
        detail: { debuts: [{ character: A, name: 'Thwompson' }, { name: 'no id' }], turns: [{ character: B, name: 'Pipewrench', was: 'heel' }] } },
      { kind: 'bossArrived', act: null, thread: null, seq: null, at: '2026-10-28T12:00:00Z', season: 2, name: 'Mister Spreadsheet', quote: null, count: null, detail: null },
    ]));
    const news = await h.api.seasonNews('2026-11-01T00:00:00Z');
    const [req] = h.to('rpc/season_news');
    expect(req?.method).toBe('POST');
    expect(req?.body).toEqual({ before: '2026-11-01T00:00:00Z', most: 20 });
    expect(news.map((n) => n.kind)).toEqual(['results', 'tally', 'bossArrived']);
    expect(news[0]?.top).toEqual([{ character: A, name: 'Spritey', place: 1, standing: 985, face: null, shown: [{ kind: 'reveal', act: B, at: '2026-10-03T13:00:00Z', class: 'face', was: null }] }]);
    expect(news[1]?.debuts).toEqual([{ character: A, name: 'Thwompson', class: null, was: null, face: null }]);
    expect(news[1]?.turns).toEqual([{ character: B, name: 'Pipewrench', class: null, was: 'heel', face: null }]);
    /* The results item names no Act, thread or sequence number: it opens the Rankings of its season. */
    expect(news[0]).toMatchObject({ act: null, thread: null, seq: null, season: 1, count: 4 });
    /* An announcements item (an announce landing) reads like a tally: its names carry the class and the old class where the Acts named them. */
    const landing = await harness(() => rows([{ kind: 'tally', act: A, thread: C, seq: 3, at: '2026-10-27T08:00:00Z', season: 1, name: null, quote: null, count: 2,
      detail: { debuts: [{ character: A, name: 'Thwompson', class: 'face' }], turns: [{ character: B, name: 'Pipewrench', class: 'heel', was: 'face' }] } }])).api.seasonNews();
    expect(landing[0]).toMatchObject({ kind: 'tally', act: A, thread: C, seq: 3, count: 2 });
    expect(landing[0]?.debuts).toEqual([{ character: A, name: 'Thwompson', class: 'face', was: null, face: null }]);
    expect(landing[0]?.turns).toEqual([{ character: B, name: 'Pipewrench', class: 'heel', was: 'face', face: null }]);
    expect(news[2]).toMatchObject({ act: null, thread: null, seq: null, quote: null, name: 'Mister Spreadsheet', top: [], debuts: [], turns: [] });
    /* The podium is the placed alone (#492): a row with no place, which the server does not send, is no step of it. */
    const unplaced = await harness(() => rows([{ kind: 'results', act: null, thread: null, seq: null, at: '2026-10-28T12:00:00Z', season: 1, name: null, quote: null, count: 2,
      detail: { top: [{ character: A, name: 'Spritey', place: 1, standing: 500, shown: [] }, { character: B, name: 'Idle', place: null, standing: 0, shown: [] }] } }])).api.seasonNews();
    expect(unplaced[0]?.top.map((t) => t.character)).toEqual([A]);
  });

  it('counts a character\'s posts, spins and cards from its one counter row, never from its Acts', async () => {
    const h = harness(() => rows([{ character: B, posts: 12, spins: 3, cards: 5 }]));
    expect(await h.api.characterCounts(B)).toEqual({ posts: 12, threads: 0, spins: 3, cards: 5 });
    expect(h.rest().map((r) => r.url.pathname.replace(`${REST}/`, ''))).toEqual(['character_post_counts']);
    const [req] = h.to('character_post_counts');
    expect(req?.url.searchParams.get('select')).toBe('*');
    expect(req?.url.searchParams.get('character')).toBe(`eq.${B}`);
    // No row: a character that has done nothing, or has not debuted.
    expect(await harness(() => rows([])).api.characterCounts(B)).toEqual({ posts: 0, threads: 0, spins: 0, cards: 0 });
  });

  it('counts threads started, and reads 0 where the database answers none', async () => {
    expect((await harness(() => rows([{ character: B, posts: 12, spins: 3, cards: 5, threads: 2 }])).api.characterCounts(B)).threads).toBe(2);
    expect((await harness(() => rows([{ character: B, posts: 12, spins: 3, cards: 5 }])).api.characterCounts(B)).threads).toBe(0);
    expect((await harness(() => rows([])).api.characterCounts(B)).threads).toBe(0);
  });

  it('counts a page of characters\' posts in one read of the counters, 0 for each without one', async () => {
    const h = harness(() => rows([{ character: B, posts: 12 }]));
    const stats = await h.api.characterStats([B, A]);
    expect(h.rest().map((r) => r.url.pathname.replace(`${REST}/`, ''))).toEqual(['character_post_counts']);
    const [req] = h.to('character_post_counts');
    expect(req?.url.searchParams.get('select')).toBe('character,posts');
    expect(req?.url.searchParams.get('character')).toBe(`in.(${B},${A})`);
    expect(stats).toEqual({ [B]: { posts: 12 }, [A]: { posts: 0 } });
    expect(await harness(() => rows([])).api.characterStats([])).toEqual({});
  });

  it('reads the season a screen names through current_season, the season the standings read, never by its number', async () => {
    const h = harness(() => rows([{ id: 4, number: 2, starts_at: '2026-10-01T00:00:00+00:00', ends_at: null, turns_thread: T, reveal_act: null }]));
    expect(await h.api.season()).toEqual({ id: 4, number: 2, startsAt: '2026-10-01T00:00:00+00:00', endsAt: null, turnsThread: T, revealAct: null });
    expect(h.rest().map((r) => r.url.pathname.replace(`${REST}/`, ''))).toEqual(['current_season']);
    expect(h.to('current_season')[0]?.url.searchParams.has('order')).toBe(false);
    expect(h.to('seasons')).toEqual([]);
    expect(await harness(() => rows([])).api.season()).toBeNull();
  });

  it('reads a page of postbits\' standings through current_standings, which picks the season on the server, 0 for a character with no row, never through the ranking', async () => {
    const h = harness(() => rows([{ character: B, standing: 300 }]));
    expect(await h.api.standingAmounts([B, A])).toEqual({ [B]: 300, [A]: 0 });
    /* One request: the season is standings_season()'s on the server, so the adapter neither reads seasons nor filters by one. */
    expect(h.rest().map((r) => r.url.pathname.replace(`${REST}/`, ''))).toEqual(['current_standings']);
    const [req] = h.to('current_standings');
    expect(req?.url.searchParams.get('select')).toBe('character,standing');
    expect(req?.url.searchParams.get('character')).toBe(`in.(${B},${A})`);
    expect(req?.url.searchParams.has('season')).toBe(false);
    expect(h.to('standings')).toEqual([]);
    expect(h.to('season_standings')).toEqual([]);
    const none = harness(() => rows([]));
    expect(await none.api.standingAmounts([])).toEqual({});
    expect(none.rest()).toEqual([]);
    /* No season yet: the view has no rows, so every standing is 0. */
    const unseasoned = harness(() => rows([]));
    expect(await unseasoned.api.standingAmounts([B])).toEqual({ [B]: 0 });
  });

  it('reads a profile\'s place with one function call, which counts index ranges and not the season', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/standing_place') ? json({ standing: 300, place: 2, of: 40 }) : json({}, 404)));
    expect(await h.api.standingPlace(B)).toEqual({ standing: 300, place: 2, of: 40 });
    expect(h.rest().map((r) => r.url.pathname.replace(`${REST}/`, ''))).toEqual(['rpc/standing_place']);
    expect(h.to('rpc/standing_place')[0]?.body).toEqual({ of_character: B });
    expect(await harness(() => json(null)).api.standingPlace(B)).toBeNull();
    const refused = harness(() => json({ message: 'no' }, 400));
    await expect(refused.api.standingPlace(B)).rejects.toThrow();
    expect(await harness(() => json({})).api.standingPlace('not-an-id')).toBeNull();
    /* A standing of 0 or below holds no place (#492): null, never 0. */
    expect(await harness(() => json({ standing: 0, place: null, of: 40 })).api.standingPlace(B)).toEqual({ standing: 0, place: null, of: 40 });
  });


  it('says the season\'s size from the counter of debuted characters, one row, never a count of the standings', async () => {
    const h = harness(() => rows([{ characters: 22 }]));
    expect(await h.api.standingsCount()).toBe(22);
    const [req] = h.to('season_size');
    expect(req?.method).toBe('GET');
    expect(req?.url.searchParams.get('select')).toBe('characters');
    expect(h.rest()).toHaveLength(1);
    expect(await harness(() => rows([])).api.standingsCount()).toBe(0);
  });

  it('reads a page of the standings with one function call that reads the page, never the ranking of the season', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/standings_page') ? json([{ character: B, name: 'Bea', standing: 300, place: 1201 }]) : json({}, 404)));
    expect(await h.api.standingsPage(1200, 50)).toEqual([{ character: B, name: 'Bea', standing: 300, place: 1201, face: null }]);
    expect(h.rest().map((r) => r.url.pathname.replace(`${REST}/`, ''))).toEqual(['rpc/standings_page']);
    expect(h.to('rpc/standings_page')[0]?.body).toEqual({ page_offset: 1200, page_limit: 50 });
    expect(h.to('season_standings')).toEqual([]);
    /* A row at 0 or below is unplaced (#492): its place is null, never 0. */
    expect(await harness(() => json([{ character: B, name: 'Bea', standing: -5, place: null, face: null }])).api.standingsPage(0, 50)).toEqual([{ character: B, name: 'Bea', standing: -5, place: null, face: null }]);
    /* At most a row cap's worth, whatever is asked; no page asked of no rows; a page past the end is no rows. */
    const capped = harness(() => json([]));
    expect(await capped.api.standingsPage(0, 5000)).toEqual([]);
    expect(capped.to('rpc/standings_page')[0]?.body).toEqual({ page_offset: 0, page_limit: 1000 });
    const none = harness(() => json([]));
    expect(await none.api.standingsPage(0, 0)).toEqual([]);
    expect(none.rest()).toEqual([]);
    const refused = harness(() => json({ message: 'no' }, 400));
    await expect(refused.api.standingsPage(0, 5)).rejects.toThrow();
  });

  it('answers a range past the end with no rows, not an error (PostgREST says 416)', async () => {
    const past = { code: 'PGRST103', message: 'Requested range not satisfiable', details: 'An offset of 99 was requested, but there are only 3 rows.' };
    const h = harness(() => json(past, 416, { 'content-range': '*/3' }));
    expect(await h.api.characterActs(B, ['post'], { offset: 1980, limit: 20 })).toEqual([]);
  });

  it('reads a character\'s Acts as a page with no count: the totals are the counters\' (a profile\'s latest rows and a record\'s pager)', async () => {
    const h = harness(() => rows([ACT_ROW]));
    expect(await h.api.characterActs(B, ['post', 'spin'], { offset: 20, limit: 20 })).toEqual([ACT]);
    const [req] = h.to('acts_public');
    const p = req?.url.searchParams;
    expect(req?.method).toBe('GET');
    expect(req?.headers.get('prefer') ?? '').not.toContain('count');
    expect(p?.get('character')).toBe(`eq.${B}`);
    expect(p?.get('kind')).toBe('in.(post,spin)');
    expect(p?.get('order')).toBe('created_at.desc');
    expect(p?.get('offset')).toBe('20');
    expect(p?.get('limit')).toBe('20');
    expect(await harness(() => rows([])).api.characterActs(B, [], { offset: 0, limit: 5 })).toEqual([]);
  });

  it('reads a thread range from acts_public by seq, leaving edits out and any card a number was given before cards took none', async () => {
    const h = harness(() => rows([ACT_ROW]));
    const acts = await h.api.acts(T, 3, 9);
    const [req] = h.to('acts_public');
    const p = req?.url.searchParams;
    expect(p?.get('thread')).toBe(`eq.${T}`);
    expect(p?.getAll('seq')).toEqual(['gte.3', 'lte.9']);
    expect(p?.get('kind')).toBe('not.in.(edit,card,donation)');
    expect(p?.get('order')).toBe('seq.asc');
    expect(acts).toEqual([ACT]);
  });

  it('reads a post history as the original and its edits, oldest first', async () => {
    const h = harness(() => rows([ACT_ROW]));
    await h.api.history(A);
    const [req] = h.to('acts_public');
    expect(req?.url.searchParams.get('or')).toBe(`(id.eq.${A},and(kind.eq.edit,target_act_id.eq.${A}))`);
    expect(req?.url.searchParams.get('order')).toBe('created_at.asc');
  });

  it('cardEnds reads the card_end Acts by their targets alone, in one request per chunk, and skips ids that are not ids', async () => {
    const END = { ...ACT_ROW, id: D, kind: 'card_end', target_act_id: A };
    const h = harness(() => rows([END]));
    const ends = await h.api.cardEnds([A, A, 'x),y']);
    const q = h.to('acts_public');
    expect(q).toHaveLength(1);
    /* An open of a present is the box's end too (open_gift, 0457), though no admin's. */
    expect(q[0]?.url.searchParams.get('kind')).toBe('in.(card_end,open_gift)');
    expect(q[0]?.url.searchParams.get('target_act_id')).toBe(`in.(${A})`);
    expect(ends.map((e) => [e.id, e.targetActId])).toEqual([[D, A]]);
    expect(await h.api.cardEnds([])).toEqual([]);
  });
  it('reads the threads spun from several Acts in one request', async () => {
    const h = harness(() => rows([{ ...THREAD_ROW, origin_act_id: A }]));
    const spun = await h.api.spunFromMany([A, B, A], 50);
    expect(h.to('thread_list')).toHaveLength(1);
    expect(h.to('thread_list')[0]?.url.searchParams.get('origin_act_id')).toBe(`in.(${A},${B})`);
    expect(spun.map((t) => t.originActId)).toEqual([A]);
    expect(await h.api.spunFromMany(['x),y'], 5)).toEqual([]);
    expect(h.to('thread_list')).toHaveLength(1);
  });

  it('reads the saved effect states of plays in one request, and the reader\'s own releases from their own rows', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/effect_state')
      ? rows([{ play: A, state: { strokes: [1] }, saved_at: '2026-10-29T00:00:00+00:00' }])
      : rows([{ play: B }])));
    expect(await h.api.effectStates([A, B, 'x),y'])).toEqual({ [A]: { state: { strokes: [1] }, savedAt: '2026-10-29T00:00:00+00:00' } });
    const state = h.to('effect_state')[0]?.url.searchParams;
    expect([state?.get('select'), state?.get('play')]).toEqual(['play,state,saved_at', `in.(${A},${B})`]);
    expect(await h.api.myReleases([B, 'x),y'])).toEqual([B]);
    const released = h.to('effect_releases')[0]?.url.searchParams;
    expect([released?.get('select'), released?.get('play')]).toEqual(['play', `in.(${B})`]);
    expect(await h.api.effectStates([])).toEqual({});
    expect(await h.api.myReleases(['x),y'])).toEqual([]);
    expect(h.to('effect_state')).toHaveLength(1);
    expect(h.to('effect_releases')).toHaveLength(1);
  });

  it('limits every list read of spins: ordered, and never more than the row cap', async () => {
    const h = harness(() => rows([{ ...THREAD_ROW, origin_act_id: A }]));
    await h.api.spunFromMany([A, B], 120);
    await h.api.spunFrom(A);
    await h.api.spunFromMany([A], 5000);
    const spun = h.to('thread_list').map((r) => [r.url.searchParams.get('order'), r.url.searchParams.get('limit')]);
    expect(spun).toEqual([['created_at.asc', '120'], ['created_at.asc', '200'], ['created_at.asc', '1000']]);
  });

  it('refuses to put a non-id into a filter', async () => {
    const h = harness(() => rows([ACT_ROW]));
    expect(await h.api.history('x),id.neq.(y')).toEqual([]);
    expect(h.rest()).toEqual([]);
  });

  it('joins characters_public, character_profiles and gear_worn in three parallel reads, and defaults an absent profile', async () => {
    const worn = { character: B, layer: 0, gear: 'hat', x: 0.5, y: 0.1, w: 0.4, turn: -10 };
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/characters_public')) return rows([{ id: B, name: 'Bea', joined: '2026-10-01' }, { id: A, name: 'Al', joined: '2026-09-01' }]);
      if (r.url.pathname.endsWith('/gear_worn')) return rows([{ ...worn, layer: 1, gear: 'mustache' }, worn]);
      return rows([{ character: B, title: 'Champ', signature: '[b]hi[/b]', avatar_square: 'sq.webp', avatar_portrait: 'po.webp', square_frame: { x: 0, y: 0, w: 0.5, h: 0.5 }, portrait_frame: null, portrait_tallness: 1.5, pip_style: 'fancy', pronouns: PRONOUN_PRESETS.she }]);
    });
    const list = await h.api.characters([B, A]);
    expect(h.to('characters_public')[0]?.url.searchParams.get('id')).toBe(`in.(${B},${A})`);
    expect(h.to('character_profiles')[0]?.url.searchParams.get('character')).toBe(`in.(${B},${A})`);
    expect(h.to('character_profiles')[0]?.url.searchParams.get('select')?.split(',')).toEqual(expect.arrayContaining(['pronouns', 'portrait_tallness']));
    expect(h.to('gear_worn')[0]?.url.searchParams.get('character')).toBe(`in.(${B},${A})`);
    expect(h.to('gear_worn')[0]?.url.searchParams.get('select')).toBe('character,layer,gear,x,y,w,turn,view');
    expect(list).toEqual([
      { id: B, name: 'Bea', title: 'Champ', signature: '[b]hi[/b]', avatarSquare: `${URL_}/storage/v1/object/public/avatars/sq.webp`, avatarPortrait: `${URL_}/storage/v1/object/public/avatars/po.webp`, squareFrame: { x: 0, y: 0, w: 0.5, h: 0.5 }, portraitFrame: null, portraitTallness: 1.5, outfit: [{ gear: 'hat', x: 0.5, y: 0.1, w: 0.4, turn: -10, layer: 0, view: null }, { gear: 'mustache', x: 0.5, y: 0.1, w: 0.4, turn: -10, layer: 1, view: null }], trophies: [], pipStyle: 'fancy', pronouns: PRONOUN_PRESETS.she, joined: '2026-10-01', group: '' },
      { id: A, name: 'Al', title: '', signature: '', avatarSquare: null, avatarPortrait: null, squareFrame: null, portraitFrame: null, portraitTallness: null, outfit: [], trophies: [], pipStyle: 'default', pronouns: ENGINE_DEFAULT_PRONOUNS, joined: '2026-09-01', group: '' },
    ]);
  });

  it('reads gear_worn a page at a time, ordered, so past the row cap no piece is cut off silently', async () => {
    const pieces = Array.from({ length: 1500 }, (_, i) => ({ character: B, layer: i, gear: `g${i}`, x: 0.5, y: 0.5, w: 0.4, turn: 0 }));
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/gear_worn')) {
        const offset = Number(r.url.searchParams.get('offset') ?? 0);
        return rows(pieces.slice(offset, offset + Number(r.url.searchParams.get('limit'))));
      }
      if (r.url.pathname.endsWith('/characters_public')) return rows([{ id: B, name: 'Bea', joined: '2026-10-01' }]);
      return rows([{ character: B, title: '', signature: '', pip_style: 'default' }]);
    });
    const [bea] = await h.api.characters([B]);
    expect(bea!.outfit).toHaveLength(1500);
    expect(h.to('gear_worn').length).toBeGreaterThan(1);
    expect(h.to('gear_worn')[0]?.url.searchParams.get('order')).toBe('character.asc,layer.asc');
  });

  it('reads a piece\'s view: a name it knows as that name, anything else as null', async () => {
    const worn = { character: B, gear: 'hat', x: 0.5, y: 0.1, w: 0.4, turn: 0 };
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/characters_public')) return rows([{ id: B, name: 'Bea', joined: '2026-10-01' }]);
      if (r.url.pathname.endsWith('/gear_worn')) return rows([{ ...worn, layer: 0, view: 'front' }, { ...worn, layer: 1, view: 'sideways' }, { ...worn, layer: 2, view: null }]);
      return rows([{ character: B }]);
    });
    const [bea] = await h.api.characters([B]);
    expect(bea!.outfit.map((p) => p.view)).toEqual(['front', null, null]);
  });

  it('maps a profile projection\'s outfit and trophies (the shelf, with art URLs for an admin\'s kind)', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/set_profile') ? json({
      character: B, title: 'T', signature: 's', pip_style: 'default', pronouns: PRONOUN_PRESETS.she, portrait_tallness: 2,
      outfit: [{ gear: 'hat', x: 0.5, y: 0.1, w: 0.4, turn: 0, layer: 0, view: null }],
      trophies: [
        { award: A, trophy: 'belt', name: 'The Belt', line: 'x', art: null, belt: true, at: '2026-10-01T00:00:00+00:00', by: 'the Boss', season: null, held: true },
        { award: T, trophy: 'made-1', name: 'Mine', line: null, art: 'k.webp', sprite: { width: 16, height: 14 }, belt: false, at: '2026-10-01T00:00:00+00:00', by: 'an admin', season: null, held: null },
      ],
    }) : json({ id: B, name: 'Bea', joined: '2026-10-01' })));
    const set = await h.api.setProfile(B, 'T', 's', 'default');
    expect(set).toMatchObject({ ok: true, value: {
      portraitTallness: 2, outfit: [{ gear: 'hat', x: 0.5, y: 0.1, w: 0.4, turn: 0, layer: 0, view: null }],
      trophies: [{ award: A, trophy: 'belt', name: 'The Belt', art: null, belt: true, held: true, sprite: null }, { award: T, trophy: 'made-1', name: 'Mine', art: `${URL_}/storage/v1/object/public/trophies/k.webp`, belt: false, held: false, sprite: { width: 16, height: 14 } }],
    } });
  });

  it('reads the wardrobe, a page of trophies and a belt\'s lineage through their functions, and keeps the words of a refusal', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/my_wardrobe')) return json([{ gear: 'hat', rarity: 'rare', held: 2, worn_by: [B] }]);
      if (r.url.pathname.endsWith('/rpc/trophies_of')) return json({ awards: [{ award: A, trophy: 'p1', name: 'First', line: null, art: null, belt: false, at: '2026-10-01T00:00:00+00:00', by: 'the season', season: 3, move: null, shown: true, held: null }, { award: T, trophy: 'pet', name: 'Pet', line: null, art: null, sprite: { width: 3, height: 5, extra: 1 }, belt: false, at: '2026-10-01T00:00:00+00:00', by: 'Bo, the Boss', season: null, move: { act: B, thread: A, seq: 7 }, shown: false, held: null }], more: true });
      if (r.url.pathname.endsWith('/rpc/belt_lineage')) return r.body && (r.body as { trophy_key: string }).trophy_key === 'pet' ? json({ code: '22023', message: '"pet" is not a belt', details: null, hint: 'kayfabb.refusal' }, 400) : json({ reigns: [{ award: A, character: B, name: 'Bea', began: '2026-10-01T00:00:00+00:00', ended: null, by: 'an admin' }], more: true });
      return undefined;
    });
    expect(await h.api.wardrobe()).toEqual({ ok: true, value: [{ gear: 'hat', rarity: 'rare', held: 2, wornBy: [B] }] });
    expect(await h.api.trophies(B, { before: '2026-10-02T00:00:00+00:00', beforeId: T })).toEqual({
      awards: [{ award: A, trophy: 'p1', name: 'First', art: null, belt: false, held: false, sprite: null, line: null, at: '2026-10-01T00:00:00+00:00', by: 'the season', season: 3, move: null, shown: true, ended: null },
        { award: T, trophy: 'pet', name: 'Pet', art: null, belt: false, held: false, sprite: { width: 3, height: 5 }, line: null, at: '2026-10-01T00:00:00+00:00', by: 'Bo, the Boss', season: null, move: { act: B, thread: A, seq: 7 }, shown: false, ended: null }], more: true,
    });
    expect(h.to('rpc/trophies_of')[0]?.body).toEqual({ of_character: B, before: '2026-10-02T00:00:00+00:00', before_id: T, most: 50 });
    expect(await h.api.beltLineage('belt')).toEqual({ ok: true, value: { reigns: [{ award: A, character: B, name: 'Bea', began: '2026-10-01T00:00:00+00:00', ended: null, by: 'an admin' }], more: true } });
    expect(h.to('rpc/belt_lineage')[0]?.body).toEqual({ trophy_key: 'belt', before: null, before_id: null, most: 20 });
    await h.api.beltLineage('belt', { before: '2026-10-02T00:00:00+00:00', beforeId: T });
    expect(h.to('rpc/belt_lineage')[1]?.body).toEqual({ trophy_key: 'belt', before: '2026-10-02T00:00:00+00:00', before_id: T, most: 20 });
    expect(await h.api.beltLineage('pet')).toEqual({ ok: false, error: '"pet" is not a belt' });
  });

  it('saves an outfit, the shown trophies and rolls an event through the wardrobe function, as the player\'s own session; null is a roll that found nothing', async () => {
    const piece = { gear: 'hat', x: 0.5, y: 0.1, w: 0.4, turn: 0, layer: 0, view: null };
    const found = { event: A, outcome: 'gear', item: 'hat', rarity: 'common', eventRarity: 'rare', line: 'You find {item}.', lineKey: 'found', character: B };
    const h = harness((r) => {
      const body = r.body as { action?: string } | null;
      if (r.url.pathname !== '/functions/v1/wardrobe') return undefined;
      if (body?.action === 'setOutfit') return json({ worn: 1 });
      if (body?.action === 'showTrophies') return json({ error: '3 trophies are shown; at most 2' }, 400);
      return json({ event: found });
    });
    expect(await h.api.setOutfit(B, [piece])).toEqual({ ok: true, value: { worn: 1 } });
    expect(await h.api.showTrophies(B, [A, T, C])).toEqual({ ok: false, error: '3 trophies are shown; at most 2' });
    expect(await h.api.randomEvent(B)).toEqual({ ok: true, value: { event: A, outcome: 'gear', item: 'hat', rarity: 'common', eventRarity: 'rare', line: 'You find {item}.', lineKey: 'found', character: B } });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/wardrobe').map((r) => r.body)).toEqual([
      { action: 'setOutfit', character: B, pieces: [piece] }, { action: 'showTrophies', character: B, awards: [A, T, C] }, { action: 'randomEvent', character: B },
    ]);
    const none = harness((r) => (r.url.pathname === '/functions/v1/wardrobe' ? json({ event: null }) : undefined));
    expect(await none.api.randomEvent(B)).toEqual({ ok: true, value: null });
    /* An answer that is not an event (an outcome or rarity it does not know) is no event, and nothing is invented from it. */
    for (const bad of [{ ...found, outcome: 'jackpot' }, { ...found, rarity: 'mythic' }, { ...found, eventRarity: 'mythic' }, { ...found, outcome: 'gear', item: 3 }]) {
      const odd = harness((r) => (r.url.pathname === '/functions/v1/wardrobe' ? json({ event: bad }) : undefined));
      expect(await odd.api.randomEvent(B), JSON.stringify(bad)).toMatchObject({ ok: false });
    }
    const noKey = harness((r) => (r.url.pathname === '/functions/v1/wardrobe' ? json({ event: { event: A, outcome: 'line', item: null, rarity: null, line: 'Nothing.', character: B } }) : undefined));
    expect(await noKey.api.randomEvent(B)).toEqual({ ok: true, value: { event: A, outcome: 'line', item: null, rarity: null, eventRarity: 'common', line: 'Nothing.', character: B } });
    const lost = harness((r) => (r.url.pathname === '/functions/v1/wardrobe' ? new TypeError('network') : undefined));
    expect(await lost.api.randomEvent(B)).toMatchObject({ ok: false, uncertain: true });
  });

  it('an admin gives gear and trophies through their functions, and makes a trophy by storing its art first', async () => {
    const h = harness((r) => {
      if (r.url.pathname === '/functions/v1/trophy-art') return json({ key: 'art.webp', width: 16, height: 14 });
      if (r.url.pathname.endsWith('/rpc/grant_gear')) return json({ granted: 2 });
      if (r.url.pathname.endsWith('/rpc/award_trophy')) return json({ award: A });
      if (r.url.pathname.endsWith('/rpc/reverse_award')) return json({ reversed: A });
      if (r.url.pathname.endsWith('/rpc/make_trophy')) return json({ trophy: 'made-1' });
      if (r.url.pathname.endsWith('/rpc/give_failed_award')) return json({ award: A });
      if (r.url.pathname.endsWith('/rpc/trophy_award_failures')) return json({ failures: [{ id: A, move: T, season: null, at: '2026-10-01T00:00:00+00:00', error: 'x', trophy: 'met', open: true, characters: [{ id: B, name: 'Bea', given: false }, { id: C, name: 'Cy', place: 2, given: true }] }, { id: B, move: null, season: 3, at: '2026-10-01T00:00:00+00:00', error: 'y', trophy: null, open: false, characters: null }], more: true });
      return undefined;
    });
    expect(await h.api.grantGear(B, 'hat', 2)).toEqual({ ok: true, value: { granted: 2 } });
    expect(await h.api.awardTrophy('pet', B, 'good')).toEqual({ ok: true, value: { award: A } });
    expect(await h.api.reverseAward(A)).toEqual({ ok: true, value: { reversed: A } });
    expect(await h.api.makeTrophy('Mine', 'words', { file: new Blob(['x'], { type: 'image/webp' }), width: 5, height: 5 }, true)).toEqual({ ok: true, value: { trophy: 'made-1' } });
    expect(await h.api.makeTrophy('Plain', null, null, false)).toEqual({ ok: true, value: { trophy: 'made-1' } });
    expect(h.to('rpc/grant_gear')[0]?.body).toEqual({ of_character: B, gear_key: 'hat', copies: 2 });
    expect(h.to('rpc/award_trophy')[0]?.body).toEqual({ trophy_key: 'pet', of_character: B, said: 'good' });
    expect(h.to('rpc/reverse_award')[0]?.body).toEqual({ of_award: A });
    expect(h.to('rpc/make_trophy').map((r) => r.body)).toEqual([{ trophy_name: 'Mine', said: 'words', art_key: 'art.webp', art_width: 16, art_height: 14, is_belt: true }, { trophy_name: 'Plain', said: null, art_key: null, art_width: null, art_height: null, is_belt: false }]);
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/trophy-art')).toHaveLength(1);
    const sent = h.log.find((r) => r.url.pathname === '/functions/v1/trophy-art')?.body as FormData;
    expect((sent.get('file') as File).name).toBe('art.webp');
    /* A stored picture that answers no key is no picture: the kind is not made without it. */
    const keyless = harness((r) => (r.url.pathname === '/functions/v1/trophy-art' ? json({}) : undefined));
    expect(await keyless.api.makeTrophy('Mine', null, { file: new Blob(['x'], { type: 'image/webp' }), width: 16, height: 14 }, false)).toMatchObject({ ok: false });
    expect(keyless.to('rpc/make_trophy')).toHaveLength(0);
    /* The release window: an old function answers a key and no size, which is no refusal; the size sent is null, never the client's own numbers. */
    const old = harness((r) => {
      if (r.url.pathname === '/functions/v1/trophy-art') return json({ key: 'old.webp' });
      if (r.url.pathname.endsWith('/rpc/make_trophy')) return json({ trophy: 'made-2' });
      return undefined;
    });
    expect(await old.api.makeTrophy('Old', null, { file: new Blob(['x'], { type: 'image/webp' }), width: 16, height: 14 }, false)).toEqual({ ok: true, value: { trophy: 'made-2' } });
    expect(old.to('rpc/make_trophy')[0]?.body).toEqual({ trophy_name: 'Old', said: null, art_key: 'old.webp', art_width: null, art_height: null, is_belt: false });
    /* Only one number answered: the kind is smooth and both are sent null, with no refusal after the file is stored. */
    const half = harness((r) => {
      if (r.url.pathname === '/functions/v1/trophy-art') return json({ key: 'half.webp', width: 16 });
      if (r.url.pathname.endsWith('/rpc/make_trophy')) return json({ trophy: 'made-3' });
      return undefined;
    });
    expect(await half.api.makeTrophy('Half', null, { file: new Blob(['x'], { type: 'image/webp' }), width: 16, height: 14 }, false)).toEqual({ ok: true, value: { trophy: 'made-3' } });
    expect(half.to('rpc/make_trophy')[0]?.body).toEqual({ trophy_name: 'Half', said: null, art_key: 'half.webp', art_width: null, art_height: null, is_belt: false });
    expect(await h.api.trophyAwardFailures({ before: '2026-10-02T00:00:00+00:00', beforeId: C, beforeOpen: true })).toEqual({ ok: true, value: { more: true, failures: [
      { id: A, move: T, season: null, at: '2026-10-01T00:00:00+00:00', error: 'x', trophy: 'met', open: true, characters: [{ id: B, name: 'Bea', given: false }, { id: C, name: 'Cy', place: 2, given: true }] },
      { id: B, move: null, season: 3, at: '2026-10-01T00:00:00+00:00', error: 'y', trophy: null, open: false, characters: null }] } });
    expect(h.to('rpc/trophy_award_failures')[0]?.body).toEqual({ before: '2026-10-02T00:00:00+00:00', before_id: C, before_open: true, most: 50 });
    expect(await h.api.giveFailedAward(A, B)).toEqual({ ok: true, value: { award: A } });
    expect(h.to('rpc/give_failed_award')[0]?.body).toEqual({ failure: A, of_character: B });
  });

  it('an admin reads the awards given and finds a character by name, through their functions', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/admin_awards')) return json({ awards: [{ award: A, trophy: 'pet', name: 'Pet', art: null, sprite: { width: 16, height: 14 }, belt: false, character: B, to: 'Bea', by: 'an admin', at: '2026-10-01T00:00:00+00:00', line: null, reversed: true }], kinds: [{ key: 'pet', name: 'Pet', belt: false, made: false, art: null, sprite: { width: '16', height: 14 } }], more: true });
      if (r.url.pathname.endsWith('/rpc/admin_character_named')) return json(r.body && (r.body as { of_name: string }).of_name === 'Bea' ? { id: B, name: 'Bea' } : null);
      return undefined;
    });
    expect(await h.api.adminAwards({ before: '2026-10-02T00:00:00+00:00', beforeId: A })).toEqual({ ok: true, value: {
      awards: [{ award: A, trophy: 'pet', name: 'Pet', art: null, sprite: { width: 16, height: 14 }, belt: false, character: B, face: null, to: 'Bea', by: 'an admin', at: '2026-10-01T00:00:00+00:00', line: null, reversed: true }],
      kinds: [{ key: 'pet', name: 'Pet', belt: false, made: false, art: null, sprite: null }], more: true } });
    expect(h.to('rpc/admin_awards')[0]?.body).toEqual({ before: '2026-10-02T00:00:00+00:00', before_id: A, most: 20 });
    expect(await h.api.adminCharacterNamed('Bea')).toEqual({ ok: true, value: { id: B, name: 'Bea' } });
    expect(await h.api.adminCharacterNamed('Nobody')).toEqual({ ok: true, value: null });
  });

  it('an admin\'s award reads as reversed only where the database says true', async () => {
    const row = (reversed: unknown) => ({ award: A, trophy: 'pet', name: 'Pet', art: null, sprite: null, belt: false, character: B, to: 'Bea', by: 'an admin', at: '2026-10-01T00:00:00+00:00', line: null, reversed });
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/admin_awards') ? json({ awards: [row(false), row(true), row(null)], kinds: [], more: false }) : undefined));
    const got = await h.api.adminAwards();
    expect(got.ok && got.value.awards.map((a) => a.reversed)).toEqual([false, true, false]);
  });

  it('reads a sprite only where both sides are whole numbers from 1 to 16', async () => {
    const row = (sprite: unknown) => ({ award: A, trophy: 'p1', name: 'N', line: null, art: null, sprite, belt: false, at: '2026-10-01T00:00:00+00:00', by: 'an admin', season: null, move: null, shown: false, held: null });
    const cases: [unknown, unknown][] = [[{ width: 16, height: 1 }, { width: 16, height: 1 }], [{ width: 0, height: 5 }, null], [{ width: 20, height: 5 }, null], [{ width: 5, height: 17 }, null], [{ width: 2.5, height: 5 }, null], [{ width: 5 }, null], [null, null]];
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/trophies_of') ? json({ awards: cases.map(([s]) => row(s)), more: false }) : undefined));
    expect((await h.api.trophies(B)).awards.map((a) => a.sprite)).toEqual(cases.map(([, want]) => want));
  });

  it('reads an award\'s season only where it is a number', async () => {
    const row = (season: unknown) => ({ award: A, trophy: 'p1', name: 'N', line: null, art: null, sprite: null, belt: false, at: '2026-10-01T00:00:00+00:00', by: 'the season', season, move: null, shown: false, held: null });
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/trophies_of') ? json({ awards: [row(3), row(null), row('3')], more: false }) : undefined));
    expect((await h.api.trophies(B)).awards.map((a) => a.season)).toEqual([3, null, null]);
  });

  it('marks a set as unread only where a profile row came without one: a row with a set, and a character with no row, carry no marker', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/characters_public') ? rows([{ id: A, name: 'Al', joined: '2026-09-01' }, { id: B, name: 'Bea', joined: '2026-10-01' }, { id: C, name: 'Cy', joined: '2026-10-02' }]) : rows([{ character: A, title: 'T' }, { character: B, pronouns: PRONOUN_PRESETS.she }])));
    const [al, bea, cy] = await h.api.characters([A, B, C]);
    expect(al).toMatchObject({ pronouns: ENGINE_DEFAULT_PRONOUNS, pronounsUnread: true });
    expect(bea?.pronouns).toEqual(PRONOUN_PRESETS.she);
    expect(bea).not.toHaveProperty('pronounsUnread');
    /* No profile row at all: nothing is stored to overwrite, so the engine's it/its may be shown and saved (set_profile makes the row). */
    expect(cy?.pronouns).toEqual(ENGINE_DEFAULT_PRONOUNS);
    expect(cy).not.toHaveProperty('pronounsUnread');
  });

  it('builds the board index from boards_now (the names as Acts say them now) and thread_list', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/boards_now')) return rows([{ id: C, slug: 'general', name: 'General', description: 'All', is_system: false, created_at: 'x' }]);
      if (r.url.pathname.endsWith('/board_counts')) return rows([{ board: C, threads: 12 }]);
      return rows([THREAD_ROW]);
    });
    const [board] = await h.api.boards();
    expect(h.to('boards_now')[0]?.url.searchParams.get('select')).toBe('id,slug,name,description,is_system,move_act');
    expect(h.to('board_counts')[0]?.url.searchParams.get('select')).toBe('board,threads');
    expect(h.to('thread_list').every((r) => r.method === 'GET' && !(r.headers.get('prefer') ?? '').includes('count'))).toBe(true);
    expect(board).toEqual({ id: C, slug: 'general', name: 'General', description: 'All', isSystem: false, moveAct: null, threadCount: 12, lastAt: '2026-10-01T10:00:00+00:00', lastCharacter: B, lastThread: T, lastTitle: 'A title' });
    const latest = h.to('thread_list').find((r) => r.method === 'GET');
    expect(latest?.url.searchParams.get('order')).toBe('last_at.desc');
    expect(latest?.url.searchParams.get('limit')).toBe('1');
  });

  it('maps my_characters, with a pending Turn only when one is waiting', async () => {
    const base = { name: 'Bea', class: 'face', class_since: '2026-09-01T00:00:00+00:00', turn_opens_at: null, debuted_at: '2026-09-02T00:00:00+00:00', retired_at: null, pending_class: null, pending_loudness: null, pending_show_from: null, pending_show_to: null, takes_effect_at: null, presence_hidden: false, class_due_at: null };
    const h = harness(() => rows([{ id: B, ...base, pronouns: PRONOUN_PRESETS.she }, { id: A, ...base, name: 'Al', presence_hidden: true, class_due_at: '2026-10-31T00:00:00+00:00', pending_class: 'heel', pending_loudness: 'announced', pending_show_from: true, pending_show_to: false, takes_effect_at: '2026-11-01T00:00:00+00:00', pending_announce_act: A, pending_announce_thread: T, pending_announce_seq: 4, pending_announce_title: 'Where it was said' }]));
    const mine = await h.api.myCharacters();
    expect(h.rest().map((r) => r.url.pathname)).toEqual(['/rest/v1/my_characters']);
    expect(mine[0]).toEqual({ id: B, name: 'Bea', pronouns: PRONOUN_PRESETS.she, class: 'face', classSince: '2026-09-01T00:00:00+00:00', classShownAt: null, classDueAt: null, turnOpensAt: null, debutedAt: '2026-09-02T00:00:00+00:00', retiredAt: null, pendingTurn: null, presenceHidden: false });
    expect(mine[1]?.presenceHidden).toBe(true);
    // A character with no profile row has no set to say: the engine's it/its.
    expect(mine[1]?.pronouns).toEqual(ENGINE_DEFAULT_PRONOUNS);
    // When a Turn that waited past a reveal was due (0074): a wiring no other test holds (#179).
    expect(mine[1]?.classDueAt).toBe('2026-10-31T00:00:00+00:00');
    expect(mine[1]?.pendingTurn).toEqual({ class: 'heel', loudness: 'announced', showFrom: true, showTo: false, takesEffectAt: '2026-11-01T00:00:00+00:00', announced: { act: A, thread: T, seq: 4, title: 'Where it was said' } });
    expect(mine[0]?.pendingTurn).toBeNull();
  });

  it('reads the caller\'s own taken-name application from my_application, and none as null', async () => {
    const h = harness(() => json({ name: 'Gloomba', class: 'heel', pronouns: PRONOUN_PRESETS.he }));
    expect(await h.api.myApplication()).toEqual({ name: 'Gloomba', class: 'heel', pronouns: PRONOUN_PRESETS.he });
    expect(h.rest().map((r) => r.url.pathname)).toEqual(['/rest/v1/rpc/my_application']);
    expect(await harness(() => json(null)).api.myApplication()).toBeNull();
    for (const bad of [() => json([]), () => json('Gloomba'), () => json({ message: 'no' }, 500)]) await expect(harness(bad).api.myApplication()).rejects.toMatchObject({ kind: 'server' });
  });

  it('reads the wallet from my_wallet and the cap from settings when there is no row', async () => {
    expect(await harness(() => rows([{ balance: 250, cap: 500 }])).api.wallet()).toEqual({ balance: 250, cap: 500 });
    const h = harness((r) => (r.url.pathname.endsWith('/screen_settings') ? rows([{ settings: { walletCap: 700 } }]) : rows([])));
    expect(await h.api.wallet()).toEqual({ balance: 0, cap: 700 });
  });

  it('reads the old voice window and floor from screen_settings, and the compiled defaults when it lacks them', async () => {
    // The compiled defaults the web lays a missing key over are Divided World's own.
    expect(fallbackSettings).toMatchObject({ oldVoiceWindow: 1024, oldVoicePromptFloor: 256 });
    const without = harness((r) => (r.url.pathname.endsWith('/screen_settings') ? rows([{ settings: { walletCap: 700 } }]) : rows([])));
    expect(await without.api.settings()).toMatchObject({ oldVoiceWindow: 1024, oldVoicePromptFloor: 256 });
    const held = harness((r) => (r.url.pathname.endsWith('/screen_settings') ? rows([{ settings: { oldVoiceWindow: 4096, oldVoicePromptFloor: 512 } }]) : rows([])));
    expect(await held.api.settings()).toMatchObject({ oldVoiceWindow: 4096, oldVoicePromptFloor: 512 });
  });

  it('maps the tilt both ways, and keeps it off when a row lacks it', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/set_preferences')) return json({ theme: 'system', postbit: 'side', motion: 'system', smoke: 'full', contrast: 'standard', text_size: 100, tilt: 'on', effects: 'bright' });
      return rows([{ theme: 'system', postbit: 'side', motion: 'system', smoke: 'full', contrast: 'standard', text_size: 100, tilt: 'on', effects: 'bright' }]);
    });
    expect(((await h.api.preferences())).tilt).toBe('on');
    expect(h.to('account_preferences')[0]?.url.searchParams.get('select')).toContain('text_size,tilt,effects,game_sound,game_volume,interface_sound,interface_volume,cues_closed,cues_followed');
    expect(await h.api.setPreferences({ tilt: 'on' })).toMatchObject({ ok: true, value: { tilt: 'on' } });
    expect(h.to('rpc/set_preferences')[0]?.body).toMatchObject({ tilt: 'on' });
    expect(((await h.api.preferences())).effects).toBe('bright');
    expect(await h.api.setPreferences({ effects: 'bright' })).toMatchObject({ ok: true, value: { effects: 'bright' } });
    expect(h.to('rpc/set_preferences')[1]?.body).toMatchObject({ effects: 'bright' });
    const bare = harness(() => rows([{ theme: 'default' }]));
    expect(await bare.api.preferences()).toMatchObject({ gameSound: 'off', gameVolume: 80, interfaceSound: 'off', interfaceVolume: 80 });
    expect(await h.api.setPreferences({ gameSound: 'on', interfaceVolume: 35 })).toMatchObject({ ok: true });
    expect(h.to('rpc/set_preferences')[2]?.body).toMatchObject({ game_sound: 'on', game_volume: null, interface_sound: null, interface_volume: 35 });
    expect(((await bare.api.preferences())).tilt).toBe('off');
    expect(((await bare.api.preferences())).effects).toBe('standard');
  });

  it('answers preferences with the defaults when no row exists', async () => {
    const h = harness(() => rows([]));
    expect(await h.api.preferences()).toEqual({ theme: 'default', mode: 'system', postbit: 'side', motion: 'system', smoke: 'full', contrast: 'standard', textSize: 100, tilt: 'off', effects: 'standard', gameSound: 'off', gameVolume: 80, interfaceSound: 'off', interfaceVolume: 80, cuesClosed: [], cuesFollowed: [], alertsSeenAt: null, settlementSeen: null, toasts: null, welcomedAt: null, tips: 'on', tipsSeen: [], titlebarFrom: null, titlebarTo: null, captions: 'important' });
  });

  it('reads the glass\'s three preferences from their columns and sends them to set_preferences by its parameter names', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/set_preferences')) return json({ theme: 'dark', postbit: 'side', motion: 'system', smoke: 'off', contrast: 'high', text_size: 200, cues_closed: ['whoops'] });
      return rows([{ theme: 'dark', postbit: 'side', motion: 'system', smoke: 'low', contrast: 'high', text_size: 150 }]);
    });
    expect(await h.api.preferences()).toEqual({ theme: 'dark', mode: 'system', postbit: 'side', motion: 'system', smoke: 'low', contrast: 'high', textSize: 150, tilt: 'off', effects: 'standard', gameSound: 'off', gameVolume: 80, interfaceSound: 'off', interfaceVolume: 80, cuesClosed: [], cuesFollowed: [], alertsSeenAt: null, settlementSeen: null, toasts: null, welcomedAt: null, tips: 'on', tipsSeen: [], titlebarFrom: null, titlebarTo: null, captions: 'important' });
    expect(h.to('account_preferences')[0]?.url.searchParams.get('select')).toBe('theme,mode,postbit,motion,smoke,contrast,text_size,tilt,effects,game_sound,game_volume,interface_sound,interface_volume,cues_closed,cues_followed,alerts_seen_at,settlement_seen,toasts,welcomed_at,tips,tips_seen,titlebar_from,titlebar_to,captions');
    expect(await h.api.setPreferences({ smoke: 'off', contrast: 'high', textSize: 200 })).toEqual({ ok: true, value: { theme: 'dark', mode: 'system', postbit: 'side', motion: 'system', smoke: 'off', contrast: 'high', textSize: 200, tilt: 'off', effects: 'standard', gameSound: 'off', gameVolume: 80, interfaceSound: 'off', interfaceVolume: 80, cuesClosed: ['whoops'], cuesFollowed: [], alertsSeenAt: null, settlementSeen: null, toasts: null, welcomedAt: null, tips: 'on', tipsSeen: [], titlebarFrom: null, titlebarTo: null, captions: 'important' } });
    expect(h.to('rpc/set_preferences')[0]?.body).toEqual({ theme: null, mode: null, postbit: null, motion: null, smoke: 'off', contrast: 'high', text_size: 200, tilt: null, effects: null, game_sound: null, game_volume: null, interface_sound: null, interface_volume: null, toasts: null, toasts_default: false, titlebar_from: null, titlebar_to: null, titlebar_default: false, captions: null });
  });

  it('reads the kinds that toast (null where never chosen, an empty list where chosen so), drops a kind it does not know, and sends a choice or a reset by set_preferences\' parameter names', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/set_preferences')) return json({ theme: 'system', postbit: 'side', motion: 'system', smoke: 'full', contrast: 'standard', text_size: 100, cues_closed: [], toasts: ['quote', 'someday'] });
      return rows([{ theme: 'system', toasts: [] }]);
    });
    expect((await h.api.preferences()).toasts).toEqual([]);
    expect(await h.api.setPreferences({ toasts: ['quote', 'someday' as never] })).toMatchObject({ ok: true, value: { toasts: ['quote'] } });
    expect(h.to('rpc/set_preferences')[0]?.body).toMatchObject({ toasts: ['quote', 'someday'], toasts_default: false });
    await h.api.setPreferences({ toasts: null });
    expect(h.to('rpc/set_preferences')[1]?.body).toMatchObject({ toasts: null, toasts_default: true });
    await h.api.setPreferences({ smoke: 'low' });
    expect(h.to('rpc/set_preferences')[2]?.body).toMatchObject({ toasts: null, toasts_default: false });
    await h.api.setPreferences({ titlebarFrom: '#aabbcc', titlebarTo: '#112233' });
    expect(h.to('rpc/set_preferences')[3]?.body).toMatchObject({ titlebar_from: '#aabbcc', titlebar_to: '#112233', titlebar_default: false });
    await h.api.setPreferences({ titlebarDefault: true });
    expect(h.to('rpc/set_preferences')[4]?.body).toMatchObject({ titlebar_from: null, titlebar_to: null, titlebar_default: true });
    await h.api.setPreferences({ captions: 'all' });
    expect(h.to('rpc/set_preferences')[5]?.body).toMatchObject({ captions: 'all' });
    await h.api.setPreferences({ smoke: 'low' });
    expect(h.to('rpc/set_preferences')[6]?.body).toMatchObject({ captions: null });
  });
  it('reads the captions level, and an unknown one as the default', async () => {
    const some = (c: string) => harness(() => rows([{ theme: 'default', captions: c }]));
    expect(await some('off').api.preferences()).toMatchObject({ captions: 'off' });
    expect(await some('all').api.preferences()).toMatchObject({ captions: 'all' });
    expect(await some('louder').api.preferences()).toMatchObject({ captions: 'important' });
  });

  it('reads the account\'s two marks and moves them by see_alerts and see_settlement, answering the mark as it stands', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/see_alerts')) return json({ seen: '2026-10-29T08:17:00+00:00' });
      if (r.url.pathname.endsWith('/rpc/see_settlement')) return json({ seen: '2026-10-30T08:17:00+00:00' });
      return rows([{ alerts_seen_at: '2026-10-29T08:17:00+00:00', settlement_seen: '2026-10-30T08:17:00+00:00' }]);
    });
    expect(await h.api.preferences()).toMatchObject({ alertsSeenAt: '2026-10-29T08:17:00+00:00', settlementSeen: '2026-10-30T08:17:00+00:00' });
    expect(await h.api.seeAlerts('2026-10-01T00:00:00Z')).toEqual({ ok: true, value: '2026-10-29T08:17:00+00:00' });
    expect(await h.api.seeSettlement('2026-10-30T08:17:00Z')).toEqual({ ok: true, value: '2026-10-30T08:17:00+00:00' });
    expect(h.to('rpc/see_alerts')[0]?.body).toEqual({ at: '2026-10-01T00:00:00Z' });
    expect(h.to('rpc/see_settlement')[0]?.body).toEqual({ ends_at: '2026-10-30T08:17:00Z' });
  });

  it('reads when the account was opened through my_account_opened, and rejects when it answers none', async () => {
    let answer: unknown = '2026-10-29T08:17:00+00:00';
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/my_account_opened') ? json(answer) : undefined));
    expect(await h.api.accountOpenedAt()).toBe('2026-10-29T08:17:00+00:00');
    expect(h.to('rpc/my_account_opened')).toHaveLength(1);
    answer = null;
    await expect(h.api.accountOpenedAt()).rejects.toThrow();
  });

  it('reads the Alerts through my_alerts, a page at a time from a cursor, and the count through my_alerts_unread, bounded', async () => {
    const written = { kind: 'quote', sub: null, act: A, character: B, at: '2026-10-29T08:17:00+00:00', thread: T, name: 'Ana Face', title: 'A title', count: null };
    const followed = { kind: 'followed', sub: null, act: null, character: null, at: '2026-10-29T09:00:00+00:00', thread: T, name: null, title: 'A title', count: 4 };
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/my_alerts')) return json([followed, written, { ...written, kind: 'someFutureKind' }]);
      if (r.url.pathname.endsWith('/rpc/my_alerts_unread')) return json(r.method === 'POST' ? 27 : 0);
      return undefined;
    });
    expect(await h.api.alerts()).toEqual([
      { kind: 'followed', sub: null, act: null, character: null, at: '2026-10-29T09:00:00+00:00', thread: T, name: null, title: 'A title', count: 4 },
      { kind: 'quote', sub: null, act: A, character: B, at: '2026-10-29T08:17:00+00:00', thread: T, name: 'Ana Face', title: 'A title', count: null },
    ]);
    await h.api.alerts('2026-10-29T08:17:00+00:00');
    expect(h.to('rpc/my_alerts').map((r) => r.body)).toEqual([{ before: null, most: 30 }, { before: '2026-10-29T08:17:00+00:00', most: 30 }]);
    /* A server that answered more than the bound is still read at it. */
    expect(await h.api.alertsUnread()).toBe(10);
  });

  it('reads whether a settlement moved the caller through my_settlement_moved: its count and time, and null for no row', async () => {
    const h = harness((r) => {
      if (!r.url.pathname.endsWith('/rpc/my_settlement_moved')) return undefined;
      const id = (r.body as { settlement: string }).settlement;
      return json(id === '7' ? [{ count: 2, applied_at: '2026-11-02T08:00:01+00:00' }] : []);
    });
    expect(await h.api.settlementMoved('7')).toEqual({ count: 2, at: '2026-11-02T08:00:01+00:00' });
    expect(await h.api.settlementMoved('8')).toBeNull();
    expect(await h.api.settlementMoved('x')).toBeNull();
    expect(h.to('rpc/my_settlement_moved').map((r) => r.body)).toEqual([{ settlement: '7' }, { settlement: '8' }, { settlement: 'x' }]);
  });

  it('rejects settlementMoved when the read fails', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/my_settlement_moved') ? json({ message: 'down' }, 500) : undefined));
    await expect(h.api.settlementMoved('7')).rejects.toThrow();
  });

  it('maps the marks an answer carries (set_preferences, close_cue) into the preferences', async () => {
    const marks = { alerts_seen_at: '2026-10-29T08:17:00+00:00', settlement_seen: '2026-10-30T08:17:00+00:00' };
    const h = harness((r) => json({ theme: 'dark', postbit: 'side', motion: 'system', smoke: 'low', contrast: 'high', text_size: 150, cues_closed: ['whoops'], ...marks }));
    const want = { ok: true, value: { theme: 'dark', mode: 'system', postbit: 'side', motion: 'system', smoke: 'low', contrast: 'high', textSize: 150, tilt: 'off', effects: 'standard', gameSound: 'off', gameVolume: 80, interfaceSound: 'off', interfaceVolume: 80, cuesClosed: ['whoops'], cuesFollowed: [], alertsSeenAt: marks.alerts_seen_at, settlementSeen: marks.settlement_seen, toasts: null, welcomedAt: null, tips: 'on', tipsSeen: [], titlebarFrom: null, titlebarTo: null, captions: 'important' } };
    expect(await h.api.setPreferences({ smoke: 'low' })).toEqual(want);
    expect(await h.api.closeCue('whoops')).toEqual(want);
  });

  it('reads the tips from their columns and calls the six tip functions by their names', async () => {
    const mine = { theme: 'system', postbit: 'side', motion: 'system', smoke: 'full', contrast: 'standard', text_size: 100, cues_closed: [] };
    const answer = { ...mine, welcomed_at: '2026-11-02T10:00:00+00:00', tips: 'off', tips_seen: ['grid'] };
    const h = harness((r) => (r.url.pathname.includes('/rpc/') ? json(answer) : rows([answer])));
    const want = { welcomedAt: '2026-11-02T10:00:00+00:00', tips: 'off', tipsSeen: ['grid'] };
    expect(await h.api.preferences()).toMatchObject(want);
    expect(await h.api.seeWelcome()).toMatchObject({ ok: true, value: want });
    expect(await h.api.seeTip('grid')).toMatchObject({ ok: true, value: want });
    expect(h.to('rpc/see_tip')[0]?.body).toEqual({ key: 'grid' });
    expect(await h.api.skipTips()).toMatchObject({ ok: true, value: want });
    expect(await h.api.resumeTips()).toMatchObject({ ok: true, value: want });
    expect(await h.api.restoreTips()).toMatchObject({ ok: true, value: want });
    expect(await h.api.replayTour()).toMatchObject({ ok: true, value: want });
    for (const f of ['see_welcome', 'skip_tips', 'resume_tips', 'restore_tips', 'replay_tour']) expect(h.to(`rpc/${f}`)).toHaveLength(1);
    /* A row without the columns (an older server) is the defaults. */
    const old = harness(() => rows([mine]));
    expect(await old.api.preferences()).toMatchObject({ welcomedAt: null, tips: 'on', tipsSeen: [], titlebarFrom: null, titlebarTo: null });
  });

  it('reads the two cue lists from their columns and calls close_cue and follow_cue by their parameter name', async () => {
    const mine = { theme: 'system', postbit: 'side', motion: 'system', smoke: 'full', contrast: 'standard', text_size: 100 };
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/close_cue')) return json({ ...mine, cues_closed: ['whoops', 'stick-around'], cues_followed: ['autocorrect'] });
      if (r.url.pathname.endsWith('/rpc/follow_cue')) return json({ ...mine, cues_closed: ['whoops'], cues_followed: ['autocorrect', 'graffiti'] });
      return rows([{ ...mine, cues_closed: ['whoops'], cues_followed: ['autocorrect'] }]);
    });
    expect(await h.api.preferences()).toMatchObject({ cuesClosed: ['whoops'], cuesFollowed: ['autocorrect'] });
    expect('cardsMet' in await h.api.preferences()).toBe(false);
    expect(await h.api.closeCue('stick-around')).toMatchObject({ ok: true, value: { cuesClosed: ['whoops', 'stick-around'], cuesFollowed: ['autocorrect'] } });
    expect(h.to('rpc/close_cue')[0]?.body).toEqual({ card: 'stick-around' });
    expect(await h.api.followCue('graffiti')).toMatchObject({ ok: true, value: { cuesClosed: ['whoops'], cuesFollowed: ['autocorrect', 'graffiti'] } });
    expect(h.to('rpc/follow_cue')[0]?.body).toEqual({ card: 'graffiti' });
    expect('meetCard' in h.api).toBe(false);
  });

  it('reads only the string keys of a cue list, and a missing or malformed list as empty', async () => {
    const mine = { theme: 'system', postbit: 'side', motion: 'system', smoke: 'full', contrast: 'standard', text_size: 100 };
    const odd = harness(() => rows([{ ...mine, cues_closed: ['whoops', 7, null], cues_followed: 'x' }]));
    expect(await odd.api.preferences()).toMatchObject({ cuesClosed: ['whoops'], cuesFollowed: [] });
    const half = harness(() => rows([{ ...mine, cues_closed: ['whoops'] }]));
    expect(await half.api.preferences()).toMatchObject({ cuesClosed: ['whoops'], cuesFollowed: [] });
    const other = harness(() => rows([{ ...mine, cues_followed: ['autocorrect'] }]));
    expect(await other.api.preferences()).toMatchObject({ cuesClosed: [], cuesFollowed: ['autocorrect'] });
  });

  it('returns a close_cue and a follow_cue refusal as the server\'s own words', async () => {
    const h = harness(() => json({ code: '22023', message: 'at most 64 cues are kept as closed', hint: 'kayfabb.refusal' }, 400));
    expect(await h.api.closeCue('one-too-many')).toEqual({ ok: false, error: 'at most 64 cues are kept as closed' });
    const g = harness(() => json({ code: '22023', message: 'at most 64 cues are kept as followed', hint: 'kayfabb.refusal' }, 400));
    expect(await g.api.followCue('one-too-many')).toEqual({ ok: false, error: 'at most 64 cues are kept as followed' });
  });

  it('keys tallies, view counts and reading by id', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/reaction_tallies')) return rows([{ act: A, kind: 'fire', count: 3 }, { act: A, kind: 'facepalm', count: 1 }]);
      if (r.url.pathname.endsWith('/thread_view_counts')) return rows([{ thread: T, views: 9 }]);
      return rows([{ thread: T, furthest_seq: 4 }]);
    });
    expect(await h.api.tallies([A, B])).toEqual({ [A]: { fire: 3, facepalm: 1 }, [B]: {} });
    expect(await h.api.viewCounts([T])).toEqual({ [T]: 9 });
    expect(await h.api.reading([T])).toEqual({ [T]: 4 });
  });

  /* #86: the prices the server charges now reach the screens, which lay them over the compiled economy (engine/ui/cards/faces.ts). */
  it('reads the cards\' economy the server prices with, and holds none where the view has none', async () => {
    const h = harness(() => rows([{ settings: { cardEconomy: { 'whoops.price': 250, 'whoops.perLength': 40 } } }]));
    expect((await h.api.settings()).cardEconomy).toEqual({ 'whoops.price': 250, 'whoops.perLength': 40 });
    expect((await harness(() => rows([{ settings: { walletCap: 900 } }])).api.settings()).cardEconomy).toEqual({});
  });

  it('maps the instance\'s default pronouns from the view, and falls back to the engine\'s it/its', async () => {
    const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
    expect((await harness(() => rows([{ settings: { pronouns: she } }])).api.settings()).pronouns).toEqual(she);
    expect((await harness(() => rows([{ settings: {} }])).api.settings()).pronouns).toEqual(ENGINE_DEFAULT_PRONOUNS);
  });

  it('fills a missing settings key from the instance fallback and uses what the view holds', async () => {
    const h = harness(() => rows([{ settings: { walletCap: 900, registrationMode: 'open', editGrace: { unit: 'minute', count: 5 }, reactionCap: null } }]));
    expect(await h.api.settings()).toEqual({ ...FALLBACK, walletCap: 900, registrationMode: 'open', editGrace: { unit: 'minute', count: 5 } });
    expect(await harness(() => rows([])).api.settings()).toEqual(FALLBACK);
  });
});

describe('a visitor\'s calls', () => {
  it('carry the publishable key in apikey and no Authorization: the settings read, a board read and the account function', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/screen_settings')) return rows([{ settings: {} }]);
      if (r.url.pathname === '/functions/v1/account') return json({ ok: true });
      return rows([]);
    });
    await h.api.settings();
    await h.api.boards();
    await h.api.requestCode('a@b.c', null, null).catch(() => undefined);
    expect(h.log.length).toBeGreaterThanOrEqual(3);
    expect(h.log.some((r) => r.url.pathname === '/functions/v1/account')).toBe(true);
    for (const r of h.log) {
      expect(r.headers.get('apikey'), r.url.pathname).toBe(PUBLISHABLE);
      expect(r.headers.get('authorization'), r.url.pathname).toBeNull();
    }
  });
});

describe('failures', () => {
  it('passes an act refusal through with its field', async () => {
    const h = harness(() => json({ field: 'body', error: 'body is empty' }, 400));
    expect(await h.api.post(T, B, ' ', null)).toEqual({ ok: false, error: 'body is empty', field: 'body' });
  });

  it('sends the pronouns with createCharacter and set_profile, and nothing when none is given', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/set_profile') ? json({ character: B, title: 'T', signature: 's', pip_style: 'default', pronouns: PRONOUN_PRESETS.she }) : json({ id: B, name: 'Bea', class: 'face', waiting: true, loudness: 'announced', announcement: null })));
    await h.api.createCharacter('Bea', 'face', PRONOUN_PRESETS.she);
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => asked(r.body))).toEqual([{ action: 'createCharacter', name: 'Bea', class: 'face', pronouns: PRONOUN_PRESETS.she }]);
    const set = await h.api.setProfile(B, 'T', 's', 'default', PRONOUN_PRESETS.she);
    await h.api.setProfile(B, 'T', 's', 'default');
    expect(h.to('rpc/set_profile').map((r) => r.body)).toEqual([
      { through: B, title: 'T', signature: 's', pip_style: 'default', pronouns: { ...PRONOUN_PRESETS.she, also: [] } },
      { through: B, title: 'T', signature: 's', pip_style: 'default', pronouns: null },
    ]);
    expect(set).toMatchObject({ ok: true, value: { pronouns: PRONOUN_PRESETS.she } });
  });

  it('sends set_profile a custom set trimmed and lowercased, as the picker judged it', async () => {
    const xe = { subject: 'xe', object: 'xem', determiner: 'xyr', possessive: 'xyrs', reflexive: 'xemself', plural: false };
    const h = harness(() => json({ character: B, title: 'T', signature: 's', pip_style: 'default', pronouns: xe }));
    await h.api.setProfile(B, 'T', 's', 'default', { subject: 'xe ', object: ' Xem', determiner: 'xyr\t', possessive: ' xyrs', reflexive: ' XEMSELF ', plural: false });
    expect(h.to('rpc/set_profile').map((r) => r.body)).toEqual([{ through: B, title: 'T', signature: 's', pip_style: 'default', pronouns: { ...xe, also: [] } }]);
  });

  it('sends set_profile every set in order, lowercased, and an empty `also` for one; a repeat is left out', async () => {
    const { she, they } = PRONOUN_PRESETS;
    const shout = { subject: ' THEY', object: 'Them ', determiner: 'Their', possessive: 'THEIRS', reflexive: 'themself', plural: true };
    const h = harness(() => json({ character: B, title: 'T', signature: 's', pip_style: 'default', pronouns: she }));
    await h.api.setProfile(B, 'T', 's', 'default', { ...she, also: [shout] });
    await h.api.setProfile(B, 'T', 's', 'default', { ...she, also: [she] });
    expect(h.to('rpc/set_profile').map((r) => (r.body as { pronouns: unknown }).pronouns)).toEqual([{ ...she, also: [they] }, { ...she, also: [] }]);
  });

  it('sends createCharacter and an application the sets as `normalizePronouns` gives them, with no empty `also`', async () => {
    const { she, they } = PRONOUN_PRESETS;
    const given = { ...she, also: [{ ...they, subject: 'They' }] };
    const h = harness((r) => (r.url.pathname.endsWith('/functions/v1/act') ? json({ id: B, name: 'Bea', class: 'face', waiting: true, loudness: 'announced', announcement: null }) : json({})));
    await h.api.createCharacter('Bea', 'face', given);
    await h.api.createCharacter('Bee', 'face', { ...she, also: [] });
    await h.api.requestCode('a@b.test', null, null, 1, undefined, { name: 'Bea', class: 'face', pronouns: given });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => (asked(r.body) as { pronouns: unknown }).pronouns)).toEqual([{ ...she, also: [they] }, she]);
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/account').map((r) => (asked(r.body) as { application: { pronouns: unknown } }).application.pronouns)).toEqual([{ ...she, also: [they] }]);
  });

  it('passes an rpc refusal through by its hint, and quotes nothing else', async () => {
    const refused = harness(() => json({ code: '22023', message: 'a title is at most 40 characters', details: null, hint: 'kayfabb.refusal' }, 400));
    expect(await refused.api.setProfile(B, 'x'.repeat(41), '', 'default')).toEqual({ ok: false, error: 'a title is at most 40 characters' });
    const broken = harness(() => json({ code: '23503', message: 'insert on table "characters" violates foreign key constraint "characters_owner_fkey"', details: 'Key (owner)=(1) is not present', hint: null }, 409));
    const r = await broken.api.setProfile(B, 't', 's', 'default');
    expect(r.ok).toBe(false);
    const words = JSON.stringify(r);
    for (const leak of ['characters', 'constraint', 'owner', 'Key', '23503', 'violates']) expect(words).not.toContain(leak);
  });

  it('retries a read once on a 5xx and once on a thrown fetch, then gives up', async () => {
    const flaky = harness((_r, n) => (n === 1 ? json({ message: 'down' }, 503) : rows([ACT_ROW])));
    expect(await flaky.api.act(A)).toEqual(ACT);
    expect(flaky.to('acts_public')).toHaveLength(2);

    const thrown = harness((_r, n) => (n === 1 ? new TypeError('network') : rows([ACT_ROW])));
    expect(await thrown.api.act(A)).toEqual(ACT);
    expect(thrown.to('acts_public')).toHaveLength(2);

    const dead = harness(() => json({ message: 'down' }, 502));
    await expect(dead.api.act(A)).rejects.toThrow();
    expect(dead.to('acts_public')).toHaveLength(2);
    const err = await dead.api.act(A).catch((e: Error) => e.message);
    expect(err).not.toContain('down');
  });

  it('a database error on a read is not sent again; a 5xx with no Postgres code is', async () => {
    const timedOut = harness(() => json({ code: '57014', message: 'canceling statement due to statement timeout', details: null, hint: null }, 500));
    expect(failureKind(await timedOut.api.act(A).catch((e: unknown) => e))).toBe('server');
    expect(timedOut.to('acts_public')).toHaveLength(1);

    const noConnection = harness(() => json({ code: 'PGRST003', message: 'Timed out acquiring connection from connection pool.', details: null, hint: null }, 504));
    expect(failureKind(await noConnection.api.act(A).catch((e: unknown) => e))).toBe('server');
    expect(noConnection.to('acts_public')).toHaveLength(2);
  });

  it('a failed read says which kind it was: silent, server, a 4xx that is not a refusal, or offline', async () => {
    const silent = harness(() => new TypeError('network'));
    expect(failureKind(await silent.api.act(A).catch((e: unknown) => e))).toBe('silent');

    const server = harness(() => json({ message: 'down' }, 500));
    expect(failureKind(await server.api.act(A).catch((e: unknown) => e))).toBe('server');
    expect(server.to('acts_public')).toHaveLength(2);

    const missing = harness(() => json({ code: 'PGRST116', message: 'no such row', hint: null }, 404));
    const e404 = await missing.api.act(A).catch((e: unknown) => e);
    expect(failureKind(e404)).toBe('server');
    expect((e404 as Error).message).toBe('that could not be read right now; try again');
    expect(missing.to('acts_public')).toHaveLength(1);

    const was = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
    Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => false });
    try {
      const offline = harness(() => rows([ACT_ROW]));
      expect(failureKind(await offline.api.act(A).catch((e: unknown) => e))).toBe('offline');
      expect(offline.log).toHaveLength(0);
    } finally {
      if (was) Object.defineProperty(Navigator.prototype, 'onLine', was);
      else delete (Navigator.prototype as { onLine?: boolean }).onLine;
    }
  });

  it('reads the cutting Acts of plays through cutting_acts, whose ids it then reads from acts_public, and never asks for a non-id', async () => {
    const h = harness((r) => (r.url.pathname === `${REST}/rpc/cutting_acts` ? json([A]) : rows([ACT_ROW])));
    expect(await h.api.actsCutting([A, B])).toEqual([ACT]);
    expect(h.to('rpc/cutting_acts')[0]?.body).toEqual({ plays: [A, B] });
    expect(h.to('acts_public')).toHaveLength(1);
    expect(h.to('acts_public')[0]!.url.searchParams.get('id')).toBe(`in.(${A})`);
    expect(await h.api.actsCutting(['not an id', "1),(2"])).toEqual([]);
    expect(await h.api.actsCutting([])).toEqual([]);
    expect(h.to('rpc/cutting_acts')).toHaveLength(1);
  });

  it('reads no Acts where cutting_acts finds none', async () => {
    const h = harness((r) => (r.url.pathname === `${REST}/rpc/cutting_acts` ? json([]) : rows([ACT_ROW])));
    expect(await h.api.actsCutting([A])).toEqual([]);
    expect(h.to('acts_public')).toHaveLength(0);
  });

  it('reads Acts by id in one acts_public read', async () => {
    const h = harness(() => rows([ACT_ROW]));
    expect(await h.api.actsById([A, B])).toEqual([ACT]);
    expect(h.to('acts_public')).toHaveLength(1);
    expect(h.to('acts_public')[0]?.url.searchParams.get('id')).toBe(`in.(${A},${B})`);
    expect(await h.api.actsById(['not an id', "1),(2"])).toEqual([]);
    expect(await h.api.actsById([])).toEqual([]);
    expect(h.to('acts_public')).toHaveLength(1);
  });

  it('does not retry a read the server refused', async () => {
    const h = harness(() => json({ code: '42501', message: 'permission denied for table x', hint: null }, 403));
    await expect(h.api.act(A)).rejects.toThrow();
    expect(h.to('acts_public')).toHaveLength(1);
  });

  it('posts a press with no answer five times under one id, and nothing else twice: a 503 passes its words through, a thrown fetch says it may have gone through', async () => {
    const posts = (h: ReturnType<typeof harness>) => h.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => r.body as { request?: string; again?: true });
    const oneId = (h: ReturnType<typeof harness>) => {
      const sent = posts(h);
      expect(sent).toHaveLength(5);
      expect(new Set(sent.map((b) => b.request)).size).toBe(1);
      expect(sent.map((b) => b.again)).toEqual([undefined, true, true, true, true]);
      return sent[0]!.request;
    };
    const words = 'no answer came back, so this may have gone through: look before you try again';
    const lost = harness(() => json({ error: words }, 503));
    const answer = await lost.api.post(T, B, 'hi', null);
    expect(answer).toEqual({ ok: false, error: words, uncertain: true, unanswered: { request: oneId(lost), action: 'post', at: expect.any(Number) } });

    const thrown = harness(() => new TypeError('network'));
    const r = await thrown.api.react(A, B, 'fire');
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.error).toContain('may have gone through');
    expect(r.ok === false && r.uncertain).toBe(true);
    expect(r.ok === false && r.unanswered?.request).toBe(oneId(thrown));

    /* An action outside the once set is posted once. */
    const save = harness(() => new TypeError('network'));
    expect(await save.api.saveEffect(A, B, {} as never)).toMatchObject({ ok: false, uncertain: true });
    expect(posts(save)).toHaveLength(1);

    const rpcDown = harness(() => json({ message: 'down' }, 503));
    const down = await rpcDown.api.setPreferences({ theme: 'dark' });
    expect(down.ok === false && down.uncertain).toBe(true);
    /* A refusal in the server's words is no lost answer. */
    const refused = harness(() => json({ error: 'you cannot do that' }, 409));
    expect(await refused.api.post(T, B, 'hi', null)).toEqual({ ok: false, error: 'you cannot do that' });
    expect(rpcDown.to('rpc/set_preferences')).toHaveLength(1);
  });

  it('a write that was not sent says so: offline sends nothing, and a 503 body with sent: false is notSent, never uncertain', async () => {
    const was = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
    Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => false });
    try {
      const off = harness(() => json({}));
      expect(await off.api.post(T, B, 'hi', null)).toEqual({ ok: false, error: NOT_SENT, notSent: true });
      expect(await off.api.setPreferences({ theme: 'dark' })).toEqual({ ok: false, error: NOT_SENT, notSent: true });
      expect(await off.api.saveMachine([])).toEqual({ ok: false, error: NOT_SENT, notSent: true });
      expect(off.log.filter((r) => r.url.pathname === '/functions/v1/act' || r.url.pathname.includes('/rpc/'))).toHaveLength(0);
    } finally {
      if (was) Object.defineProperty(Navigator.prototype, 'onLine', was);
      else delete (Navigator.prototype as { onLine?: boolean }).onLine;
    }
    const never = harness(() => json({ error: NOT_RUN, sent: false }, 503));
    const r = await never.api.post(T, B, 'hi', null);
    expect(r).toEqual({ ok: false, error: NOT_RUN, notSent: true });
    expect((r as { uncertain?: true }).uncertain).toBeUndefined();
    /* Every try was told the write never ran. */
    expect(never.log.filter((x) => x.url.pathname === '/functions/v1/act')).toHaveLength(5);
  });
});

describe('writes through the act function', () => {
  const act = (h: ReturnType<typeof harness>) => h.log.filter((r) => r.url.pathname === '/functions/v1/act');

  it('sends each action as its own JSON body with the publishable key in apikey, and no Authorization signed out', async () => {
    const h = harness((r) => {
      if (r.url.pathname === '/functions/v1/act') {
        const a = (r.body as { action: string }).action;
        if (a === 'react') return json({ act: A, thread: T, tally: { fire: 1 } });
        if (a === 'startThread' || a === 'spin') return json({ thread: { id: T, board: C, title: 'A title', origin_act_id: null, created_at: '2026-10-01T09:00:00+00:00' }, act: ACT_ROW });
        return json(ACT_ROW);
      }
      return undefined;
    });
    expect(await h.api.post(T, B, 'hi', A)).toEqual({ ok: true, value: ACT });
    expect(await h.api.post(T, B, 'hi', null)).toEqual({ ok: true, value: ACT });
    expect(await h.api.post(T, B, 'hi', null, [C])).toEqual({ ok: true, value: ACT });
    expect(await h.api.edit(A, B, 'new')).toEqual({ ok: true, value: ACT });
    expect(await h.api.react(A, B, 'fire')).toEqual({ ok: true, value: { act: A, tally: { fire: 1 } } });
    const started = await h.api.startThread('general', B, 'A title', 'body');
    expect(started).toEqual({ ok: true, value: { thread: { id: T, board: C, title: 'A title', originActId: null, createdAt: '2026-10-01T09:00:00+00:00', lastAt: ACT.createdAt, lastSeq: 2, firstAct: A, firstCharacter: B, lastAct: A, lastCharacter: B, replies: 0, repliesThisWeek: 0, originThread: null, origin: null }, act: ACT } });
    await h.api.startThread('general', B, 'A title', 'body', [C]);
    await h.api.spin(A, B, 'A title', 'body', [C]);
    await h.api.spin(A, B, 'A title', 'body', undefined, C);
    await h.api.spin(A, B, 'A title', 'body', undefined, undefined, 'side');
    expect(act(h).map((r) => asked(r.body))).toEqual([
      { action: 'post', thread: T, character: B, body: 'hi', quote: A },
      { action: 'post', thread: T, character: B, body: 'hi' },
      { action: 'post', thread: T, character: B, body: 'hi', framing: [C] },
      { action: 'edit', post: A, character: B, body: 'new' },
      { action: 'react', act: A, character: B, kind: 'fire' },
      { action: 'startThread', board: 'general', character: B, title: 'A title', body: 'body' },
      { action: 'startThread', board: 'general', character: B, title: 'A title', body: 'body', framing: [C] },
      { action: 'spin', origin: A, character: B, title: 'A title', body: 'body', framing: [C] },
      { action: 'spin', origin: A, character: B, title: 'A title', body: 'body', at: C },
      { action: 'spin', origin: A, character: B, title: 'A title', body: 'body', board: 'side' },
    ]);
    for (const r of act(h)) {
      expect(r.method).toBe('POST');
      expect(r.headers.get('apikey')).toBe(PUBLISHABLE);
      expect(r.headers.get('authorization')).toBeNull();
      expect(r.url.search).toBe('');
    }
  });

  it('sends a poll with a post, a thread and an edit, and a ballot and the closes as their own actions, mapping their answers to the Act and the poll\'s counts', async () => {
    const draft = { question: 'Which?', options: ['A', 'B'], pick: 1, secret: false, lasts: { unit: 'day' as const, count: 1 } };
    const written = { act: ACT_ROW, poll: A, thread: T, counts: [1, 0], voters: 1, ends_at: '2026-10-02T09:00:00+00:00', closed: false };
    const h = harness((r) => {
      const a = (r.body as { action: string }).action;
      if (a === 'castBallot' || a === 'closePoll' || a === 'closePollAsAdmin') return json(written);
      if (a === 'startThread') return json({ thread: { id: T, board: C, title: 'A title', origin_act_id: null, created_at: '2026-10-01T09:00:00+00:00' }, act: ACT_ROW });
      return json(ACT_ROW);
    });
    await h.api.post(T, B, 'hi', null, undefined, draft);
    await h.api.startThread('general', B, 'A title', 'body', undefined, draft);
    await h.api.edit(A, B, 'new', draft);
    await h.api.edit(A, B, 'new', { removed: true });
    const counts = { poll: A, counts: [1, 0], voters: 1, endsAt: '2026-10-02T09:00:00+00:00', closed: false };
    expect(await h.api.castBallot(A, B, [0])).toEqual({ ok: true, value: { act: ACT, counts } });
    expect(await h.api.castBallot(A, B, [])).toMatchObject({ ok: true });
    expect(await h.api.closePoll(A, B)).toEqual({ ok: true, value: { act: ACT, counts } });
    expect(await h.api.closePollAsAdmin(A)).toEqual({ ok: true, value: { act: ACT, counts } });
    expect(act(h).map((r) => asked(r.body))).toEqual([
      { action: 'post', thread: T, character: B, body: 'hi', poll: draft },
      { action: 'startThread', board: 'general', character: B, title: 'A title', body: 'body', poll: draft },
      { action: 'edit', post: A, character: B, body: 'new', poll: draft },
      { action: 'edit', post: A, character: B, body: 'new', poll: { removed: true } },
      { action: 'castBallot', poll: A, character: B, picks: [0] },
      { action: 'castBallot', poll: A, character: B, picks: [] },
      { action: 'closePoll', poll: A, character: B },
      { action: 'closePollAsAdmin', poll: A },
    ]);
  });

  it('reads a public poll\'s ballots through poll_ballots by its keyset, and a refusal comes back in its words', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/poll_ballots')
      ? json({ ballots: [{ act: A, character: { id: B, name: 'Bea', avatar_square: null, avatar_portrait: null }, picks: [1], at: '2026-10-01T09:00:00+00:00' }], more: true }) : undefined));
    const page = await h.api.pollBallots(T, { at: '2026-10-01T10:00:00+00:00', act: C });
    expect(page.ok && page.value).toMatchObject({ more: true, ballots: [{ act: A, character: { id: B, name: 'Bea' }, picks: [1], at: '2026-10-01T09:00:00+00:00' }] });
    expect(h.to('rpc/poll_ballots').map((r) => r.body)).toEqual([{ poll: T, before: '2026-10-01T10:00:00+00:00', before_id: C }]);
    await h.api.pollBallots(T);
    expect(h.to('rpc/poll_ballots')[1]!.body).toEqual({ poll: T, before: null, before_id: null });
    const secret = harness((r) => (r.url.pathname.endsWith('/rpc/poll_ballots') ? json({ message: 'that poll\'s ballots are secret', hint: 'kayfabb.refusal', code: '55000' }, 400) : undefined));
    expect(await secret.api.pollBallots(T)).toEqual({ ok: false, error: 'that poll\'s ballots are secret' });
  });

  it('reads the places a spin can go by spin_places, and a failed read throws', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/spin_places') ? json({ default: 'general', boards: [{ slug: 'general', name: 'General', barred: false, until: null }, { slug: 'side', name: 'Side', barred: true, until: '2026-12-01T00:00:00+00:00' }] }) : undefined));
    expect(await h.api.spinPlaces(A, B)).toEqual({ default: 'general', boards: [{ slug: 'general', name: 'General', barred: false, until: null }, { slug: 'side', name: 'Side', barred: true, until: '2026-12-01T00:00:00+00:00' }] });
    expect(h.to('rpc/spin_places')[0]!.body).toEqual({ origin: A, through: B });
    const down = harness((r) => (r.url.pathname.endsWith('/rpc/spin_places') ? json({ message: 'boom' }, 500) : undefined));
    await expect(down.api.spinPlaces(A, B)).rejects.toThrow();
  });

  it('maps the board an origin place carries, and none for an update', async () => {
    const read = async (raw: unknown) => (await harness(() => rows([{ ...THREAD_ROW, origin_place: raw }])).api.thread(T))?.origin;
    expect(await read({ kind: 'post', thread: C, title: 'Where', seq: 7, board: B })).toEqual({ kind: 'post', thread: C, title: 'Where', seq: 7, board: B });
    expect(await read({ kind: 'post', thread: C, title: 'Where', seq: 7 })).toEqual({ kind: 'post', thread: C, title: 'Where', seq: 7 });
    expect(await read({ kind: 'play', card: 'glint', on: null, board: B })).toMatchObject({ kind: 'play', board: B });
    expect(await read({ kind: 'poll', question: 'Q', on: { kind: 'post', thread: C, title: 'W', seq: 1 }, board: B })).toMatchObject({ kind: 'poll', board: B });
    expect(await read({ kind: 'update', act: A, title: 'U', board: B })).toEqual({ kind: 'update', act: A, title: 'U' });
    expect(await read({ kind: 'post', thread: C, title: 'Where', seq: 7, board: 7 })).toEqual({ kind: 'post', thread: C, title: 'Where', seq: 7 });
  });

  it('sends an apology to the act function, never to the apologize rpc, and maps its answer as a spin\'s', async () => {
    const thread = { id: T, board: C, title: 'Sorry', origin_act_id: null, created_at: '2026-10-01T09:00:00+00:00' };
    const h = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ thread, act: ACT_ROW }) : undefined));
    const plain = await h.api.apologize(A, B, 'Sorry', 'I am sorry');
    await h.api.apologize(A, B, 'Sorry', 'I am sorry', [C]);
    expect(act(h).map((r) => asked(r.body))).toEqual([
      { action: 'apologize', move: A, character: B, title: 'Sorry', body: 'I am sorry' },
      { action: 'apologize', move: A, character: B, title: 'Sorry', body: 'I am sorry', framing: [C] },
    ]);
    await h.api.apologize(A, B, 'Sorry', 'I am sorry', undefined, 'side');
    expect(asked(act(h).at(-1)!.body)).toEqual({ action: 'apologize', move: A, character: B, title: 'Sorry', body: 'I am sorry', board: 'side' });
    expect(h.to('rpc/apologize')).toHaveLength(0);
    expect(plain).toEqual(await h.api.spin(A, B, 'Sorry', 'I am sorry'));
    expect(plain.ok && plain.value.act).toEqual(ACT);

    const refused = harness(() => json({ error: 'body is empty', field: 'body' }, 400));
    expect(await refused.api.apologize(A, B, 'Sorry', '')).toEqual({ ok: false, error: 'body is empty', field: 'body' });
    expect(refused.to('rpc/apologize')).toHaveLength(0);

    const lost = harness(() => json({ error: 'down' }, 503));
    const r = await lost.api.apologize(A, B, 'Sorry', 'I am sorry');
    expect(r.ok === false && r.uncertain).toBe(true);
    expect(act(lost)).toHaveLength(5);
    expect(lost.to('rpc/apologize')).toHaveLength(0);
  });

  it('maps the Turn, character and invite answers', async () => {
    const told = { id: A, thread: T, kind: 'announce' };
    const h = harness((r) => {
      const a = (r.body as { action: string }).action;
      if (a === 'turn') return json({ pending: true, class: 'heel', loudness: 'announced', show_from: true, show_to: false, takes_effect_at: null, announcement: told });
      if (a === 'announceTurn') return json({ pending: true, class: 'heel', loudness: 'announced', show_from: false, show_to: true, takes_effect_at: '2026-11-01T00:00:00+00:00', announcement: told });
      if (a === 'createCharacter') return json({ id: B, name: 'Bea', class: 'face' });
      if (a === 'withdrawTurn') return json({ withdrawn: true });
      if (a === 'createInvite' || a === 'reissueInvite') return json({ invite: 7, code: 'abc' });
      if (a === 'openAccount') return json({ account: A, opened: true });
      return json(ACT_ROW);
    });
    expect(await h.api.turn(B, 'heel', 'announced', true, false, T)).toEqual({ ok: true, value: { class: 'heel', loudness: 'announced', showFrom: true, showTo: false, takesEffectAt: null, announced: { act: A, thread: T } } });
    expect(await h.api.announceTurn(B, T, false, true)).toEqual({ ok: true, value: { class: 'heel', loudness: 'announced', showFrom: false, showTo: true, takesEffectAt: '2026-11-01T00:00:00+00:00', announced: { act: A, thread: T } } });
    expect(await h.api.createCharacter('Bea', 'face')).toEqual({ ok: true, value: { id: B, name: 'Bea', class: 'face' } });
    expect(await h.api.withdrawTurn(B)).toEqual({ ok: true, value: { withdrawn: true } });
    expect(await h.api.createInvite()).toEqual({ ok: true, value: { invite: 7, code: 'abc' } });
    expect(await h.api.reissueInvite(7)).toEqual({ ok: true, value: { invite: 7, code: 'abc' } });
    expect(await h.api.openAccount('code')).toEqual({ ok: true, value: { opened: true } });
    expect(act(h).map((r) => asked(r.body))).toEqual([
      { action: 'turn', character: B, class: 'heel', loudness: 'announced', showFrom: true, showTo: false, thread: T },
      { action: 'announceTurn', character: B, thread: T, showFrom: false, showTo: true },
      { action: 'createCharacter', name: 'Bea', class: 'face' },
      { action: 'withdrawTurn', character: B },
      { action: 'createInvite' },
      { action: 'reissueInvite', invite: 7 },
      { action: 'openAccount', invite: 'code' },
    ]);
  });
});

describe('a reaction that may outlive the page', () => {
  it('sends keepalive on the request only when the caller asks for it', async () => {
    const inits: RequestInit[] = [];
    const fetchFake = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input instanceof Request ? input.url : input).includes('/functions/v1/act')) inits.push(init ?? {});
      return json({ act: A, tally: { fire: 1 } });
    }) as typeof fetch;
    const api = createSupabaseApi({ url: URL_, publishableKey: PUBLISHABLE, settingsFallback: FALLBACK, fetch: fetchFake });
    expect(await api.react(A, B, 'fire', { keepalive: true })).toEqual({ ok: true, value: { act: A, tally: { fire: 1 } } });
    expect(await api.react(A, B, 'fire')).toEqual({ ok: true, value: { act: A, tally: { fire: 1 } } });
    expect(inits).toHaveLength(2);
    expect(inits[0]?.keepalive).toBe(true);
    expect(inits[1]?.keepalive).not.toBe(true);
  });

  it('a keepalive reaction calls fetch in the same task once the token is known, without waiting on getSession', async () => {
    let onAuth: ((event: string, session: unknown) => void) | null = null;
    const calls: RequestInit[] = [];
    const fetchFake = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(init ?? {});
      return json({ act: A, tally: { fire: 1 } });
    }) as typeof fetch;
    const client = {
      /* A getSession that never resolves: the keepalive path must not depend on it once the token is known. */
      auth: {
        getSession: () => new Promise(() => undefined),
        onAuthStateChange: (cb: (event: string, session: unknown) => void) => {
          onAuth = cb;
          return { data: { subscription: { unsubscribe() {} } } };
        },
      },
    };
    const api = createSupabaseApi({ url: URL_, publishableKey: PUBLISHABLE, settingsFallback: FALLBACK, client: client as never, fetch: fetchFake });
    (onAuth as ((event: string, session: unknown) => void) | null)?.('SIGNED_IN', { access_token: JWT, user: { id: 'u-1' } });
    const pending = api.react(A, B, 'fire', { keepalive: true });
    /* No await between the call and this line: a page closing must not be waited on. */
    expect(calls).toHaveLength(1);
    expect(new Headers(calls[0]?.headers).get('authorization')).toBe(`Bearer ${JWT}`);
    expect(calls[0]?.keepalive).toBe(true);
    void pending;
  });

  it('an ordinary reaction still waits on getSession before it calls fetch', async () => {
    let resolveSession: ((v: unknown) => void) | null = null;
    const calls: RequestInit[] = [];
    const fetchFake = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(init ?? {});
      return json({ act: A, tally: { fire: 1 } });
    }) as typeof fetch;
    const client = {
      auth: {
        getSession: () => new Promise((resolve) => { resolveSession = resolve; }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      },
    };
    const api = createSupabaseApi({ url: URL_, publishableKey: PUBLISHABLE, settingsFallback: FALLBACK, client: client as never, fetch: fetchFake });
    const pending = api.react(A, B, 'fire');
    expect(calls).toHaveLength(0);
    (resolveSession as unknown as (v: unknown) => void)({ data: { session: { access_token: JWT, user: { id: 'u-1' } } } });
    expect(await pending).toEqual({ ok: true, value: { act: A, tally: { fire: 1 } } });
    expect(calls).toHaveLength(1);
    expect(new Headers(calls[0]?.headers).get('authorization')).toBe(`Bearer ${JWT}`);
  });
});

describe('a card\'s effect', () => {
  it('releases through the release_effect function and says when', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/release_effect') ? json({ play: A, released_at: '2026-10-30T10:00:00+00:00' }) : json({}, 404)));
    expect(await h.api.releaseEffect(A)).toEqual({ ok: true, value: { play: A, releasedAt: '2026-10-30T10:00:00+00:00' } });
    expect(h.to('rpc/release_effect')[0]?.body).toEqual({ play: A });
    const refused = harness((r) => (r.url.pathname.endsWith('/rpc/release_effect') ? json({ code: 'P0002', message: 'there is no such card on a post', hint: 'kayfabb.refusal' }, 404) : json({}, 404)));
    expect(await refused.api.releaseEffect(A)).toEqual({ ok: false, error: 'there is no such card on a post' });
    /* Never resent: a lost answer is the player's to look at. */
    const lost = harness(() => new Error('network'));
    expect((await lost.api.releaseEffect(A)).ok).toBe(false);
    expect(lost.to('rpc/release_effect')).toHaveLength(1);
  });

  it('saves the state through the act function as the post\'s author, and says when', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ play: A, thread: T, state: { strokes: [] }, saved_at: '2026-10-30T10:00:00+00:00' }) : undefined));
    expect(await h.api.saveEffect(A, B, { strokes: [] })).toEqual({ ok: true, value: { play: A, savedAt: '2026-10-30T10:00:00+00:00' } });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => asked(r.body))).toEqual([{ action: 'saveEffect', character: B, play: A, state: { strokes: [] } }]);
    const refused = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ error: 'only the post\'s author saves what is on it' }, 403) : undefined));
    expect(await refused.api.saveEffect(A, B, {})).toEqual({ ok: false, error: 'only the post\'s author saves what is on it' });
  });
});

describe('buying and playing a card', () => {
  const SLOT_CARD = { slot: A, position: 2, card: 'whoops', pack: null, rarity: 'common', availability: 'onSale', price: 250 };
  const SLOT_PACK = { slot: B, position: 1, card: null, pack: 'booster', rarity: null, availability: 'onSale', price: 300 };
  const slotOf = async (row: Record<string, unknown>) => {
    const h = harness((r) => (r.url.pathname === `${REST}/machine_now` ? rows([row]) : undefined));
    return (await h.api.machine())[0]!;
  };

  it('reads the machine as the database shows it now: an admin-tuned slot price is the price on the machine', async () => {
    const h = harness((r) => (r.url.pathname === `${REST}/machine_now` ? rows([SLOT_PACK, SLOT_CARD, { ...SLOT_CARD, slot: C, position: 3, card: 'stick', availability: 'soldOut', price: 175 }]) : undefined));
    expect(await h.api.machine()).toEqual([
      { id: B, position: 1, item: { pack: 'booster' }, rarity: null, availability: 'onSale', price: 300, move: null },
      { id: A, position: 2, item: { card: 'whoops' }, rarity: 'common', availability: 'onSale', price: 250, move: null },
      { id: C, position: 3, item: { card: 'stick' }, rarity: 'common', availability: 'soldOut', price: 175, move: null },
    ]);
    const asked = h.log.find((r) => r.url.pathname === `${REST}/machine_now`)!;
    expect(asked.url.searchParams.get('order')).toBe('position.asc');
  });

  it('reads the Boss\'s move on a slot as the machine carries it: its kind, end, demand, stored count and the admin\'s price; a favor has no demand and no count', async () => {
    const pulled = await slotOf({
      ...SLOT_CARD, availability: 'soldOut',
      move: { kind: 'pullSlot', act: T, ends: '2026-11-09T12:00:00+00:00', was: 250, percent: null, hours: null,
              demand: { kind: 'distinctCharactersOnBoard', params: { board: C, count: 12 } }, progress: { done: 7, of: 12, met: false, checkedAt: '2026-11-07T10:00:00+00:00' } },
    });
    expect(pulled.move).toEqual({
      kind: 'pullSlot', act: T, ends: '2026-11-09T12:00:00+00:00', was: 250, percent: null, hours: null,
      demand: { kind: 'distinctCharactersOnBoard', params: { board: C, count: 12 } }, progress: { done: 7, of: 12, met: false, checkedAt: '2026-11-07T10:00:00+00:00' },
    });
    const down = await slotOf({ ...SLOT_CARD, price: 125, move: { kind: 'repriceSlot', act: T, ends: '2026-11-09T12:00:00+00:00', was: 250, percent: 50, hours: null, demand: null, progress: null } });
    expect(down.move).toMatchObject({ kind: 'repriceSlot', was: 250, percent: 50, demand: null, progress: null });
    const flash = await slotOf({ ...SLOT_CARD, move: { kind: 'flashSale', act: T, ends: null, was: 250, percent: null, hours: 24, demand: null, progress: null } });
    expect(flash.move).toMatchObject({ kind: 'flashSale', hours: 24, ends: null });
    /* A kind this client has no words for is no move it shows. */
    expect((await slotOf({ ...SLOT_CARD, move: { kind: 'shrinkSlot', act: T } })).move).toBeNull();
  });

  it('drops a row whose availability it does not know, rather than showing it on sale', async () => {
    const h = harness((r) => (r.url.pathname === `${REST}/machine_now` ? rows([SLOT_CARD, { ...SLOT_CARD, slot: C, position: 3, card: 'stick', availability: 'hidden' }, { ...SLOT_CARD, slot: B, position: 4, card: 'dud', availability: 'someday' }, { ...SLOT_CARD, slot: T, position: 5, card: 'trap', availability: null }]) : undefined));
    expect((await h.api.machine()).map((s) => s.id)).toEqual([A]);
  });

  it('maps the retirement marks of an admin slot: retired, the card it became, withdrawn; a pack\'s retired; absent means none', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/admin_machine') ? json([
      { slot: A, position: 1, card: 'trap-card', pack: null, rarity: 'common', availability: 'onSale', price: 100, move: null, retired: true, became: 'collector', withdrawn: false },
      { slot: B, position: 2, card: 'bluff', pack: null, rarity: 'common', availability: 'onSale', price: 100, move: null, retired: true, became: null, withdrawn: true },
      { slot: C, position: 3, card: null, pack: 'old', rarity: null, availability: 'onSale', price: 100, move: null, retired: true },
      { slot: T, position: 4, card: 'whoops', pack: null, rarity: 'common', availability: 'onSale', price: 100, move: null },
    ]) : json({}, 404)));
    expect((await h.api.adminMachine()).map((s) => [s.retired, s.became, s.withdrawn])).toEqual([[true, 'collector', false], [true, null, true], [true, null, false], [false, null, false]]);
  });

  it('reads the machine as an admin (hidden slots too, the admin\'s price, the move in force) and saves and moves a slot through the admin functions', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/admin_machine')) return json([
        { slot: A, position: 1, card: null, pack: 'booster', rarity: null, availability: 'onSale', price: 300, move: null },
        { slot: B, position: 2, card: 'whoops', pack: null, rarity: 'common', availability: 'onSale', price: 100, move: { kind: 'pullSlot', act: T, ends: '2026-11-09T12:00:00+00:00', percent: null, hours: null } },
        { slot: C, position: 3, card: 'main', pack: null, rarity: 'rare', availability: 'hidden', price: 300, move: { kind: 'shrinkSlot', act: T } },
        { slot: C, position: 4, card: 'x', pack: null, rarity: 'rare', availability: 'closed', price: 300, move: null },
      ]);
      if (r.url.pathname.endsWith('/rpc/set_slot')) return json({ slot: B, ended: 1 });
      if (r.url.pathname.endsWith('/rpc/move_slot')) return json({ slot: B, moved: false });
      return json({}, 404);
    });
    const slots = await h.api.adminMachine();
    expect(slots.map((s) => [s.id, s.availability, s.price, s.move?.kind ?? null])).toEqual([[A, 'onSale', 300, null], [B, 'onSale', 100, 'pullSlot'], [C, 'hidden', 300, null]]);
    expect(slots[0]!.item).toEqual({ pack: 'booster' });
    expect(slots[1]!.move).toEqual({ kind: 'pullSlot', act: T, ends: '2026-11-09T12:00:00+00:00', percent: null, hours: null });
    expect(await h.api.setSlot(B, 'soldOut', 125)).toEqual({ ok: true, value: { slot: B, ended: 1 } });
    expect(h.to('rpc/set_slot')[0]?.body).toEqual({ slot: B, availability: 'soldOut', price: 125 });
    expect(await h.api.moveSlot(B, 'up')).toEqual({ ok: true, value: { slot: B, moved: false } });
    expect(h.to('rpc/move_slot')[0]?.body).toEqual({ slot: B, direction: 'up' });
    const refused = harness((r) => (r.url.pathname.endsWith('/rpc/set_slot') ? json({ message: 'only an admin changes the machine', hint: 'kayfabb.refusal' }, 403) : undefined));
    expect(await refused.api.setSlot(B, 'onSale', 100)).toEqual({ ok: false, error: 'only an admin changes the machine' });
  });

  it('buys through the act function, naming the slot and the price it showed, and reads the wallet and count the function answers', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ card: 'whoops', balance: 462, held: 3 }) : undefined));
    const slot = await slotOf(SLOT_CARD);
    expect(await h.api.buyCard(slot)).toEqual({ ok: true, value: { card: 'whoops', balance: 462, held: 3 } });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => asked(r.body))).toEqual([{ action: 'buyCard', slot: A, price: 250 }]);
    const refused = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ error: 'the price is now 3.00, not 2.50' }, 400) : undefined));
    expect(await refused.api.buyCard(slot)).toEqual({ ok: false, error: 'the price is now 3.00, not 2.50' });
    /* Posted again under its one id, so the Aura is spent once at most; with no answer to any try it stays uncertain. */
    const lost = harness(() => new Error('network'));
    const gone = await lost.api.buyCard(slot);
    expect(gone.ok === false && gone.uncertain).toBe(true);
    expect(lost.log.filter((r) => r.url.pathname === '/functions/v1/act')).toHaveLength(5);
  });

  it('marks a sealed pack received by trade, whose time is only its month (0486); a bought or welcome pack carries no mark', async () => {
    const h = harness((r) => (r.url.pathname === `${REST}/my_packs` ? rows([{ id: PACK, pack: 'starter', bought_at: '2026-03-01T00:00:00+00:00', source: 'traded' }, { id: B, pack: 'starter', bought_at: '2026-02-11T09:00:00+00:00', source: 'welcome' }]) : undefined));
    expect(await h.api.sealedPacks()).toEqual([{ pack: PACK, kind: 'starter', at: '2026-03-01T00:00:00+00:00', traded: true }, { pack: B, kind: 'starter', at: '2026-02-11T09:00:00+00:00' }]);
    expect((await h.api.sealedPacks())[1]).not.toHaveProperty('traded');
  });

  it('reads the sealed packs through my_packs where unopened and held, newest first', async () => {
    const h = harness((r) => (r.url.pathname === `${REST}/my_packs` ? rows([{ id: PACK, pack: 'starter', bought_at: '2026-10-29T16:00:00+00:00' }]) : undefined));
    expect(await h.api.sealedPacks()).toEqual([{ pack: PACK, kind: 'starter', at: '2026-10-29T16:00:00+00:00' }]);
    const [req] = h.to('my_packs');
    expect(req?.url.searchParams.get('opened_at')).toBe('is.null');
    /* A pack the player bought and traded away (or has in escrow) is not in their hand: only the ones they hold are sealed packs. */
    expect(req?.url.searchParams.get('held')).toBe('is.true');
    expect(req?.url.searchParams.get('select')).toBe('id,pack,bought_at,source');
    expect(req?.url.searchParams.get('order')).toBe('bought_at.desc');
  });

  it('opens a pack through the open_pack function, and says the cards it gave and no balance; a refusal is the server\'s words', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/open_pack') ? json({ pack: PACK, kind: 'starter', contents: ['whoops', 'dud'], refunds: [{ index: 1, refund: 100 }, { index: 'x' }] }) : json({}, 404)));
    expect(await h.api.openPack(PACK)).toEqual({ ok: true, value: { pack: PACK, kind: 'starter', contents: ['whoops', 'dud'], refunds: [{ index: 1, refund: 100 }] } });
    expect(h.to('rpc/open_pack')[0]?.body).toEqual({ pack: PACK });
    const refused = harness((r) => (r.url.pathname.endsWith('/rpc/open_pack') ? json({ code: 'P0002', message: 'there is no such pack', hint: 'kayfabb.refusal' }, 400) : json({}, 404)));
    expect(await refused.api.openPack(PACK)).toMatchObject({ ok: false, error: 'there is no such pack' });
  });

  it('buys a pack through the act function, and reads what it gave in pull order', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ pack: T, kind: 'booster', contents: ['whoops', 'stick', 'whoops', 'dud', 'trap'], balance: 162 }) : undefined));
    expect(await h.api.buyPack(await slotOf(SLOT_PACK))).toEqual({ ok: true, value: { pack: T, contents: ['whoops', 'stick', 'whoops', 'dud', 'trap'], balance: 162 } });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => asked(r.body))).toEqual([{ action: 'buyPack', slot: B, price: 300 }]);
  });

  describe('the Trading Post', () => {
    const once = (name: string, answer: unknown) => harness((r) => (r.url.pathname.endsWith(`/rpc/${name}`) ? json(answer) : json({}, 404)));
    const PAGE = {
      rows: [{ id: A, give: [{ item: 'card', card: 'whoops', n: 12 }, { item: 'pack', kind: 'starter', month: '2026-11', n: 1 }], want: [{ exact: { item: 'gear', gear: 'stache' }, n: 1 }, { group: { item: 'card', rarity: 'rare' }, n: 3 }],
        posted_at: '2026-11-30T10:00:00+00:00', ends_at: '2026-12-07T10:00:00+00:00', mine: true }],
      next: { at: '2026-11-30T10:00:00+00:00', id: A }, open: 2, openMost: 5,
    };
    it('maps trading_page (lines, the group, the cursor, what the caller holds open) and sends the arguments the function reads', async () => {
      const h = once('trading_page', PAGE);
      const item = { item: 'card' as const, card: 'whoops' };
      expect(await h.api.tradingPage('open', item, true, null)).toEqual({
        rows: [{ id: A, give: [{ item: 'card', card: 'whoops', n: 12 }, { item: 'pack', kind: 'starter', month: '2026-11', n: 1 }], want: [{ exact: { item: 'gear', gear: 'stache' }, n: 1 }, { group: { item: 'card', rarity: 'rare' }, n: 3 }],
          postedAt: '2026-11-30T10:00:00+00:00', endsAt: '2026-12-07T10:00:00+00:00', mine: true }],
        next: { at: '2026-11-30T10:00:00+00:00', id: A }, open: 2, openMost: 5,
      });
      expect(h.to('rpc/trading_page')[0]?.body).toEqual({ tab: 'open', item, can_fill: true, before: null });
      const empty = await once('trading_page', { rows: [], next: null, open: 0, openMost: null }).api.tradingPage('mine', null, false, null);
      expect(empty).toEqual({ rows: [], next: null, open: 0, openMost: null });
    });
    it('maps trades_recent and the log\'s trades source (an event the code does not know is no row), and an older log_page reads as none', async () => {
      expect(await once('trades_recent', { rows: [{ id: A, give: [{ item: 'gear', gear: 'stache', n: 1 }], got: [{ item: 'pack', kind: 'starter', month: '2026-10', n: 1 }], at: '2026-11-30T11:00:00+00:00' }], next: null }).api.tradesRecent(null))
        .toEqual({ rows: [{ id: A, give: [{ item: 'gear', gear: 'stache', n: 1 }], got: [{ item: 'pack', kind: 'starter', month: '2026-10', n: 1 }], at: '2026-11-30T11:00:00+00:00' }], next: null });
      const src = { ledger: [{ settlement: 9, starts_at: '2026-10-29T08:17:00+00:00', ends_at: '2026-10-30T08:17:00+00:00', character: B, reason: 'heel.drewHeat', amount: 20, shares_kept: true, params: {} }], wallet: [], cards: [], playsOnMine: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], falls: [], groupMoves: [], reports: [], appeals: [],
        trades: [
          { event: 'posted', offer: A, at: '2026-11-30T10:00:00+00:00', gave: [{ item: 'card', card: 'whoops', n: 2 }], got: null, want: [{ exact: { item: 'card', card: 'stick' }, n: 1 }], ends_at: '2026-12-07T10:00:00+00:00' },
          { event: 'took', offer: C, at: '2026-11-30T09:00:00+00:00', gave: [{ item: 'card', card: 'stick', n: 1 }], got: [{ item: 'card', card: 'whoops', n: 2 }], want: null, ends_at: null },
          { event: 'mystery', offer: B, at: '2026-11-30T08:00:00+00:00', gave: null, got: null, want: null, ends_at: null }] };
      const doc = (sources: unknown) => ({ sources, shares: [], acts: [], states: [], people: [], threads: [], boards: [], standings: [], turns: [], season: null });
      const page = await once('log_page', doc(src)).api.logPage(null);
      expect(page.log.trades).toEqual([
        { event: 'posted', offer: A, at: '2026-11-30T10:00:00+00:00', gave: [{ item: 'card', card: 'whoops', n: 2 }], got: null, want: [{ exact: { item: 'card', card: 'stick' }, n: 1 }], endsAt: '2026-12-07T10:00:00+00:00' },
        { event: 'took', offer: C, at: '2026-11-30T09:00:00+00:00', gave: [{ item: 'card', card: 'stick', n: 1 }], got: [{ item: 'card', card: 'whoops', n: 2 }], want: null, endsAt: null },
      ]);
      const { trades: _t, ...older } = src;
      expect((await once('log_page', doc(older)).api.logPage(null)).log.trades ?? []).toEqual([]);
    });
    it('an offer with any line it cannot read is dropped whole, never shortened: its lines\' places are the Take dialog\'s picks\' indexes', async () => {
      const good = PAGE.rows[0]!;
      const bads = [
        { ...good, id: B, give: [...good.give, { item: 'nope', n: 1 }] },
        { ...good, id: C, want: [...good.want, { exact: { item: 'zip' }, n: 1 }] },
        { ...good, id: SET, want: [{ exact: { item: 'gear', gear: 'stache' }, n: 0 }] },
        { ...good, id: T, give: [{ item: 'card', card: 'whoops', n: 'x' }] },
        { ...good, id: PACK, want: [{ group: { item: 'card', rarity: 'mythic' }, n: 1 }] },
        { ...good, id: ACT, want: [{ group: { item: 'card', mood: 'sweet' }, n: 1 }] },
      ];
      const page = await once('trading_page', { ...PAGE, rows: [...bads, good] }).api.tradingPage('open', null, false, null);
      expect(page.rows.map((r) => r.id)).toEqual([A]);
      const recent = await once('trades_recent', { rows: [{ id: B, give: [{ item: 'card', card: 'x', n: 0 }], got: [], at: 't' }, { id: A, give: [{ item: 'card', card: 'x', n: 1 }], got: [{ item: 'wat' }], at: 't' }, { id: C, give: [{ item: 'card', card: 'x', n: 1 }], got: [], at: 't' }], next: null }).api.tradesRecent(null);
      expect(recent.rows.map((r) => r.id)).toEqual([C]);
    });
    it('the log drops a trade row with a line it cannot read, and a landed post, take, withdraw or close answer it cannot read is an uncertain answer, so the player reads its hand again', async () => {
      const src = { ledger: [{ settlement: 9, starts_at: '2026-10-29T08:17:00+00:00', ends_at: '2026-10-30T08:17:00+00:00', character: B, reason: 'heel.drewHeat', amount: 20, shares_kept: true, params: {} }], wallet: [], cards: [], playsOnMine: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], falls: [], groupMoves: [], reports: [], appeals: [],
        trades: [{ event: 'took', offer: A, at: '2026-11-30T09:00:00+00:00', gave: [{ item: 'card', card: 'stick', n: 1 }], got: [{ item: 'card', card: 'whoops', n: 0 }], want: null, ends_at: null },
          { event: 'posted', offer: C, at: '2026-11-30T08:00:00+00:00', gave: [{ item: 'card', card: 'stick', n: 1 }], got: null, want: [{ exact: { item: 'card', card: 'x' }, n: 1 }, { nothing: 1 }], ends_at: 't' },
          { event: 'withdrawn', offer: B, at: '2026-11-30T07:00:00+00:00', gave: null, got: [{ item: 'card', card: 'stick', n: 1 }], want: null, ends_at: null }] };
      const doc = { sources: src, shares: [], acts: [], states: [], people: [], threads: [], boards: [], standings: [], turns: [], season: null };
      expect((await once('log_page', doc).api.logPage(null)).log.trades?.map((t) => t.offer)).toEqual([B]);
      const acts = (answer: Record<string, unknown>) => harness((r) => (r.url.pathname === '/functions/v1/act' ? json(answer) : undefined)).api;
      expect(await acts({ offer: A, got: [{ item: 'card', card: 'x', n: 0 }], gave: [] }).takeOffer(A, [[]])).toMatchObject({ ok: false, uncertain: true });
      expect(await acts({ offer: A, got: [{ item: 'pack' }], gave: [] }).takeOffer(A, [[]])).toMatchObject({ ok: false, uncertain: true });
      expect(await acts({ offer: A, returned: [{ item: 'wat' }] }).withdrawOffer(A)).toMatchObject({ ok: false, uncertain: true });
      expect(await acts({ ends_at: 't' }).postOffer([], [])).toMatchObject({ ok: false, uncertain: true });
      expect(await once('close_offer_as_admin', {}).api.closeOfferAsAdmin(A)).toMatchObject({ ok: false, uncertain: true });
    });
    it('posts, takes and withdraws through the act function, and an admin closes an offer through the function', async () => {
      const h = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ offer: A, ends_at: '2026-12-07T10:00:00+00:00', got: [{ item: 'pack', pack: B }], gave: [[{ item: 'card', card: 'stick', n: 1 }]], returned: [{ item: 'card', card: 'whoops', n: 2 }] })
        : r.url.pathname.endsWith('/rpc/close_offer_as_admin') ? json({ offer: A }) : undefined));
      const give = [{ item: 'card' as const, card: 'whoops', n: 2 }];
      const want = [{ exact: { item: 'card' as const, card: 'stick' }, n: 1 }];
      expect(await h.api.postOffer(give, want)).toEqual({ ok: true, value: { offer: A, endsAt: '2026-12-07T10:00:00+00:00' } });
      expect(await h.api.takeOffer(A, [[{ item: 'card', card: 'stick', n: 1 }]])).toEqual({ ok: true, value: { offer: A, got: [{ item: 'pack', pack: B }], gave: [[{ item: 'card', card: 'stick', n: 1 }]] } });
      expect(await h.api.withdrawOffer(A)).toEqual({ ok: true, value: { offer: A, returned: [{ item: 'card', card: 'whoops', n: 2 }] } });
      expect(h.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => asked(r.body))).toEqual([
        { action: 'postOffer', give, want }, { action: 'takeOffer', offer: A, picks: [[{ item: 'card', card: 'stick', n: 1 }]] }, { action: 'withdrawOffer', offer: A }]);
      expect(await h.api.closeOfferAsAdmin(A)).toEqual({ ok: true, value: { offer: A } });
      expect(h.to('rpc/close_offer_as_admin')[0]?.body).toEqual({ offer: A });
    });
  });

  it('plays through the act function with the card, the character, the post, the settings and the message, and reads the card\'s Act', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/act' ? json(ACT_ROW) : undefined));
    expect(await h.api.playCard('whoops', B, A, { color: 'magenta' }, 'you dropped your ink')).toEqual({ ok: true, value: ACT });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => asked(r.body))).toEqual([
      { action: 'playCard', card: 'whoops', character: B, target: A, config: { color: 'magenta' }, message: 'you dropped your ink' },
    ]);
    /* A board card names the thread it is written in (0438). */
    const board = harness((r) => (r.url.pathname === '/functions/v1/act' ? json(ACT_ROW) : undefined));
    await board.api.playCard('quake', B, A, {}, '', 'board', undefined, undefined, undefined, C);
    expect(board.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => asked(r.body))).toEqual([{ action: 'playCard', card: 'quake', character: B, target: A, config: {}, message: '', reach: 'board', boardThread: C }]);
    const refused = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ error: 'you hold no "whoops" card; the Vending Machine sells them' }, 400) : undefined));
    expect(await refused.api.playCard('whoops', B, A, {}, '')).toEqual({ ok: false, error: 'you hold no "whoops" card; the Vending Machine sells them' });
  });

  it('plays a card that replies with its reply: the words as `body` and the characters framed as `framing`, and neither key where no reply is given', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/act' ? json(ACT_ROW) : undefined));
    expect(await h.api.playCard('line-cutter', B, A, {}, '', undefined, undefined, undefined, { body: 'Excuse me.', framing: [C] })).toEqual({ ok: true, value: ACT });
    expect(await h.api.playCard('line-cutter', B, A, {}, '', undefined, undefined, undefined, { body: 'Excuse me.', framing: [] })).toEqual({ ok: true, value: ACT });
    expect(await h.api.playCard('line-cutter', B, A, {}, '', undefined, undefined, undefined, { body: 'Excuse me.' })).toEqual({ ok: true, value: ACT });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => asked(r.body))).toEqual([
      { action: 'playCard', card: 'line-cutter', character: B, target: A, config: {}, message: '', body: 'Excuse me.', framing: [C] },
      { action: 'playCard', card: 'line-cutter', character: B, target: A, config: {}, message: '', body: 'Excuse me.' },
      { action: 'playCard', card: 'line-cutter', character: B, target: A, config: {}, message: '', body: 'Excuse me.' },
    ]);
  });

  it('wraps a card in a present apart from the box\'s configuration, and opens one through the act function, answering what landed or why not', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/act' ? json(r.body && (r.body as { action?: string }).action === 'openGift' ? { box: A, did: 'returned', why: 'this post\'s Shield turns away cards up to uncommon', open: ACT_ROW, gift: null } : ACT_ROW) : undefined));
    expect(await h.api.playCard('present', B, A, {}, '', undefined, undefined, undefined, undefined, undefined, { kind: 'card', card: 'blot', config: { size: 2 }, how: 'spring' })).toEqual({ ok: true, value: ACT });
    expect(await h.api.openGift(A)).toEqual({ ok: true, value: { box: A, did: 'returned', gift: null, why: 'this post\'s Shield turns away cards up to uncommon', inside: null } });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => asked(r.body))).toEqual([
      { action: 'playCard', card: 'present', character: B, target: A, config: {}, message: '', gift: { kind: 'card', card: 'blot', config: { size: 2 }, how: 'spring' } },
      { action: 'openGift', box: A },
    ]);
    const landed = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ box: A, did: 'landed', why: null, open: ACT_ROW, gift: ACT_ROW }) : undefined));
    expect(await landed.api.openGift(A)).toEqual({ ok: true, value: { box: A, did: 'landed', gift: ACT, why: null, inside: null } });
    const given = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ box: A, did: 'given', why: null, open: { ...ACT_ROW, payload: { box: A, did: 'given', inside: { gear: 'hat' } } }, gift: null }) : undefined));
    expect(await given.api.openGift(A)).toEqual({ ok: true, value: { box: A, did: 'given', gift: null, why: null, inside: { gear: 'hat' } } });
    const card = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ box: A, did: 'given', why: null, open: { ...ACT_ROW, payload: { inside: { card: 'blot' } } }, gift: null }) : undefined));
    expect(await card.api.openGift(A)).toEqual({ ok: true, value: { box: A, did: 'given', gift: null, why: null, inside: { card: 'blot' } } });
    const renamed = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ box: A, did: 'given', why: null, open: { ...ACT_ROW, payload: { inside: { card: 'blot', became: 'smudge' } } }, gift: null }) : undefined));
    expect(await renamed.api.openGift(A)).toEqual({ ok: true, value: { box: A, did: 'given', gift: null, why: null, inside: { card: 'blot', became: 'smudge' } } });
    const odd = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ box: A, did: 'given', why: null, open: { ...ACT_ROW, payload: { inside: { card: 3, gear: ['x'] } } }, gift: null }) : undefined));
    expect(await odd.api.openGift(A)).toEqual({ ok: true, value: { box: A, did: 'given', gift: null, why: null, inside: null } });
    const gear = harness((r) => (r.url.pathname === '/functions/v1/act' ? json(ACT_ROW) : undefined));
    await gear.api.playCard('present', B, A, {}, '', undefined, undefined, undefined, undefined, undefined, { kind: 'gear', gear: 'hat' });
    expect(gear.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => (r.body as { gift?: unknown }).gift)).toEqual([{ kind: 'gear', gear: 'hat' }]);
  });

  it('takes a face-down card back through the act function, naming the character and the set, and reads the take-back\'s Act', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/act' ? json(ACT_ROW) : undefined));
    expect(await h.api.takeBack(B, A)).toEqual({ ok: true, value: ACT });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => asked(r.body))).toEqual([{ action: 'takeBack', character: B, set: A }]);
    const refused = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ error: 'there is no face-down card to take back there' }, 404) : undefined));
    expect(await refused.api.takeBack(B, A)).toEqual({ ok: false, error: 'there is no face-down card to take back there' });
  });
});

describe('signing in goes through the account function', () => {
  it('requests a code and verifies it there, installs the session it carries, and never calls Auth for a code', async () => {
    const h = harness((r) => {
      if (r.url.pathname === '/functions/v1/account') {
        return (r.body as { action: string }).action === 'requestCode' ? json({ message: 'If this address can sign in...' }, 202) : json({ session: SESSION, account: true });
      }
      if (r.url.pathname === '/auth/v1/user') return json(SESSION.user);
      if (r.url.pathname === '/rest/v1/rpc/whoami') return json(A);
      if (r.url.pathname.endsWith('/rpc/conduct_accepted')) return json(true);
      return undefined;
    });
    expect(await h.api.requestCode(' a@b.c ', 'inv', '/board/general?page=2', 4)).toEqual({ ok: true, value: { message: 'If this address can sign in...' } });
    expect(await h.api.verifyCode('a@b.c', '123456')).toEqual({ ok: true, value: { account: true } });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/account').map((r) => r.body)).toEqual([
      { action: 'requestCode', email: ' a@b.c ', invite: 'inv', next: '/board/general?page=2', conduct: 4 },
      { action: 'verifyCode', email: 'a@b.c', code: '123456' },
    ]);
    expect(await h.api.session()).toEqual({ signedIn: true, account: A, bar: null, conductAccepted: true });
    expect(h.to('rpc/whoami')[0]?.headers.get('authorization')).toBe(`Bearer ${JWT}`);
    expect(h.log.some((r) => /\/auth\/v1\/(otp|verify|recover|signup|magiclink)/.test(r.url.pathname))).toBe(false);
  });

  it.each([
    ['a sign-in', undefined],
    ['an application', { name: 'Gloomba', class: 'heel', pronouns: PRONOUN_PRESETS.he }],
  ] as const)('%s carries the door\'s shownFor and exactly the keys it should, never a stray one (#3104)', async (_what, application) => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/account' ? json({ message: 'ok' }, 202) : undefined));
    await h.api.requestCode('a@b.c', null, null, null, { shownFor: 4200, stray: 'https://filled.example.test' } as { shownFor: number }, application);
    const sent = h.log.filter((r) => r.url.pathname === '/functions/v1/account').map((r) => r.body as Record<string, unknown>);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ action: 'requestCode', shownFor: 4200, ...(application ? { application: { name: 'Gloomba', class: 'heel' } } : {}) });
    expect(Object.keys(sent[0]!).sort()).toEqual([...(application ? ['application'] : []), 'action', 'email', 'invite', 'next', 'shownFor'].sort());
    expect(JSON.stringify(sent[0])).not.toContain('filled.example.test');
  });

  it('a code request with no door carries no shownFor', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/account' ? json({ message: 'ok' }, 202) : undefined));
    await h.api.requestCode('a@b.c', null, null);
    expect(h.log.find((r) => r.url.pathname === '/functions/v1/account')!.body).not.toHaveProperty('shownFor');
  });

  it('an answer with no message in it is an empty one, never the word undefined', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/account' ? json({}, 202) : undefined));
    expect(await h.api.requestCode('a@b.c', null, null)).toEqual({ ok: true, value: { message: '' } });
  });

  it('posts an application with a code request, and none without one', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/account' ? json({ message: 'ok' }, 202) : undefined));
    const application = { name: 'Gloomba', class: 'heel', pronouns: PRONOUN_PRESETS.he };
    await h.api.requestCode('a@b.c', null, null, 3, undefined, application);
    await h.api.requestCode('a@b.c', null, null);
    const bodies = h.log.filter((r) => r.url.pathname === '/functions/v1/account').map((r) => r.body as Record<string, unknown>);
    expect(bodies[0]).toEqual({ action: 'requestCode', email: 'a@b.c', invite: null, next: null, conduct: 3, application });
    expect('application' in bodies[1]!).toBe(false);
  });

  it('answers a sign-in Auth refused as barred with the barred answer, signed out, never "try again"', async () => {
    const barred = harness(() => json({ error: 'this account is locked, so it cannot sign in; reach an admin through Contact to appeal', hint: 'kayfabb.barred' }, 403));
    expect(await barred.api.verifyCode('a@b.c', '123456')).toEqual({ ok: true, value: { account: false, barred: { until: undefined } } });
  });

  it('answers a link Auth refused as barred with the barred answer too, signed out, never the link\'s own refusal', async () => {
    const barred = harness(() => json({ error: 'this account is locked, so it cannot sign in; reach an admin through Contact to appeal', hint: 'kayfabb.barred' }, 403));
    expect(await barred.api.verifyLink('pkce_0123456789abcdef-hash')).toEqual({ ok: true, value: { account: false, barred: { until: undefined } } });
  });

  it('passes a wrong code through with its field and says why an account stayed closed', async () => {
    const wrong = harness(() => json({ field: 'code', error: 'that code does not match, or it has expired: ask for a new one' }, 400));
    expect(await wrong.api.verifyCode('a@b.c', '000000')).toEqual({ ok: false, error: 'that code does not match, or it has expired: ask for a new one', field: 'code' });
    const closed = harness((r) => (r.url.pathname === '/auth/v1/user' ? json(SESSION.user) : json({ session: SESSION, account: false, why: 'registration is closed; when an admin opens it again, your next sign-in opens your account' })));
    expect(await closed.api.verifyCode('a@b.c', '123456')).toEqual({ ok: true, value: { account: false, why: 'registration is closed; when an admin opens it again, your next sign-in opens your account' } });
  });

  it('verifies a link hash there, installs the session it carries, and says why an account stayed closed', async () => {
    const hash = 'abcDEF123_-abcDEF123_-abcDEF123_-';
    const h = harness((r) => {
      if (r.url.pathname === '/functions/v1/account') return json({ session: SESSION, account: true });
      if (r.url.pathname === '/auth/v1/user') return json(SESSION.user);
      if (r.url.pathname === '/rest/v1/rpc/whoami') return json(A);
      if (r.url.pathname.endsWith('/rpc/conduct_accepted')) return json(true);
      return undefined;
    });
    expect(await h.api.verifyLink(hash)).toEqual({ ok: true, value: { account: true } });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/account').map((r) => r.body)).toEqual([{ action: 'verifyLink', tokenHash: hash }]);
    expect(await h.api.session()).toEqual({ signedIn: true, account: A, bar: null, conductAccepted: true });
    expect(h.log.some((r) => /\/auth\/v1\/(otp|verify|recover|signup|magiclink)/.test(r.url.pathname))).toBe(false);
    const closed = harness((r) => (r.url.pathname === '/auth/v1/user' ? json(SESSION.user) : json({ session: SESSION, account: false, why: 'registration is closed; when an admin opens it again, your next sign-in opens your account' })));
    expect(await closed.api.verifyLink(hash)).toEqual({ ok: true, value: { account: false, why: 'registration is closed; when an admin opens it again, your next sign-in opens your account' } });
  });

  it('passes a refused link through with its field and sets no session, and a body with no session is not done', async () => {
    const hash = 'abcDEF123_-abcDEF123_-abcDEF123_-';
    const sentence = 'that link does not work, or it has expired: ask for a new code';
    const wrong = harness(() => json({ field: 'link', error: sentence }, 400));
    expect(await wrong.api.verifyLink(hash)).toEqual({ ok: false, error: sentence, field: 'link' });
    expect(await wrong.api.session()).toEqual({ signedIn: false, account: null, bar: null, conductAccepted: true });
    const bare = harness(() => json({ account: true }));
    const answer = await bare.api.verifyLink(hash);
    expect(answer.ok).toBe(false);
    expect(await bare.api.session()).toEqual({ signedIn: false, account: null, bar: null, conductAccepted: true });
  });

  it('asks what a machine says of pictures once signed in, and nothing before', async () => {
    const told = { address: 'https://x.example/a.png', description: 'A cat.', motion: '', words: '' };
    const h = harness((r) => {
      if (r.url.pathname === '/functions/v1/account') return json({ session: SESSION, account: true });
      if (r.url.pathname === '/auth/v1/user') return json(SESSION.user);
      if (r.url.pathname.endsWith('/rpc/whoami')) return json(A);
      if (r.url.pathname.endsWith('/rpc/conduct_accepted')) return json(true);
      if (r.url.pathname.endsWith('/rpc/picture_words')) return json([told]);
      return undefined;
    });
    expect(await h.api.pictureWords([told.address])).toEqual([]);
    expect(h.to('rpc/picture_words')).toEqual([]);
    await h.api.verifyCode('a@b.c', '123456');
    expect(await h.api.pictureWords([told.address])).toEqual([told]);
    expect(h.to('rpc/picture_words').map((r) => r.body)).toEqual([{ addresses: [told.address] }]);
  });

  it('is signed out with no account call when there is no session', async () => {
    const h = harness(() => undefined);
    expect(await h.api.session()).toEqual({ signedIn: false, account: null, bar: null, conductAccepted: true });
    expect(h.log).toEqual([]);
  });

  it('names the address the session signed in with from the session itself, reading no table, and none signed out', async () => {
    const user = { ...SESSION.user, email: 'pip@example.test' };
    const h = harness((r) => {
      if (r.url.pathname === '/functions/v1/account') return json({ session: { ...SESSION, user }, account: true });
      if (r.url.pathname === '/auth/v1/user') return json(user);
      return undefined;
    });
    expect(await h.api.signInAddress()).toBeNull();
    await h.api.verifyCode('pip@example.test', '123456');
    expect(await h.api.signInAddress()).toBe('pip@example.test');
    expect(h.rest()).toEqual([]);
  });
});

describe('the estimate', () => {
  it('reads an estimate kept before crowd pay, which has no crowd key, as no crowd', async () => {
    const kept = { entries: [{ character: B, reason: 'face.cheered', amount: 30 }], lines: [], asOf: '2026-10-29T12:00:00Z', freshAfter: '2026-10-29T12:00:30Z' };
    const h = harness((r) => (r.url.pathname === '/functions/v1/estimate' ? json(kept) : undefined));
    expect((await h.api.estimate()).crowd).toBeNull();
  });
  it('reads a malformed crowd as none, and keeps only the string Acts of a well-formed one', async () => {
    const base = { entries: [], lines: [], asOf: '2026-10-29T12:00:00Z', freshAfter: '2026-10-29T12:00:30Z' };
    for (const crowd of [{ acts: 'x', amount: 2 }, { acts: [A], amount: '2' }, null]) {
      const h = harness((r) => (r.url.pathname === '/functions/v1/estimate' ? json({ ...base, crowd }) : undefined));
      expect((await h.api.estimate()).crowd).toBeNull();
    }
    const h = harness((r) => (r.url.pathname === '/functions/v1/estimate' ? json({ ...base, crowd: { acts: [A, 1, null], amount: 2 } }) : undefined));
    expect((await h.api.estimate()).crowd).toEqual({ acts: [A], amount: 2 });
  });
  it('asks with the bearer, and answers an ask before freshAfter from the last answer without a request', async () => {
    let now = Date.parse('2026-10-29T12:00:00Z');
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const answer = { entries: [{ character: B, reason: 'face.cheered', amount: 30 }], lines: [{ character: B, reason: 'face.cheered', amount: 30, act: A, quadrant: 'excitedPositive', at: 1788000000000 }], crowd: { acts: [A], amount: 2 }, asOf: '2026-10-29T12:00:00Z', freshAfter: '2026-10-29T12:00:30Z' };
    const h = harness((r) => (r.url.pathname === '/functions/v1/estimate' ? json(answer) : undefined));
    try {
      expect(await h.api.estimate()).toEqual(answer);
      now += 10_000;
      expect(await h.api.estimate()).toEqual(answer);
      expect(h.log).toHaveLength(1);
      expect(h.log[0]?.method).toBe('POST');
      now += 25_000;
      await h.api.estimate();
      expect(h.log).toHaveLength(2);
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe('the estimate across sessions', () => {
  const FRESH = '2099-01-01T00:00:00Z';
  const answerFor = (who: string) => ({ entries: [{ character: B, reason: `for.${who}`, amount: 1 }], lines: [], asOf: '2026-10-29T12:00:00Z', freshAfter: FRESH });

  /** A client stub whose session the test switches, and a fetch whose answers the test releases. */
  function world() {
    let user: string | null = 'A';
    let notify: (event: string, session: unknown) => void = () => {};
    const whoami = vi.fn(async () => ({ data: 'acct', error: null, status: 200 }));
    const client = {
      auth: {
        getSession: async () => ({ data: { session: user ? { access_token: `token-${user}`, user: { id: user } } : null } }),
        onAuthStateChange: (f: typeof notify) => {
          notify = f;
          return { data: { subscription: { unsubscribe() {} } } };
        },
      },
      rpc: whoami,
    };
    const asked: { who: string; release: (r: Response) => void }[] = [];
    const fetchFake = (async (_input: unknown, init?: RequestInit) => {
      const auth = new Headers(init?.headers).get('authorization') ?? '';
      return new Promise<Response>((resolve) => asked.push({ who: auth.replace('Bearer token-', ''), release: resolve }));
    }) as typeof fetch;
    const api = createSupabaseApi({ url: URL_, publishableKey: PUBLISHABLE, settingsFallback: FALLBACK, client: client as never, fetch: fetchFake });
    const become = (id: string | null, event = 'SIGNED_IN') => {
      user = id;
      notify(event, id ? { access_token: `token-${id}`, user: { id } } : null);
    };
    const tick = () => new Promise((r) => setTimeout(r, 0));
    return { api, asked, become, whoami, tick };
  }

  it('asks again when the session becomes another user, and never serves one user the other\'s answer', async () => {
    const w = world();
    w.api.onSession(() => {});
    const first = w.api.estimate();
    await w.tick();
    w.asked[0]?.release(json(answerFor('A')));
    expect((await first).entries[0]?.reason).toBe('for.A');
    await w.api.estimate();
    expect(w.asked).toHaveLength(1);
    w.become('B');
    const second = w.api.estimate();
    await w.tick();
    expect(w.asked).toHaveLength(2);
    expect(w.asked[1]?.who).toBe('B');
    w.asked[1]?.release(json(answerFor('B')));
    expect((await second).entries[0]?.reason).toBe('for.B');
  });

  it('drops an answer that lands after the session changed, and a later ask is not joined to it', async () => {
    const w = world();
    w.api.onSession(() => {});
    const forA = w.api.estimate();
    await w.tick();
    w.become('B');
    const forB = w.api.estimate();
    await w.tick();
    expect(w.asked.map((r) => r.who)).toEqual(['A', 'B']);
    w.asked[0]?.release(json(answerFor('A')));
    await forA;
    // A's late answer is not cached for B: B's next ask is still B's own request in flight.
    w.asked[1]?.release(json(answerFor('B')));
    expect((await forB).entries[0]?.reason).toBe('for.B');
    expect((await w.api.estimate()).entries[0]?.reason).toBe('for.B');
    expect(w.asked).toHaveLength(2);
  });

  it('does not cache an answer that lands after the session changed', async () => {
    const w = world();
    w.api.onSession(() => {});
    const forA = w.api.estimate();
    await w.tick();
    w.become(null, 'SIGNED_OUT');
    w.asked[0]?.release(json(answerFor('A')));
    await forA;
    w.become('B');
    const forB = w.api.estimate();
    await w.tick();
    expect(w.asked).toHaveLength(2);
    w.asked[1]?.release(json(answerFor('B')));
    expect((await forB).entries[0]?.reason).toBe('for.B');
  });

  it('reads whoami once for a user, not again on a token refresh or a repeat sign-in, and again for another user', async () => {
    const w = world();
    const heard = vi.fn();
    w.api.onSession(heard);
    w.become('A', 'INITIAL_SESSION');
    await w.tick();
    w.become('A', 'TOKEN_REFRESHED');
    w.become('A', 'SIGNED_IN');
    await w.tick();
    expect(w.whoami.mock.calls.filter((c) => (c as unknown[])[0] === 'whoami')).toHaveLength(1);
    expect(heard).toHaveBeenCalledTimes(1);
    w.become('B');
    await w.tick();
    expect(w.whoami.mock.calls.filter((c) => (c as unknown[])[0] === 'whoami')).toHaveLength(2);
    w.become(null, 'SIGNED_OUT');
    await w.tick();
    expect(heard).toHaveBeenLastCalledWith({ signedIn: false, account: null, bar: null, conductAccepted: true });
  });
});

describe('the avatar', () => {
  it('is sent as multipart with the character, both frames as one JSON string and both files, and no source', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/avatar' ? json({ character: B, title: 'T', signature: 'S', avatar_square: 'sq.webp', avatar_portrait: 'po.webp', square_frame: { x: 0, y: 0, w: 1, h: 1 }, portrait_frame: { x: 0, y: 0, w: 1, h: 1 }, pip_style: 'default' }) : rows([{ id: B, name: 'Bea' }])));
    const square = new Blob(['sq'], { type: 'image/webp' });
    const portrait = new Blob(['po'], { type: 'image/webp' });
    const r = await h.api.setAvatar({ character: B, square, portrait, squareFrame: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, portraitFrame: { x: 0, y: 0, w: 1, h: 1 } });
    const [req] = h.log.filter((x) => x.url.pathname === '/functions/v1/avatar');
    const form = req?.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect([...form.keys()].sort()).toEqual(['character', 'frames', 'portrait', 'square']);
    expect(form.get('character')).toBe(B);
    expect(JSON.parse(form.get('frames') as string)).toEqual({ square: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, portrait: { x: 0, y: 0, w: 1, h: 1 } });
    expect((form.get('square') as File).size).toBe(2);
    expect(req?.headers.get('content-type') ?? '').not.toContain('application/json');
    expect(req?.headers.get('apikey')).toBe(PUBLISHABLE);
    expect(req?.headers.get('authorization')).toBeNull();
    expect(r.ok && r.value.avatarSquare).toBe(`${URL_}/storage/v1/object/public/avatars/sq.webp`);
  });

  it('sends a recrop with the portrait frame null and no portrait file', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/avatar' ? json({ error: 'the square is 256 by 256', field: 'square' }, 400) : rows([])));
    const r = await h.api.setAvatar({ character: B, square: new Blob(['sq']), portrait: null, squareFrame: { x: 0, y: 0, w: 1, h: 1 }, portraitFrame: null });
    const form = h.log.find((x) => x.url.pathname === '/functions/v1/avatar')?.body as FormData;
    expect([...form.keys()].sort()).toEqual(['character', 'frames', 'square']);
    expect(JSON.parse(form.get('frames') as string).portrait).toBeNull();
    expect(r).toEqual({ ok: false, error: 'the square is 256 by 256', field: 'square' });
  });

  it('sends the moving files of an avatar that moves beside the stills, and only the square one on a recrop', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/avatar' ? json({ error: 'no', field: 'square' }, 400) : rows([])));
    const frame = { x: 0, y: 0, w: 1, h: 1 };
    await h.api.setAvatar({ character: B, square: new Blob(['sq']), portrait: new Blob(['po']), squareFrame: frame, portraitFrame: frame, moving: { square: new Blob(['msq']), portrait: new Blob(['mpor']) } });
    await h.api.setAvatar({ character: B, square: new Blob(['sq']), portrait: null, squareFrame: frame, portraitFrame: null, moving: { square: new Blob(['msq']), portrait: null } });
    const forms = h.log.filter((x) => x.url.pathname === '/functions/v1/avatar').map((x) => x.body as FormData);
    expect([...forms[0]!.keys()].sort()).toEqual(['character', 'frames', 'movingPortrait', 'movingSquare', 'portrait', 'square']);
    expect([(forms[0]!.get('movingSquare') as File).size, (forms[0]!.get('movingPortrait') as File).size]).toEqual([3, 4]);
    expect([(forms[0]!.get('movingSquare') as File).name, (forms[0]!.get('movingPortrait') as File).name]).toEqual(['square.moving.webp', 'portrait.moving.webp']);
    expect([...forms[1]!.keys()].sort()).toEqual(['character', 'frames', 'movingSquare', 'square']);
  });
});

describe('live', () => {
  function stub(fetch?: typeof globalThis.fetch) {
    const channels: { topic: string; opts: unknown; handlers: Map<string, (m: { payload: unknown }) => void>; subscribed: boolean; status?: ((s: string) => void) | undefined }[] = [];
    const removed: string[] = [];
    const order: string[] = [];
    const client = {
      auth: { getSession: async () => ({ data: { session: { access_token: JWT, user: { id: A } } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
      realtime: { setAuth: vi.fn(async (t: string) => { order.push(`auth:${t === JWT}`); }) },
      channel(topic: string, opts: unknown) {
        const ch: (typeof channels)[number] = { topic, opts, handlers: new Map<string, (m: { payload: unknown }) => void>(), subscribed: false };
        channels.push(ch);
        order.push(`channel:${topic}`);
        const self = {
          on(_type: string, filter: { event: string }, cb: (m: { payload: unknown }) => void) { ch.handlers.set(filter.event, cb); return self; },
          subscribe(status?: (s: string) => void) { ch.subscribed = true; ch.status = status; order.push(`subscribe:${topic}`); return self; },
        };
        return self;
      },
      removeChannel: vi.fn(async (c: unknown) => { removed.push(String((c as { topic?: string }).topic ?? 'x')); return 'ok'; }),
    };
    const api = createSupabaseApi({ url: URL_, publishableKey: PUBLISHABLE, settingsFallback: FALLBACK, client: client as never, ...(fetch ? { fetch } : {}) });
    return { api, channels, client, order, removed };
  }
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it('opens one private channel per topic, authorizes it first, and maps broadcasts', async () => {
    const s = stub();
    const onAct = vi.fn();
    const onTally = vi.fn();
    const onEffect = vi.fn();
    const onText = vi.fn();
    s.api.subscribeThread(T, { onAct, onTally, onEffect, onText });
    await settle();
    expect(s.channels).toHaveLength(1);
    expect(s.channels[0]?.topic).toBe(`thread:${T}`);
    expect(s.channels[0]?.opts).toEqual({ config: { private: true } });
    expect(s.order).toEqual([`channel:thread:${T}`, 'auth:true', `subscribe:thread:${T}`]);
    s.channels[0]?.handlers.get('act')?.({ payload: ACT_ROW });
    s.channels[0]?.handlers.get('tally')?.({ payload: { act: A, tally: { fire: 2 } } });
    s.channels[0]?.handlers.get('effect')?.({ payload: { play: A, saved_at: '2026-10-29T00:00:00Z' } });
    expect(onAct).toHaveBeenCalledWith(ACT);
    expect(onTally).toHaveBeenCalledWith(A, { fire: 2 });
    expect(onEffect).toHaveBeenCalledWith(A, '2026-10-29T00:00:00Z');
    s.channels[0]?.handlers.get('card_text')?.({ payload: { play: A, version: B } });
    expect(onText).toHaveBeenCalledWith(A, B);
  });

  it('hears a poll\'s numbers as `poll`: the poll and its counts, never who', async () => {
    const s = stub();
    const onPoll = vi.fn();
    s.api.subscribeThread(T, { onPoll });
    await settle();
    s.channels[0]?.handlers.get('poll')?.({ payload: { poll: A, counts: [2, 0], voters: 2, ends_at: '2026-10-02T09:00:00+00:00', closed: true, at: '2026-10-01T09:00:02+00:00' } });
    expect(onPoll).toHaveBeenCalledWith({ poll: A, counts: [2, 0], voters: 2, endsAt: '2026-10-02T09:00:00+00:00', closed: true, at: '2026-10-01T09:00:02+00:00' });
    /* A late older event is dropped, and a closed poll is final. */
    s.channels[0]?.handlers.get('poll')?.({ payload: { poll: A, counts: [1, 0], voters: 1, ends_at: '2026-10-02T09:00:00+00:00', closed: false, at: '2026-10-01T09:00:01+00:00' } });
    expect(onPoll).toHaveBeenCalledTimes(1);
  });

  it('drops a `poll` event with no time, so it cannot freeze the poll\'s later events', async () => {
    const s = stub();
    const onPoll = vi.fn();
    s.api.subscribeThread(T, { onPoll });
    await settle();
    s.channels[0]?.handlers.get('poll')?.({ payload: { poll: A, counts: [9, 9], voters: 9, ends_at: '2026-10-02T09:00:00+00:00', closed: false } });
    expect(onPoll).not.toHaveBeenCalled();
    s.channels[0]?.handlers.get('poll')?.({ payload: { poll: A, counts: [1, 0], voters: 1, ends_at: '2026-10-02T09:00:00+00:00', closed: false, at: '2026-10-01T09:00:01+00:00' } });
    expect(onPoll).toHaveBeenCalledTimes(1);
  });

  it('hears a reply a play drew under a post as `under`: the parent, the play and the reply as an Act, and never as an act', async () => {
    const s = stub();
    const onAct = vi.fn();
    const onUnder = vi.fn();
    s.api.subscribeThread(T, { onAct, onUnder });
    await settle();
    s.channels[0]?.handlers.get('under')?.({ payload: { parent: C, play: SET, act: ACT_ROW } });
    expect(onUnder).toHaveBeenCalledWith(C, SET, ACT);
    expect(onAct).not.toHaveBeenCalled();
    /* A listener that names no `onUnder` hears nothing and fails nothing. */
    const quiet = stub();
    quiet.api.subscribeThread(T, { onAct });
    await settle();
    expect(() => quiet.channels[0]?.handlers.get('under')?.({ payload: { parent: C, play: SET, act: ACT_ROW } })).not.toThrow();
  });

  it('hands the reply a play\'s answer carries to that thread\'s listeners itself, so the caster sees it without the broadcast; heard twice, the screen gets it twice and ignores the second', async () => {
    const UNDER = { parent: C, play: SET, act: ACT_ROW };
    const answer = async () => new Response(JSON.stringify({ ...ACT_ROW, id: SET, kind: 'card', under: UNDER }), { status: 200, headers: { 'content-type': 'application/json' } });
    const s = stub(answer as typeof fetch);
    const onAct = vi.fn();
    const onUnder = vi.fn();
    const elsewhere = vi.fn();
    s.api.subscribeThread(T, { onAct, onUnder });
    s.api.subscribeThread(C, { onUnder: elsewhere });
    await settle();
    const played = await s.api.playCard('line-cutter', B, C, {}, '', undefined, undefined, undefined, { body: 'Excuse me.' });
    /* The card's Act still comes back, with no `under` in it, and the reply was handed to the thread's listener once, with no broadcast heard. */
    expect(played.ok && played.value.id).toBe(SET);
    expect(played.ok && Object.keys(played.value.payload)).not.toContain('under');
    expect(onUnder).toHaveBeenCalledTimes(1);
    expect(onUnder).toHaveBeenCalledWith(C, SET, ACT);
    expect(elsewhere).not.toHaveBeenCalled();
    expect(onAct).not.toHaveBeenCalled();
    /* The broadcast arrives too: the listener is told again, as the screen's own idempotence expects. */
    s.channels[0]?.handlers.get('under')?.({ payload: UNDER });
    expect(onUnder).toHaveBeenCalledTimes(2);
  });

  it('hands nothing to the listeners where the play\'s answer carries no reply, or is a refusal', async () => {
    const plain = stub((async () => new Response(JSON.stringify({ ...ACT_ROW, kind: 'card' }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch);
    const onUnder = vi.fn();
    plain.api.subscribeThread(T, { onUnder });
    await settle();
    await plain.api.playCard('whoops', B, C, {}, '');
    const refused = stub((async () => new Response(JSON.stringify({ error: 'no' }), { status: 400, headers: { 'content-type': 'application/json' } })) as typeof fetch);
    refused.api.subscribeThread(T, { onUnder });
    await settle();
    await refused.api.playCard('whoops', B, C, {}, '');
    expect(onUnder).not.toHaveBeenCalled();
  });

  it('shares a channel between listeners on one topic and removes it with the last', async () => {
    const s = stub();
    const a = vi.fn();
    const b = vi.fn();
    const offA = s.api.subscribeThread(T, { onAct: a });
    const offB = s.api.subscribeThread(T, { onAct: b });
    await settle();
    expect(s.channels).toHaveLength(1);
    s.channels[0]?.handlers.get('act')?.({ payload: ACT_ROW });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    offA();
    expect(s.client.removeChannel).not.toHaveBeenCalled();
    s.channels[0]?.handlers.get('act')?.({ payload: ACT_ROW });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
    offB();
    expect(s.client.removeChannel).toHaveBeenCalledTimes(1);
  });

  it('maps a board row broadcast to a thread summary and leaves a channel unopened when unsubscribed first', async () => {
    const s = stub();
    const onRow = vi.fn();
    s.api.subscribeBoard(C, { onRow });
    await settle();
    expect(s.channels[0]?.topic).toBe(`board:${C}`);
    expect(s.channels[0]?.handlers.has('row')).toBe(true);
    expect(s.channels[0]?.handlers.has('thread')).toBe(false);
    s.channels[0]?.handlers.get('row')?.({ payload: THREAD_ROW });
    expect(onRow).toHaveBeenCalledWith(expect.objectContaining({ id: T, board: C, title: 'A title', lastSeq: 2, replies: 3, repliesThisWeek: 4, lastAt: '2026-10-01T10:00:00+00:00' }));
    const early = stub();
    early.api.subscribeBoard(C, { onRow })();
    await settle();
    expect(early.channels.filter((c) => c.subscribed)).toEqual([]);
  });

  it('maps a board `moved` broadcast to the stub the old board lists, and joins the board topic for row, moved, gone and changed', async () => {
    const s = stub();
    const onMoved = vi.fn();
    s.api.subscribeBoard(C, { onMoved });
    await settle();
    expect([...(s.channels[0]?.handlers.keys() ?? [])].sort()).toEqual(['changed', 'gone', 'moved', 'row']);
    s.channels[0]?.handlers.get('moved')?.({ payload: { id: T, title: 'A title', moved_to: 'b-2', moved_to_slug: 'side', moved_to_name: 'Side', moved_at: '2026-10-02T10:00:00+00:00' } });
    expect(onMoved).toHaveBeenCalledWith({ thread: T, title: 'A title', movedTo: { id: 'b-2', slug: 'side', name: 'Side' }, movedAt: '2026-10-02T10:00:00+00:00' });
    s.channels[0]?.handlers.get('moved')?.({ payload: { id: T, title: 'A title', moved_at: 'x' } });
    expect(onMoved).toHaveBeenCalledTimes(1);
  });

  it('maps a board `gone` broadcast to the thread id and `changed` to a bare call', async () => {
    const s = stub();
    const onGone = vi.fn();
    const onChanged = vi.fn();
    s.api.subscribeBoard(C, { onGone, onChanged });
    await settle();
    s.channels[0]?.handlers.get('gone')?.({ payload: { id: T } });
    expect(onGone).toHaveBeenCalledWith(T);
    s.channels[0]?.handlers.get('gone')?.({ payload: {} });
    expect(onGone).toHaveBeenCalledTimes(1);
    s.channels[0]?.handlers.get('changed')?.({ payload: {} });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('opens the index topic for board summaries', async () => {
    const s = stub();
    const onBoard = vi.fn();
    s.api.subscribeIndex({ onBoard });
    await settle();
    expect(s.channels.map((c) => c.topic)).toEqual(['index']);
    expect([...(s.channels[0]?.handlers.keys() ?? [])]).toEqual(['board']);
    s.channels[0]?.handlers.get('board')?.({ payload: { id: C, slug: 'general', name: 'General', description: '', is_system: false, move_act: null, thread_count: 5, last_at: '2026-10-01T10:00:00+00:00', last_character: B, last_thread: T, last_title: 'A title' } });
    expect(onBoard).toHaveBeenCalledWith({ id: C, slug: 'general', name: 'General', description: '', isSystem: false, moveAct: null, threadCount: 5, lastAt: '2026-10-01T10:00:00+00:00', lastCharacter: B, lastThread: T, lastTitle: 'A title' });
  });

  it('maps a row with no last character and no origin, and an empty board entry, to nulls without throwing', async () => {
    const s = stub();
    const onRow = vi.fn();
    const onBoard = vi.fn();
    s.api.subscribeBoard(C, { onRow });
    s.api.subscribeIndex({ onBoard });
    await settle();
    const rowChannel = s.channels.find((c) => c.topic === `board:${C}`)!;
    const indexChannel = s.channels.find((c) => c.topic === 'index')!;
    expect(() => rowChannel.handlers.get('row')?.({ payload: { ...THREAD_ROW, first_act: null, first_character: null, last_act: null, last_character: null, origin_act_id: null, origin_thread: null, origin_place: null } })).not.toThrow();
    expect(onRow).toHaveBeenCalledWith(expect.objectContaining({ id: T, firstAct: null, firstCharacter: null, lastAct: null, lastCharacter: null, originActId: null, originThread: null, origin: null }));
    expect(() => indexChannel.handlers.get('board')?.({ payload: { id: C, slug: 'general', name: 'General', description: '', is_system: false, move_act: null, thread_count: 0, last_at: null, last_character: null, last_thread: null, last_title: null } })).not.toThrow();
    expect(onBoard).toHaveBeenCalledWith({ id: C, slug: 'general', name: 'General', description: '', isSystem: false, moveAct: null, threadCount: 0, lastAt: null, lastCharacter: null, lastThread: null, lastTitle: null });
  });

  it('hears a self poke on the account channel, with no payload to read', async () => {
    const s = stub();
    const onSelf = vi.fn();
    const onAlert = vi.fn();
    s.api.subscribeAccount({ onSelf, onAlert });
    await settle();
    expect(s.channels.map((c) => c.topic)).toEqual([`account:${A}`]);
    expect([...(s.channels[0]?.handlers.keys() ?? [])]).toEqual(['alert', 'self']);
    s.channels[0]?.handlers.get('self')?.({ payload: {} });
    expect(onSelf).toHaveBeenCalledTimes(1);
    expect(onAlert).not.toHaveBeenCalled();
  });

  it('opens the signed-in account\'s own channel for alerts, and maps an alert broadcast', async () => {
    const s = stub();
    const onAlert = vi.fn();
    const off = s.api.subscribeAccount({ onAlert });
    await settle();
    expect(s.channels.map((c) => c.topic)).toEqual([`account:${A}`]);
    expect(s.channels[0]?.opts).toEqual({ config: { private: true } });
    expect(s.order).toEqual([`channel:account:${A}`, 'auth:true', `subscribe:account:${A}`]);
    s.channels[0]?.handlers.get('alert')?.({ payload: { id: '7b1d6c1e-0000-4000-8000-000000000007', kind: 'quote', sub: null, act: B, character: C, at: '2026-11-02T10:00:00Z' } });
    expect(onAlert).toHaveBeenCalledWith({ id: '7b1d6c1e-0000-4000-8000-000000000007', kind: 'quote', sub: null, act: B, character: C, at: '2026-11-02T10:00:00Z', queuedMs: null });
    off();
    expect(s.client.removeChannel).toHaveBeenCalledTimes(1);
  });

  it('opens nothing for an account when unsubscribed before the session was read', async () => {
    const s = stub();
    s.api.subscribeAccount({ onAlert: vi.fn() })();
    await settle();
    expect(s.channels).toEqual([]);
  });

  it('hears plays beyond a post on reach, as the public Act', async () => {
    const s = stub();
    const onPlay = vi.fn();
    s.api.subscribeReach({ onPlay });
    await settle();
    expect(s.channels.map((c) => c.topic)).toEqual(['reach']);
    s.channels[0]?.handlers.get('effect')?.({ payload: ACT_ROW });
    expect(onPlay).toHaveBeenCalledWith(ACT);
  });

  it('hears a settlement applied on reach as its id and time', async () => {
    const s = stub();
    const onSettled = vi.fn();
    s.api.subscribeReach({ onSettled });
    await settle();
    s.channels[0]?.handlers.get('settled')?.({ payload: { id: 41, at: '2026-11-02T08:00:01Z' } });
    expect(onSettled).toHaveBeenCalledWith({ id: '41', at: '2026-11-02T08:00:01Z' });
  });

  it('passes queuedMs from an alert and from news where it is a finite number, else null', async () => {
    const s = stub();
    const onAlert = vi.fn();
    const onNews = vi.fn();
    s.api.subscribeAccount({ onAlert });
    s.api.subscribeReach({ onNews });
    await settle();
    const account = s.channels.find((c) => c.topic === `account:${A}`);
    const reach = s.channels.find((c) => c.topic === 'reach');
    const alert = { id: 'x', kind: 'quote', sub: null, act: B, character: C, at: '2026-11-02T10:00:00Z' };
    account?.handlers.get('alert')?.({ payload: { ...alert, queuedMs: 900000 } });
    account?.handlers.get('alert')?.({ payload: { ...alert, queuedMs: 'soon' } });
    account?.handlers.get('alert')?.({ payload: alert });
    expect(onAlert.mock.calls.map((c) => c[0].queuedMs)).toEqual([900000, null, null]);
    const news = { kind: 'update', sub: null, act: C, at: '2026-11-02T11:00:00Z' };
    reach?.handlers.get('news')?.({ payload: { ...news, queuedMs: 0 } });
    reach?.handlers.get('news')?.({ payload: { ...news, queuedMs: null } });
    reach?.handlers.get('news')?.({ payload: { ...news, queuedMs: Number.NaN } });
    reach?.handlers.get('news')?.({ payload: { ...news, queuedMs: Number.POSITIVE_INFINITY } });
    expect(onNews.mock.calls.map((c) => c[0].queuedMs)).toEqual([0, null, null, null]);
  });

  it('hears news on reach as its public projection, and not as a play', async () => {
    const s = stub();
    const onPlay = vi.fn();
    const onNews = vi.fn();
    s.api.subscribeReach({ onPlay, onNews });
    await settle();
    s.channels[0]?.handlers.get('news')?.({ payload: { kind: 'seasonNews', sub: 'tally', act: B, at: '2026-11-02T10:00:00Z' } });
    s.channels[0]?.handlers.get('news')?.({ payload: { kind: 'update', sub: null, act: C, at: '2026-11-02T11:00:00Z' } });
    expect(onNews.mock.calls.map((c) => c[0])).toEqual([
      { kind: 'seasonNews', sub: 'tally', act: B, at: '2026-11-02T10:00:00Z', queuedMs: null },
      { kind: 'update', sub: null, act: C, at: '2026-11-02T11:00:00Z', queuedMs: null },
    ]);
    expect(onPlay).not.toHaveBeenCalled();
  });

  describe('when a channel is joined', () => {
    it('tells a thread listener only once the channel reports SUBSCRIBED, and again on each rejoin', async () => {
      const s = stub();
      const onJoined = vi.fn();
      s.api.subscribeThread(T, { onJoined });
      await settle();
      expect(s.channels[0]?.subscribed).toBe(true);
      expect(onJoined).not.toHaveBeenCalled();
      s.channels[0]?.status?.('SUBSCRIBED');
      expect(onJoined).toHaveBeenCalledTimes(1);
      s.channels[0]?.status?.('CHANNEL_ERROR');
      s.channels[0]?.status?.('TIMED_OUT');
      expect(onJoined).toHaveBeenCalledTimes(1);
      s.channels[0]?.status?.('SUBSCRIBED');
      expect(onJoined).toHaveBeenCalledTimes(2);
    });

    it('tells a listener added to a topic already joined in a microtask, and not one that left by then', async () => {
      const s = stub();
      s.api.subscribeThread(T, { onAct: vi.fn() });
      await settle();
      s.channels[0]?.status?.('SUBSCRIBED');
      const late = vi.fn();
      const gone = vi.fn();
      s.api.subscribeThread(T, { onJoined: late });
      s.api.subscribeThread(T, { onJoined: gone })();
      expect(late).not.toHaveBeenCalled();
      await Promise.resolve();
      expect(late).toHaveBeenCalledTimes(1);
      expect(gone).not.toHaveBeenCalled();
      expect(s.channels).toHaveLength(1);
    });

    it('does not tell a listener added after the channel dropped until it rejoins', async () => {
      const s = stub();
      s.api.subscribeThread(T, { onAct: vi.fn() });
      await settle();
      s.channels[0]?.status?.('SUBSCRIBED');
      s.channels[0]?.status?.('CLOSED');
      const late = vi.fn();
      s.api.subscribeThread(T, { onJoined: late });
      await settle();
      expect(late).not.toHaveBeenCalled();
      s.channels[0]?.status?.('SUBSCRIBED');
      expect(late).toHaveBeenCalledTimes(1);
    });

    it('does not tell a listener that left before the channel was joined', async () => {
      const s = stub();
      const keep = vi.fn();
      const left = vi.fn();
      s.api.subscribeThread(T, { onJoined: keep });
      s.api.subscribeThread(T, { onJoined: left })();
      await settle();
      s.channels[0]?.status?.('SUBSCRIBED');
      expect(keep).toHaveBeenCalledTimes(1);
      expect(left).not.toHaveBeenCalled();
    });

    it('tells a reach listener the same way', async () => {
      const s = stub();
      const onJoined = vi.fn();
      const left = vi.fn();
      s.api.subscribeReach({ onJoined });
      s.api.subscribeReach({ onJoined: left })();
      await settle();
      expect(onJoined).not.toHaveBeenCalled();
      s.channels[0]?.status?.('SUBSCRIBED');
      expect(onJoined).toHaveBeenCalledTimes(1);
      s.channels[0]?.status?.('SUBSCRIBED');
      expect(onJoined).toHaveBeenCalledTimes(2);
      expect(left).not.toHaveBeenCalled();
      const late = vi.fn();
      s.api.subscribeReach({ onJoined: late });
      await Promise.resolve();
      expect(late).toHaveBeenCalledTimes(1);
    });

    it('leaves a board and an account listener, which pass no callback, untouched', async () => {
      const s = stub();
      const onRow = vi.fn();
      s.api.subscribeBoard(C, { onRow });
      await settle();
      expect(() => s.channels[0]?.status?.('SUBSCRIBED')).not.toThrow();
      expect(onRow).not.toHaveBeenCalled();
    });
  });
});

export type { KayfaApi };

/* A filing that landed on a character that took the fall for a post of the player's (my_falls_taken, 0361), as the view names its columns and as the log reads it. */
const FALL_ROW = { infraction: 'f1', character: B, at: '2026-10-29T20:35:00+00:00', post: A, post_seq: 41, thread: T, rule: 'Rule 2: No double posting', points: 2, mod_name: 'The Clerk', taker_name: 'Sock Puppet' };
const FALL = { infraction: 'f1', character: B, at: '2026-10-29T20:35:00+00:00', post: A, postSeq: 41, thread: T, rule: 'Rule 2: No double posting', points: 2, mod: 'The Clerk', takerName: 'Sock Puppet' };

describe('the log', () => {
  const S1 = '2026-10-30T08:17:00+00:00';
  const LEDGER = [
    { settlement: 9, starts_at: '2026-10-29T08:17:00+00:00', ends_at: S1, character: B, reason: 'heel.drewHeat', amount: 20, shares_kept: true },
    { settlement: 9, starts_at: '2026-10-29T08:17:00+00:00', ends_at: S1, character: B, reason: 'heel.shrugged', amount: -5, shares_kept: true },
  ];
  const SHARES = [
    { settlement: 9, character: B, reason: 'heel.drewHeat', act: A, quadrant: 'excitedNegative', amount: 20 },
  ];
  /** Every source `log_page` answers, each with rows of its own. */
  const SOURCES = {
    ledger: LEDGER,
    wallet: [{ settlement: 9, kind: 'settlement', change: 15, overflow: 0, floored: 0, balance_after: 472, ref: null, at: '2026-10-30T08:17:02.123456+00:00' }],
    cards: [
          { card: 'whoops', kind: 'played', act: C, price: 25, at: '2026-10-29T21:52:00+00:00', springs: null },
          { card: 'dud', kind: 'played', act: SET, price: 0, at: '2026-10-29T18:00:00+00:00', springs: false },
          { card: 'whoops', kind: 'bought', act: null, price: 150, at: '2026-10-29T17:30:00+00:00', springs: null, pack: null, repriced: true },
          { card: 'dud', kind: 'pulled', act: null, price: 0, at: '2026-10-29T17:00:00+00:00', springs: null, pack: PACK, repriced: false },
        ],
    packs: [{ id: PACK, pack: 'booster', price: 450, repriced: true, contents: ['dud', 'whoops'], bought_at: '2026-10-29T17:00:00+00:00', opened_at: '2026-10-29T17:00:00+00:00', source: 'bought' }, { id: B, pack: 'starter', price: 0, repriced: false, contents: null, bought_at: '2026-10-29T16:00:00+00:00', opened_at: null, source: 'welcome' }],
    playsOnMine: [{ play: C, post: A, at: '2026-10-29T21:16:00+00:00', reach: 'post', target_name: null, target_character: B }],
    saves: [{ play: C, post: A, saved_at: '2026-10-29T23:00:00+00:00' }],
    writes: [{ play: C, post: A, version: A, failed: false, opening: true, over: false, at: '2026-10-29T22:30:00+00:00' }, { play: C, post: A, version: SET, failed: true, opening: false, over: false, at: '2026-10-29T22:20:00+00:00' }],
    draws: [{ act: SET, kind: 'cut', play: C, post: A, character: B, mine: A, at: '2026-10-29T22:40:00+00:00', cells: 300 }, { act: A, kind: 'draw', play: C, post: A, character: A, mine: A, at: '2026-10-29T22:10:00+00:00', cells: 600 }],
    wallsDrawn: [{ act: SPRING, kind: 'wash', play: C, post: A, character: B, mine: B, at: '2026-10-29T22:50:00+00:00', cells: 450 }],
    setEnds: [{ play: SET, card: 'dud', post: A, spring: null, ended_at: '2026-10-29T20:00:00+00:00', ended_by: 'taken back' }],
    caught: [{ play: C, card: 'whoops', post: A, trap: 'snare', spring: SPRING, price: 25, at: '2026-10-29T19:00:00+00:00' }],
    ended: [{ card_end: 'e1', play: C, card: 'whoops', at: '2026-10-29T22:00:00+00:00', side: 'onMine', reach: 'post', target_name: null, post_author_name: 'Pipewrench', caster_name: 'Spritey', character: B }],
    infractions: [{ infraction: 'i1', character: B, at: '2026-10-29T20:30:00+00:00', band: 'minor', points: 2, rule_number: 2, rule: 'Rule 2: No double posting', mod_name: 'The Clerk', post: A, post_seq: 41, thread: T, expires_at: '2026-11-12T20:30:00+00:00', relief: 0, emptied_at: null, card_relief: 1, fall_play: C }],
    falls: [FALL_ROW],
    bans: [{ ban: 'b1', character: B, at: '2026-10-29T20:31:00+00:00', days: 1, until: '2026-10-30T20:31:00+00:00', infraction: 'i1', rule: 'Rule 2: No double posting', thread: T, ruling: 'reduced', own_until: '2026-10-31T20:31:00+00:00', lifted_at: '2026-10-30T09:00:00+00:00', lifted_card: 'ultra-happy-heart' }],
    duels: [{ settlement: 9, starts_at: '2026-10-29T08:17:00+00:00', ends_at: '2026-10-30T08:17:00+00:00', play: C, card: 'face-off', character: B, against: A, against_name: 'Birch', amount: 100, against_amount: 250, ban: null, ban_until: null, against_ban_until: null }],
    groupMoves: [{ move: 'g1', character: B, at: '2026-10-29T20:32:00+00:00', thread: T, seq: 7, group: 'trialMembers', board: A, board_name: 'General', expires_at: '2026-11-05T20:32:00+00:00', landed_until: '2026-11-04T20:32:00+00:00', check_at: null, demand: 'apologyAccepted', office: 'boss', ended_why: 'met', ended_by: 'demand', ended_at: '2026-10-30T10:00:00+00:00', ruling: 'reduced', ruled_at: '2026-10-29T22:00:00+00:00', ruled_until: '2026-11-05T20:32:00+00:00', ruled_office: 'boss' }],
    cosmetics: [{ kind: 'lost', id: 'l1', at: '2026-10-29T19:30:00+00:00', character: B, outcome: null, item: null, text: null, copies: null, trophy: 'belt', name: 'The Belt', by: 'boss', by_name: 'Sighbot', season: null, place: null, line: null, to_name: 'Sock Puppet' }],
    reports: [{ report: 'r1', character: B, at: '2026-10-29T17:00:00+00:00', post: A, post_seq: 41, thread: T, verdict: 'dismissed', verdict_at: '2026-10-29T17:00:03+00:00', mod_name: 'The Clerk', refund: null, verdict_act: 'v1', visit_opened: false },
        ...(['veiled', 'visited', 'bored'] as const).map((refund, i) => ({ report: `r${i + 2}`, character: B, at: '2026-10-29T16:00:00+00:00', post: A, post_seq: 41, thread: T, verdict: 'visit', verdict_at: '2026-10-29T16:00:03+00:00', mod_name: 'The Clerk', refund, verdict_act: i === 0 ? 'v2' : null, visit_opened: [true, undefined, 'yes'][i] }))],
    appeals: [{ appeal: 'a1', character: B, at: '2026-10-29T21:00:00+00:00', punishment: 'i1', punishment_kind: 'infraction', post_seq: 41, thread: T, verdict: 'reduced', ruled_at: '2026-10-29T21:00:04+00:00', points_delta: -1, hearer_name: 'The Clerk', refund: null, ruling_act: 'u1' },
        { appeal: 'a2', character: B, at: '2026-10-29T20:50:00+00:00', punishment: 'g1', punishment_kind: 'move', post_seq: null, thread: T, verdict: null, ruled_at: null, points_delta: null, hearer_name: null, refund: null, ruling_act: null }],
    letters: [], pound: [],
  };
  /** A backend whose `log_page` answers these sources and shares, and whose `my_face_down` knows what the player's own back waits for; every other path is refused. */
  function logHarness(sources: object = SOURCES, shares: unknown[] = SHARES, more: object = {}) {
    return harness((r) => {
      if (r.url.pathname === `${REST}/rpc/log_page`) return json({ sources, shares, acts: [], states: [], people: [], threads: [], boards: [], standings: [], turns: [], season: null, ...more });
      if (r.url.pathname === `${REST}/my_face_down`) return rows([{ play: SET, catches: 'whoops', phrase: null }]);
      return undefined;
    });
  }

  it('is the log of `logPage`: one log_page call from the cursor, and no view read for its rows', async () => {
    for (const before of [undefined, null, '2026-10-29T08:17:00.000400+00:00']) {
      const h = logHarness({ ...SOURCES, cards: [] }, SHARES, { before: S1 });
      const log = await h.api.log(before);
      expect(log.before).toBe(S1);
      expect(h.rest().map((r) => [r.url.pathname, r.body])).toEqual([[`${REST}/rpc/log_page`, { in_before: before ?? null, in_most: 200 }]]);
      expect(log).toEqual((await h.api.logPage(before ?? null)).log);
    }
  });

  it('says what the caller\'s boxes hold from the page\'s own `gives`, and nothing where a page has none', async () => {
    const gives = [
      { box: 'box-1', how: 'give', card: 'sweetie', gear: null },
      { box: 'box-2', how: 'spring', card: null, gear: 'hat' },
    ];
    expect((await logHarness(SOURCES, SHARES, { gives }).api.logPage(null)).gives).toEqual(gives);
    expect(await logHarness().api.logPage(null)).not.toHaveProperty('gives');
  });

  it('files every source of the page onto the log, each row with its fields and each share under its line', async () => {
    const h = logHarness();
    const log = await h.api.log();
    expect(log).toEqual({
      settlements: [{
        id: 9, startsAt: '2026-10-29T08:17:00+00:00', endsAt: S1, sharesKept: true,
        lines: [
          { character: B, reason: 'heel.drewHeat', amount: 20, shares: [{ act: A, quadrant: 'excitedNegative', amount: 20 }] },
          { character: B, reason: 'heel.shrugged', amount: -5, shares: [] },
        ],
      }],
      wallet: [{ settlement: 9, kind: 'settlement', change: 15, overflow: 0, floored: 0, balanceAfter: 472, ref: null, at: '2026-10-30T08:17:02.123456+00:00' }],
      crowd: [],
      /* A card with no trap keeps its `springs` (0075); a row that is not a card set face down carries none. */
      cards: [{ card: 'whoops', kind: 'played', act: C, price: 25, at: '2026-10-29T21:52:00+00:00' }, { card: 'dud', kind: 'played', act: SET, price: 0, at: '2026-10-29T18:00:00+00:00', springs: false, catches: 'whoops' },
        /* A purchase keeps whether the Boss had moved its price (0139); a pulled row keeps its pack (0139), and no other row carries either. */
        { card: 'whoops', kind: 'bought', act: null, price: 150, at: '2026-10-29T17:30:00+00:00', repriced: true },
        { card: 'dud', kind: 'pulled', act: null, price: 0, at: '2026-10-29T17:00:00+00:00', pack: PACK }],
      packs: [{ pack: PACK, kind: 'booster', price: 450, repriced: true, contents: ['dud', 'whoops'], at: '2026-10-29T17:00:00+00:00', source: 'bought', openedAt: '2026-10-29T17:00:00+00:00' }, { pack: B, kind: 'starter', price: 0, repriced: false, contents: [], at: '2026-10-29T16:00:00+00:00', source: 'welcome', openedAt: null }],
      playsOnMine: [{ play: C, post: A, at: '2026-10-29T21:16:00+00:00', reach: 'post', targetName: null, targetCharacter: B }],
      writes: [{ play: C, post: A, version: A, failed: false, opening: true, over: false, at: '2026-10-29T22:30:00+00:00' }, { play: C, post: A, version: SET, failed: true, opening: false, over: false, at: '2026-10-29T22:20:00+00:00' }],
      draws: [{ act: SET, kind: 'cut', play: C, post: A, character: B, mine: A, at: '2026-10-29T22:40:00+00:00', cells: 300 }, { act: A, kind: 'draw', play: C, post: A, character: A, mine: A, at: '2026-10-29T22:10:00+00:00', cells: 600 }],
      wallsDrawn: [{ act: SPRING, kind: 'wash', play: C, post: A, character: B, mine: B, at: '2026-10-29T22:50:00+00:00', cells: 450 }],
      saves: [{ play: C, post: A, savedAt: '2026-10-29T23:00:00+00:00' }],
      setEnds: [{ play: SET, card: 'dud', post: A, spring: null, endedAt: '2026-10-29T20:00:00+00:00', endedBy: 'taken back' }],
      caught: [{ play: C, card: 'whoops', post: A, trap: 'snare', spring: SPRING, price: 25, at: '2026-10-29T19:00:00+00:00' }],
      ended: [{ cardEnd: 'e1', play: C, card: 'whoops', at: '2026-10-29T22:00:00+00:00', side: 'onMine', reach: 'post', targetName: null, postAuthorName: 'Pipewrench', casterName: 'Spritey', character: B }],
      infractions: [{ infraction: 'i1', character: B, at: '2026-10-29T20:30:00+00:00', band: 'minor', points: 2, ruleNumber: 2, rule: 'Rule 2: No double posting', mod: 'The Clerk', post: A, postSeq: 41, thread: T, expiresAt: '2026-11-12T20:30:00+00:00', relief: 0, emptiedAt: null, cardRelief: 1, fallPlay: C }],
      bans: [{ ban: 'b1', character: B, at: '2026-10-29T20:31:00+00:00', days: 1, until: '2026-10-30T20:31:00+00:00', infraction: 'i1', rule: 'Rule 2: No double posting', thread: T, ruling: 'reduced', ownUntil: '2026-10-31T20:31:00+00:00', liftedAt: '2026-10-30T09:00:00+00:00', liftedCard: 'ultra-happy-heart' }],
      falls: [FALL],
      duels: [{ settlement: 9, startsAt: '2026-10-29T08:17:00+00:00', endsAt: '2026-10-30T08:17:00+00:00', play: C, card: 'face-off', character: B, against: A, againstName: 'Birch', own: 100, theirs: 250, ban: null, until: null, againstUntil: null }],
      groupMoves: [{ move: 'g1', character: B, at: '2026-10-29T20:32:00+00:00', thread: T, seq: 7, group: 'trialMembers', board: A, boardName: 'General', expiresAt: '2026-11-05T20:32:00+00:00', landedUntil: '2026-11-04T20:32:00+00:00', checkAt: null, demand: 'apologyAccepted', office: 'boss', endedWhy: 'met', endedBy: 'demand', endedAt: '2026-10-30T10:00:00+00:00', ruling: 'reduced', ruledAt: '2026-10-29T22:00:00+00:00', ruledUntil: '2026-11-05T20:32:00+00:00', ruledOffice: 'boss' }],
      reports: [{ report: 'r1', character: B, at: '2026-10-29T17:00:00+00:00', post: A, postSeq: 41, thread: T, verdict: 'dismissed', verdictAt: '2026-10-29T17:00:03+00:00', mod: 'The Clerk', refund: null, visitOpened: false, answer: 'v1' },
        ...(['veiled', 'visited', null] as const).map((refund, i) => ({ report: `r${i + 2}`, character: B, at: '2026-10-29T16:00:00+00:00', post: A, postSeq: 41, thread: T, verdict: 'visit' as const, verdictAt: '2026-10-29T16:00:03+00:00', mod: 'The Clerk', refund, visitOpened: i === 0 ? true : null, answer: i === 0 ? 'v2' : null }))],
      appeals: [{ appeal: 'a1', character: B, at: '2026-10-29T21:00:00+00:00', punishment: 'i1', punishmentKind: 'infraction', postSeq: 41, thread: T, verdict: 'reduced', ruledAt: '2026-10-29T21:00:04+00:00', pointsDelta: -1, hearer: 'The Clerk', refund: null, answer: 'u1' },
        { appeal: 'a2', character: B, at: '2026-10-29T20:50:00+00:00', punishment: 'g1', punishmentKind: 'move', postSeq: null, thread: T, verdict: null, ruledAt: null, pointsDelta: null, hearer: null, refund: null, answer: null }],
      cosmetics: [{ kind: 'lost', id: 'l1', act: null, at: '2026-10-29T19:30:00+00:00', character: B, outcome: null, item: null, text: null, copies: null, trophy: 'belt', name: 'The Belt', by: 'boss', byName: 'Sighbot', season: null, place: null, line: null, toName: 'Sock Puppet' }],
      ballots: [], pollCloses: [], moved: [], trades: [],
      letters: [], pound: [],
      before: null,
    });
  });

  /* #89 F2: a settlement made before its shares were kept says so, and the log says it plainly rather than "no post". */
  it('maps a ledger row\'s shares_kept: false to a settlement whose shares were not kept', async () => {
    const log = await logHarness({ ...SOURCES, ledger: [{ ...LEDGER[0], shares_kept: false }] }, []).api.log();
    expect(log.settlements.map((x) => x.sharesKept)).toEqual([false]);
  });
});

describe('reads by many ids', () => {
  const id = (n: number) => `${A.slice(0, -4)}${String(n).padStart(4, '0')}`;
  const ids = Array.from({ length: 450 }, (_, n) => id(n));
  /** The ids a request names in its one `in.(…)` filter (an Act kind list is a bounded filter, never the read's ids). */
  const askedIn = (r: Rec): string[] => {
    for (const [key, value] of r.url.searchParams) {
      if (key !== 'kind' && value.startsWith('in.(')) return value.replace(/^in\.\(|\)$/gu, '').split(',').filter(Boolean);
    }
    return [];
  };
  /** A row per id asked, carrying the id under every column a by-id read filters on. */
  const rowFor = (a: string, n: number) => ({
    ...ACT_ROW, ...THREAD_ROW, id: a, act: a, character: a, thread: a, play: a, origin_act_id: a, target_act_id: a, kind: 'card',
    name: 'Mask', joined: '2026-10-01', count: 1, views: 2, posts: 3, standing: 4, furthest_seq: 5, state: {}, saved_at: 'x',
    class: 'heel', at: `2026-10-01T10:00:${String(n % 60).padStart(2, '0')}+00:00`, via: 'reveal', was: null, since: null,
  });
  const byIdHarness = () => harness((r) => rows(askedIn(r).map((a, n) => rowFor(a, n))));

  const reads: readonly (readonly [string, readonly string[], (api: KayfaApi) => Promise<unknown>])[] = [
    ['actsById', ['acts_public'], (api) => api.actsById(ids)],
    ['effectStates', ['effect_state'], (api) => api.effectStates(ids)],
    ['characters', ['characters_public', 'character_profiles'], (api) => api.characters(ids)],
    ['spunFromMany', ['thread_list'], (api) => api.spunFromMany(ids, 20)],
    ['myReleases', ['effect_releases'], (api) => api.myReleases(ids)],
    ['characterStats', ['character_post_counts'], (api) => api.characterStats(ids)],
    ['tallies', ['reaction_tallies'], (api) => api.tallies(ids)],
    ['viewCounts', ['thread_view_counts'], (api) => api.viewCounts(ids)],
    ['standingAmounts', ['current_standings'], (api) => api.standingAmounts(ids)],
    ['classReveals', ['class_reveals'], (api) => api.classReveals(ids)],
    ['turnsAnnounced', ['turns_announced'], (api) => api.turnsAnnounced(ids)],
    ['myReactions', ['my_reactions'], (api) => api.myReactions(ids)],
    ['reading', ['reading'], (api) => api.reading(ids)],
  ];

  it('entrances calls character_entrances by rpc with chars, in chunks of distinct ids, and reads each row', async () => {
    const asked: string[][] = [];
    const h = harness((r) => {
      if (r.url.pathname !== `${REST}/rpc/character_entrances`) return undefined;
      const chars = (r.body as { chars: string[] }).chars;
      asked.push(chars);
      return json(chars.map((c, n) => ({ character: c, entrance: n % 2 === 0 ? `e-${c}` : null, entered: n % 2 === 0, returns: n === 0 ? [`r-${c}`, `s-${c}`] : n === 1 ? undefined : [], returning: n === 2 })));
    });
    expect(await h.api.entrances([])).toEqual([]);
    expect(asked).toEqual([]);
    const got = await h.api.entrances([...ids, ids[0]!]);
    expect(asked.length).toBe(5);
    expect(asked.flat().sort()).toEqual([...ids].sort());
    expect(got).toHaveLength(450);
    expect(got.find((e) => e.character === asked[0]![0])).toEqual({ character: asked[0]![0], entrance: `e-${asked[0]![0]}`, entered: true, returns: [`r-${asked[0]![0]}`, `s-${asked[0]![0]}`], returning: false });
    expect(got.find((e) => e.character === asked[0]![1])).toEqual({ character: asked[0]![1], entrance: null, entered: false, returns: [], returning: false });
    expect(got.find((e) => e.character === asked[0]![2])).toEqual({ character: asked[0]![2], entrance: `e-${asked[0]![2]}`, entered: true, returns: [], returning: true });
  });

  it('movesNow calls moves_now by rpc with acts, in chunks of distinct ids, and reads each move: its end, its keep and its progress', async () => {
    const asked: string[][] = [];
    const h = harness((r) => {
      if (r.url.pathname !== `${REST}/rpc/moves_now`) return undefined;
      const acts = (r.body as { acts: string[] }).acts;
      asked.push(acts);
      return json(acts.map((a, n) => ({
        act: a, seq: n + 1, thread: T, character: B, office: n === 0 ? 'boss' : n === 1 ? 'mod' : 'other', kind: 'renameBoard', params: { name: 'X' }, demand: n === 0 ? { kind: 'postsOnBoard', params: { count: 2 } } : null,
        landedAt: '2026-10-01T10:00:00+00:00', expiresAt: n === 0 ? '2026-10-04T10:00:00+00:00' : null,
        progress: n === 0 ? { done: 1, of: 2, met: false, checkedAt: '2026-10-01T11:00:00+00:00' } : null,
        end: n === 2 ? { act: C, why: 'expired', by: 'tick', at: '2026-10-03T10:00:00+00:00', progress: { done: 2, of: 2, met: true, checkedAt: '2026-10-03T09:00:00+00:00' } } : n === 3 ? { act: C, why: 'reversed', by: 'admin', at: '2026-10-03T10:00:00+00:00', progress: null } : null,
        keep: n === 4 ? { act: A, character: B, at: '2026-10-02T10:00:00+00:00' } : null,
      })));
    });
    expect(await h.api.movesNow([])).toEqual([]);
    expect(asked).toEqual([]);
    const got = await h.api.movesNow([...ids, ids[0]!]);
    expect(asked.length).toBe(5);
    expect(asked.flat().sort()).toEqual([...ids].sort());
    expect(got).toHaveLength(450);
    const first = asked[0]!;
    const at = (n: number) => got.find((m) => m.act === first[n])!;
    expect(at(0)).toEqual({
      act: first[0], seq: 1, thread: T, character: B, office: 'boss', kind: 'renameBoard', params: { name: 'X' }, demand: { kind: 'postsOnBoard', params: { count: 2 } },
      landedAt: '2026-10-01T10:00:00+00:00', expiresAt: '2026-10-04T10:00:00+00:00', progress: { done: 1, of: 2, met: false, checkedAt: '2026-10-01T11:00:00+00:00' }, end: null, keep: null,
    });
    expect(at(1)).toMatchObject({ office: 'mod', demand: null, expiresAt: null, progress: null });
    expect(at(2).office).toBeNull();
    expect(at(2).end).toEqual({ act: C, why: 'expired', by: 'tick', at: '2026-10-03T10:00:00+00:00', progress: { done: 2, of: 2, met: true, checkedAt: '2026-10-03T09:00:00+00:00' } });
    expect(at(3).end).toEqual({ act: C, why: 'reversed', by: 'admin', at: '2026-10-03T10:00:00+00:00', progress: null });
    expect(at(4).keep).toEqual({ act: A, character: B, at: '2026-10-02T10:00:00+00:00' });
  });

  it('movesNow reads a malformed row as it can: a non-object end or keep is null, ids are strings, an unknown end reason is kept as it came, for the band to read as an end it has no words for', async () => {
    const h = harness((r) => {
      if (r.url.pathname !== `${REST}/rpc/moves_now`) return undefined;
      return json([
        { act: A, seq: 1, thread: T, character: 7, office: 'director', kind: 'renameBoard', params: null, demand: 'x', landedAt: 5, expiresAt: 9, progress: 'x', end: 'gone', keep: [1] },
        { act: B, seq: 2, thread: T, character: null, kind: 'renameBoard', params: {}, demand: null, landedAt: '2026-10-01T10:00:00+00:00', expiresAt: null, progress: null, end: { act: 4, why: 'sulked', by: null, at: null, progress: 3 }, keep: { act: 5, character: 6, at: null } },
      ]);
    });
    const [x, y] = await h.api.movesNow([A, B]);
    expect(x).toMatchObject({ act: A, thread: T, character: null, office: null, params: {}, demand: null, landedAt: '5', expiresAt: null, progress: null, end: null, keep: null });
    expect(y!.end).toEqual({ act: '4', why: 'sulked', by: '', at: '', progress: null });
    expect(y!.keep).toEqual({ act: '5', character: '6', at: '' });
  });

  it('effectsAbove asks effects_above in chunks of characters, the thread and the board once, and joins the answer in order', async () => {
    const asked: Record<string, unknown>[] = [];
    const h = harness((r) => {
      if (r.url.pathname !== `${REST}/rpc/effects_above`) return undefined;
      const body = r.body as { characters: string[]; thread: string | null; board: string | null };
      asked.push(body);
      return json(body.characters.map((c, n) => ({ play: c, reach: 'character', target: c, ends_at: '2099-01-01T00:00:00+00:00',
        act: { ...ACT_ROW, id: c, kind: 'card', created_at: `2026-10-01T10:${String(n % 60).padStart(2, '0')}:00+00:00` } }))
        .concat(body.thread ? [{ play: 'th', reach: 'thread', target: body.thread, ends_at: '2099-01-01T00:00:00+00:00', act: { ...ACT_ROW, id: 'th', kind: 'card', created_at: '2026-10-01T09:59:00+00:00' } }] : []));
    });
    const above = await h.api.effectsAbove([...ids, ids[0]!], T, C);
    expect(asked.length).toBe(5);
    expect(asked.flatMap((a) => a['characters'] as string[]).sort()).toEqual([...ids].sort());
    expect(asked.filter((a) => a['thread'] !== null)).toHaveLength(1);
    expect(above).toHaveLength(451);
    expect(above[0]).toMatchObject({ play: 'th', reach: 'thread', target: T, endsAt: '2099-01-01T00:00:00+00:00', act: { id: 'th', kind: 'card' } });
    const times = above.map((p) => p.act.createdAt);
    expect(times).toEqual([...times].sort());
    expect(await h.api.effectsAbove([], null, null)).toEqual([]);
  });

  it('gives through the act function and maps the gift and the giver\'s balance, and reads the wall in one call and by a keyset cursor', async () => {
    const gift = { ...ACT_ROW, kind: 'donation', target_act_id: B, seq: null, payload: { amount: 25, overhead: 5, arrives: 20 }, current_payload: { amount: 25, overhead: 5, arrives: 20 }, edited_at: null };
    const h = harness((r) => {
      if (r.url.pathname === '/functions/v1/act') return json({ gift, balance: 475 });
      if (r.url.pathname === `${REST}/rpc/drive_gifts`) return json([{ drive: B, total: 25, count: 1, gifts: [{ id: A, character: B, name: 'Spritey', amount: 25, at: '2026-10-01T10:00:00+00:00' }, { id: B, character: null, amount: 10, at: '2026-10-01T09:00:00+00:00' }] }]);
      if (r.url.pathname === `${REST}/rpc/drive_gifts_page`) return json({ gifts: [{ id: A, character: B, name: 'Spritey', amount: 25, at: '2026-10-01T10:00:00+00:00' }], more: false });
      return undefined;
    });
    const given = await h.api.donate(B, B, 25);
    expect(given).toMatchObject({ ok: true, value: { balance: 475, act: { id: A, kind: 'donation', targetActId: B, seq: null } } });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/act').map((r) => asked(r.body))).toEqual([{ action: 'donate', character: B, drive: B, amount: 25 }]);
    expect(await h.api.driveGifts([B, B, 'x),y'])).toEqual([{ id: B, total: 25, count: 1, gifts: [{ id: A, character: B, name: 'Spritey', amount: 25, at: '2026-10-01T10:00:00+00:00' }, { id: B, character: null, name: null, amount: 10, at: '2026-10-01T09:00:00+00:00' }] }]);
    expect(h.to('rpc/drive_gifts')[0]?.body).toEqual({ drives: [B] });
    expect(await h.api.driveGifts([])).toEqual([]);
    expect(await harness(() => json(null)).api.driveGifts([B])).toEqual([]);
    expect(await h.api.driveGiftsPage(B, { at: '2026-10-01T10:00:00+00:00', id: A })).toEqual({ gifts: [{ id: A, character: B, name: 'Spritey', amount: 25, at: '2026-10-01T10:00:00+00:00' }], more: false });
    expect(h.to('rpc/drive_gifts_page')[0]?.body).toEqual({ drive: B, before_at: '2026-10-01T10:00:00+00:00', before_id: A });
  });

  it('tails asks post_tails for a page of posts in one call, in calls of at most 200, and maps its rows', async () => {
    const asked: string[][] = [];
    const h = harness((r) => {
      if (r.url.pathname !== `${REST}/rpc/post_tails`) return undefined;
      const body = r.body as { posts: string[] };
      asked.push(body.posts);
      return json(body.posts.slice(0, 1).flatMap((post) => [
        { post, play: A, version: post, text: ' and on', failed: false, waiting: false, created_at: '2026-11-07T12:00:00+00:00' },
        { post, play: B, version: post, text: null, failed: true, waiting: false, created_at: '2026-11-07T12:00:01+00:00' },
        { post, play: C, version: post, text: null, failed: false, waiting: true, created_at: null },
      ]));
    });
    expect(await h.api.tails([A, A, 'x),y'])).toEqual([
      { post: A, play: A, version: A, text: ' and on', failed: false, waiting: false, createdAt: '2026-11-07T12:00:00+00:00' },
      { post: A, play: B, version: A, text: null, failed: true, waiting: false, createdAt: '2026-11-07T12:00:01+00:00' },
      { post: A, play: C, version: A, text: null, failed: false, waiting: true, createdAt: null },
    ]);
    expect(asked).toEqual([[A]]);
    asked.length = 0;
    await h.api.tails(ids);
    expect(asked.map((a) => a.length)).toEqual([200, 200, 50]);
    expect(await h.api.tails([])).toEqual([]);
  });

  it('a failed post_tails read is thrown, so the page reads it again', async () => {
    const h = harness((r) => (r.url.pathname === `${REST}/rpc/post_tails` ? json({ message: 'no' }, 500) : undefined));
    await expect(h.api.tails([A])).rejects.toThrow();
  });

  it('playMoment asks play_moment once, reads its version, layers and plays above, and reads a refusal as null', async () => {
    const h = harness((r) => {
      if (r.url.pathname !== `${REST}/rpc/play_moment`) return undefined;
      if ((r.body as { play: string }).play === B) return json({ code: 'P0002', message: 'that is no play on a post', hint: 'kayfabb.refusal' }, 400);
      return json({
        version: { ...ACT_ROW, current_payload: { body: 'then' } },
        layers: [{ act: { ...ACT_ROW, id: A, kind: 'card' }, state: null, savedAt: null }, { act: { ...ACT_ROW, id: C, kind: 'card' }, state: { washed: 0.4 }, savedAt: '2026-10-01T10:00:00+00:00' }],
        above: [{ play: T, reach: 'thread', target: T, ends_at: '2099-01-01T00:00:00+00:00', act: { ...ACT_ROW, id: T, kind: 'card' } }],
        recorded: true,
        at: '2026-10-01T09:30:00+00:00',
      });
    });
    const m = await h.api.playMoment(A);
    expect(h.to('rpc/play_moment')).toHaveLength(1);
    expect(h.to('rpc/play_moment')[0]!.body).toEqual({ play: A });
    expect(m?.version.currentPayload).toEqual({ body: 'then' });
    expect(m?.layers.map((l) => [l.act.id, l.state])).toEqual([[A, null], [C, { state: { washed: 0.4 }, savedAt: '2026-10-01T10:00:00+00:00' }]]);
    expect(m?.above).toMatchObject([{ play: T, reach: 'thread', target: T, endsAt: '2099-01-01T00:00:00+00:00', act: { id: T } }]);
    expect(m?.recorded).toBe(true);
    expect(m?.at).toBe('2026-10-01T09:30:00+00:00');
    expect(await h.api.playMoment(B)).toBeNull();
    expect(await h.api.playMoment('not an id')).toBeNull();
    expect(h.to('rpc/play_moment')).toHaveLength(2);
  });

  it('rewindView asks rewind_view once, reads the play, post, point and the version shaped as a moment\'s, and reads a refusal or a null as null', async () => {
    const h = harness((r) => {
      if (r.url.pathname !== `${REST}/rpc/rewind_view`) return undefined;
      const play = (r.body as { play: string }).play;
      if (play === B) return json({ code: 'P0002', message: 'that is no rewind', hint: 'kayfabb.refusal' }, 400);
      if (play === T) return json(null);
      return json({ play: A, post: C, at: '2026-10-01T09:02:00+00:00', version: { ...ACT_ROW, id: C, current_payload: { body: 'then' }, edited_at: null, shown_edited_at: null } });
    });
    const v = await h.api.rewindView(A);
    expect(h.to('rpc/rewind_view')).toHaveLength(1);
    expect(h.to('rpc/rewind_view')[0]!.body).toEqual({ play: A });
    expect(v).toMatchObject({ play: A, post: C, at: '2026-10-01T09:02:00+00:00', version: { id: C, currentPayload: { body: 'then' }, editedAt: null, shownEditedAt: null } });
    expect(await h.api.rewindView(B)).toBeNull();
    expect(await h.api.rewindView(T)).toBeNull();
    expect(await h.api.rewindView('not an id')).toBeNull();
    expect(h.to('rpc/rewind_view')).toHaveLength(3);
  });

  it('rewindPoints asks rewind_points once and reads each moment; an id that is none asks nothing, and a failed read throws', async () => {
    const h = harness((r) => {
      if (r.url.pathname !== `${REST}/rpc/rewind_points`) return undefined;
      if ((r.body as { post: string }).post === B) return json({ code: 'XX000', message: 'broken' }, 500);
      return json([
        { act: A, at: '2026-10-01T09:02:00+00:00', kind: 'first', card: null },
        { act: C, at: '2026-10-01T09:05:00+00:00', kind: 'play', card: 'whoops' },
      ]);
    });
    expect(await h.api.rewindPoints(A)).toEqual([
      { act: A, at: '2026-10-01T09:02:00+00:00', kind: 'first', card: null },
      { act: C, at: '2026-10-01T09:05:00+00:00', kind: 'play', card: 'whoops' },
    ]);
    expect(h.to('rpc/rewind_points')[0]!.body).toEqual({ post: A });
    expect(await h.api.rewindPoints('not an id')).toEqual([]);
    expect(h.to('rpc/rewind_points')).toHaveLength(1);
    await expect(h.api.rewindPoints(B)).rejects.toThrow();
  });

  it('rewindView maps the picture as a moment of the rewind\'s own version and time, and the stand-in; a server with no picture key gives null', async () => {
    const version = { ...ACT_ROW, id: C, current_payload: { body: 'then' }, edited_at: null, shown_edited_at: null };
    const base = { play: A, post: C, at: '2026-10-01T09:02:00+00:00', version };
    const h = harness((r) => {
      if (r.url.pathname !== `${REST}/rpc/rewind_view`) return undefined;
      const play = (r.body as { play: string }).play;
      if (play === B) return json(base);
      if (play === T) return json({ ...base, picture: null, standIn: null });
      return json({ ...base, standIn: B, picture: { layers: [{ act: ACT_ROW, state: { v: 1 }, savedAt: '2026-10-01T09:01:00+00:00' }, { act: ACT_ROW, state: null, savedAt: null }] } });
    });
    const v = await h.api.rewindView(A);
    expect(v?.standIn).toBe(B);
    expect(v?.picture).toMatchObject({ version: v?.version, at: base.at, above: [], recorded: true });
    expect(v?.picture?.layers.map((l) => l.state)).toEqual([{ state: { v: 1 }, savedAt: '2026-10-01T09:01:00+00:00' }, null]);
    expect(await h.api.rewindView(B)).toMatchObject({ picture: null, standIn: null });
    expect(await h.api.rewindView(T)).toMatchObject({ picture: null, standIn: null });
  });

  it('rewindView reads a picture layer\'s past as surface_acts and drive_gifts answer, and leaves the key off where the server sends none', async () => {
    const version = { ...ACT_ROW, id: C, current_payload: { body: 'then' }, edited_at: null, shown_edited_at: null };
    const layer = (past?: unknown) => ({ act: ACT_ROW, state: null, savedAt: null, ...(past === undefined ? {} : { past }) });
    const h = harness((r) => (r.url.pathname !== `${REST}/rpc/rewind_view` ? undefined : json({ play: A, post: C, at: '2026-10-01T09:02:00+00:00', version, picture: { layers: [
      layer({ covered: 40, older: 2, acts: [{ ...ACT_ROW, id: B, kind: 'draw', share: 40, places: [{ grp: 0, place: null }] }] }),
      layer({ drive: D, total: 100, count: 1, gifts: [{ id: B, character: C, name: 'Toad', amount: 100, at: '2026-10-01T09:01:00+00:00' }] }),
      layer(),
      layer({ covered: 40, older: 2 }),
    ] } })));
    const [wall, drive, plain, unread] = (await h.api.rewindView(A))!.picture!.layers;
    expect(wall!.past).toMatchObject({ covered: 40, older: 2, acts: [{ id: B, kind: 'draw', targetActId: null, currentPayload: { body: 'hello' }, share: 40, places: [{ grp: 0, place: null }] }] });
    expect(drive!.past).toEqual({ id: D, total: 100, count: 1, gifts: [{ id: B, character: C, name: 'Toad', amount: 100, at: '2026-10-01T09:01:00+00:00' }] });
    expect(plain).not.toHaveProperty('past');
    /* As a thread's page carries a wall: its counts, its strokes not read. */
    expect(unread!.past).toEqual({ covered: 40, older: 2, acts: null });
  });

  it('spinMoment asks spin_moment once, reads what playMoment reads and its time, and reads a refusal as null', async () => {
    const h = harness((r) => {
      if (r.url.pathname !== `${REST}/rpc/spin_moment`) return undefined;
      if ((r.body as { spin: string }).spin === B) return json({ code: 'P0002', message: 'that spin names no post', hint: 'kayfabb.refusal' }, 400);
      return json({
        version: { ...ACT_ROW, current_payload: { body: 'then' } },
        layers: [{ act: { ...ACT_ROW, id: A, kind: 'card' }, state: null, savedAt: null }],
        above: [],
        recorded: true,
        at: '2026-10-01T09:30:00+00:00',
      });
    });
    const m = await h.api.spinMoment(A);
    expect(h.to('rpc/spin_moment')).toHaveLength(1);
    expect(h.to('rpc/spin_moment')[0]!.body).toEqual({ spin: A });
    expect(m?.version.currentPayload).toEqual({ body: 'then' });
    expect(m?.layers.map((l) => [l.act.id, l.state])).toEqual([[A, null]]);
    expect(m?.above).toEqual([]);
    expect(m?.recorded).toBe(true);
    expect(m?.at).toBe('2026-10-01T09:30:00+00:00');
    expect(await h.api.spinMoment(B)).toBeNull();
    expect(await h.api.spinMoment('not an id')).toBeNull();
    expect(h.to('rpc/spin_moment')).toHaveLength(2);
  });

  it('a moment answered without `at` (a server from before 0352) reads `at` as its first layer\'s time; one with `at` reads it as given', async () => {
    const moment = (extra: Record<string, unknown>) => ({
      version: { ...ACT_ROW, current_payload: { body: 'then' } },
      layers: [{ act: { ...ACT_ROW, id: A, kind: 'card', created_at: '2026-10-01T08:00:00+00:00' }, state: null, savedAt: null }],
      above: [], recorded: true, ...extra,
    });
    const h = harness((r) => (r.url.pathname === `${REST}/rpc/play_moment` ? json(moment({})) : r.url.pathname === `${REST}/rpc/spin_moment` ? json(moment({ at: '2026-10-01T09:30:00+00:00' })) : undefined));
    expect((await h.api.playMoment(A))?.at).toBe('2026-10-01T08:00:00+00:00');
    expect((await h.api.spinMoment(A))?.at).toBe('2026-10-01T09:30:00+00:00');
  });

  it('pinnedThreads asks pinned_threads once for the board, and reads each row\'s thread, play and end', async () => {
    const h = harness((r) => (r.url.pathname === `${REST}/rpc/pinned_threads` ? json([{ thread: THREAD_ROW, play: A, ends_at: '2099-01-01T00:00:00+00:00', act: { ...ACT_ROW, kind: 'card' } }]) : undefined));
    const pins = await h.api.pinnedThreads(C);
    expect(h.to('rpc/pinned_threads')).toHaveLength(1);
    expect(h.to('rpc/pinned_threads')[0]!.body).toEqual({ board: C });
    expect(pins).toEqual([{ thread: expect.objectContaining({ id: T, title: 'A title', board: C }), play: A, endsAt: '2099-01-01T00:00:00+00:00', act: expect.objectContaining({ id: A, kind: 'card' }) }]);
  });

  it.each(reads)('%s reads by id in chunks, so no request carries an address too long for a proxy, and every id is read once', async (_name, tables, call) => {
    const h = byIdHarness();
    await call(h.api);
    for (const name of tables) {
      const reqs = h.to(name);
      expect(reqs.length, name).toBe(5);
      for (const r of reqs) expect(r.url.toString().length, name).toBeLessThan(8000);
      const asked = reqs.flatMap(askedIn);
      expect(asked.length, name).toBe(450);
      expect(new Set(asked), name).toEqual(new Set(ids));
    }
  });

  /** A table of rows the harness answers as one PostgREST query would: filtered by the request's `in.(…)`, ordered by `order`, cut at `limit`. */
  const asOneQuery = (table: readonly Row[], column: string, order: (a: Row, b: Row) => number) => (r: Rec) => {
    const asked = new Set(askedIn(r));
    const limit = Number(r.url.searchParams.get('limit') ?? Infinity);
    return rows(table.filter((x) => asked.has(x[column])).sort(order).slice(0, limit));
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Row = Record<string, any>;
  const byTimeThenId = (a: Row, b: Row) => String(a['created_at']).localeCompare(String(b['created_at'])) || String(a['id']).localeCompare(String(b['id']));
  /** 250 posts' worth of rows, each post's created at a time that does not follow its id, so the earliest are spread across every chunk. */
  const scattered = (n: number) => `2026-10-01T${String(10 + ((n * 37) % 250) / 25 | 0).padStart(2, '0')}:${String((n * 37) % 25).padStart(2, '0')}:00+00:00`;
  const posts = Array.from({ length: 250 }, (_, n) => id(n));
  const threadRows = posts.map((p, n) => ({ ...THREAD_ROW, id: id(2000 + n), origin_act_id: p, created_at: scattered(n) }));

  it.each([0, 1, 7])('spunFromMany over 250 posts with limit %i answers the earliest threads across every chunk, in order, as one query would', async (limit) => {
    const h = harness(asOneQuery(threadRows, 'origin_act_id', byTimeThenId));
    const got = await h.api.spunFromMany(posts, limit);
    expect(got.map((t) => t.id)).toEqual([...threadRows].sort(byTimeThenId).slice(0, Math.max(1, limit)).map((r) => r.id));
  });

  it('classReveals orders rows with equal times across two chunks by their Act', async () => {
    const at = '2026-10-01T10:00:00+00:00';
    /* The character in the first chunk carries the later Act id, so only a merge by Act puts the second chunk's row first. */
    const table = [
      { act: id(901), character: ids[5], class: 'heel', at, via: 'reveal', thread: T },
      { act: id(900), character: ids[300], class: 'face', at, via: 'reveal', thread: T },
      { act: id(899), character: ids[6], class: 'heel', at: '2026-10-01T09:00:00+00:00', via: 'reveal', thread: T },
    ];
    const h = harness(asOneQuery(table, 'character', (a, b) => String(a['at']).localeCompare(String(b['at']))));
    expect((await h.api.classReveals(ids)).map((r) => r.act)).toEqual([id(899), id(900), id(901)]);
  });

  it('classReveals orders times written with and without fractions of a second as the server does, never as a locale would', async () => {
    /* PostgREST trims a timestamp's trailing zeros, so a whole second has no fraction; a locale's collation can sort "00.5+" before "00+". */
    const table = [
      { act: id(901), character: ids[5], class: 'heel', at: '2026-10-01T10:00:00.5+00:00', via: 'reveal', thread: T },
      { act: id(902), character: ids[300], class: 'face', at: '2026-10-01T10:00:00+00:00', via: 'reveal', thread: T },
      { act: id(900), character: ids[6], class: 'heel', at: '2026-10-01T10:00:00.25+00:00', via: 'reveal', thread: T },
    ];
    const h = harness(asOneQuery(table, 'character', (a, b) => Date.parse(String(a['at'])) - Date.parse(String(b['at']))));
    expect((await h.api.classReveals(ids)).map((r) => r.act)).toEqual([id(902), id(900), id(901)]);
  });

  it('reads each id once when the list names it twice, and characters still answers in the order asked', async () => {
    const h = byIdHarness();
    await h.api.tallies([...ids, ...ids]);
    expect(h.to('reaction_tallies').length).toBe(5);
    expect(h.to('reaction_tallies').flatMap(askedIn).length).toBe(450);
    const asked = [ids[7] as string, ids[3] as string, ids[7] as string];
    expect((await h.api.characters(asked)).map((c) => c.id)).toEqual(asked);
  });

  it.each([
    ['tallies', 'reaction_tallies', (api: KayfaApi) => api.tallies(ids)],
    ['myReleases', 'effect_releases', (api: KayfaApi) => api.myReleases(ids)],
  ] as const)('%s fails whole when one chunk fails, never answering the other chunks\' rows', async (_name, table, call) => {
    let n = 0;
    const h = harness((r) => {
      if (r.url.pathname === `${REST}/${table}` && askedIn(r).includes(ids[250] as string)) return json({ message: 'bad' }, 400);
      n += 1;
      return rows(askedIn(r).map((a, k) => rowFor(a, k)));
    });
    await expect(call(h.api)).rejects.toThrow();
    expect(n).toBeGreaterThan(0);
  });
});


describe('the moves a board shows, a staff profile and the admin queue', () => {
  const MOVE_ROW = {
    ...ACT_ROW, kind: 'move', seq: 1, character: B,
    payload: { kind: 'renameBoard', body: 'Toast now.', params: { board: C, name: 'Toast Palace', premise: 'Toast.', description: 'About toast.' }, demand: { kind: 'distinctCharactersOnBoard', params: { board: C, count: 12 } }, expires_at: '2026-11-13T12:00:00+00:00' },
  };

  it('puts the board a move renamed with its move Act, from boards_now', async () => {
    const h = harness(() => rows([{ id: C, slug: 'general', name: 'Toast Palace', description: 'About toast.', is_system: false, move_act: A }]));
    expect((await h.api.board('general'))?.moveAct).toBe(A);
  });

  it('reads every board\'s name now and its own name before any move: two small reads, boards_now and boards', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/boards_now') ? rows([{ id: C, slug: 'general', name: 'Toast Palace' }]) : rows([{ id: C, name: 'General' }])));
    expect(await h.api.boardNames()).toEqual([{ id: C, slug: 'general', name: 'Toast Palace', was: 'General' }]);
    expect(h.rest().map((r) => r.url.pathname.replace(`${REST}/`, '')).sort()).toEqual(['boards', 'boards_now']);
  });

  it('builds a move\'s notice from its Act, its tally (the top three) and move_progress, a public read', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/acts_public')) return rows([MOVE_ROW]);
      if (r.url.pathname.endsWith('/reaction_tallies')) return rows([{ kind: 'fire', count: 9 }, { kind: 'facepalm', count: 1 }, { kind: 'folded-hands', count: 3 }, { kind: 'tomato', count: 6 }]);
      if (r.url.pathname.endsWith('/rpc/move_progress')) return json({ done: 7, of: 12, met: false, checkedAt: '2026-11-01T14:05:00+00:00' });
      return json({}, 404);
    });
    const notice = await h.api.moveNotice(A);
    expect(notice).toMatchObject({ act: A, kind: 'renameBoard', body: 'Toast now.', demand: { kind: 'distinctCharactersOnBoard' }, progress: { done: 7, of: 12, met: false, checkedAt: '2026-11-01T14:05:00+00:00' }, expiresAt: '2026-11-13T12:00:00+00:00' });
    expect(notice?.reactions).toEqual([{ kind: 'fire', count: 9 }, { kind: 'tomato', count: 6 }, { kind: 'folded-hands', count: 3 }]);
    expect(h.to('rpc/move_progress')[0]?.body).toEqual({ move_act: A });
    expect(await harness(() => rows([])).api.moveNotice(A)).toBeNull();
  });

  it('asks quote_check with the draft and returns the uuids it answers, and rejects when it cannot be read', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/quote_check') ? json([A, 7, B]) : rows([])));
    expect(await h.api.quoteCheck('[quote=x]y[/quote]')).toEqual([A, B]);
    expect(h.to('rpc/quote_check')[0]?.body).toEqual({ body: '[quote=x]y[/quote]' });
    const down = harness((r) => (r.url.pathname.endsWith('/rpc/quote_check') ? json({ message: 'down' }, 400) : rows([])));
    await expect(down.api.quoteCheck('x')).rejects.toBeDefined();
  });

  it('shows a move without a count when its progress could not be read, and still shows the move', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/acts_public')) return rows([MOVE_ROW]);
      if (r.url.pathname.endsWith('/rpc/move_progress')) return json({ message: 'down' }, 400);
      return rows([]);
    });
    expect((await h.api.moveNotice(A))?.progress).toEqual({ done: 0, of: 0, met: false, checkedAt: null });
  });

  it('shows a move the tick has not counted yet with no count and no time, as the server answers it', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/move_progress')) return json({ checkedAt: null });
      if (r.url.pathname.endsWith('/acts_public')) return rows([MOVE_ROW]);
      return rows([]);
    });
    expect((await h.api.moveNotice(A))?.progress).toEqual({ done: 0, of: 0, met: false, checkedAt: null });
  });

  it('pages a staff member\'s moves by keyset: newest first by time then Act, one row more than a page to know there is an older one', async () => {
    const mk = (i: number) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, kind: 'renameBoard', params: { board: C, name: `N${i}` }, demand: null, expires_at: null, thread: T, at: `2026-10-${String(30 - (i % 28)).padStart(2, '0')}T12:00:00.123456+00:00`, ended_why: i === 1 ? 'met' : null, ended_by: i === 1 ? 'tick' : null, ended_at: i === 1 ? '2026-10-31T00:00:00+00:00' : null });
    const h = harness(() => rows(Array.from({ length: 21 }, (_, i) => mk(i + 1))));
    const page = await h.api.movesLog('director');
    expect(page.rows).toHaveLength(20);
    expect(page.older).toEqual({ at: page.rows[19]!.at, act: page.rows[19]!.act });
    expect(page.rows[0]?.end).toEqual({ why: 'met', by: 'tick', at: '2026-10-31T00:00:00+00:00' });
    expect(page.rows[1]?.end).toBeNull();
    const first = h.to('moves_log')[0]!.url.searchParams;
    expect([first.get('staff'), first.get('order'), first.get('limit'), first.get('or')]).toEqual(['eq.director', 'at.desc,id.desc', '21', null]);
    await h.api.movesLog('director', page.older);
    const next = h.to('moves_log')[1]!.url.searchParams;
    expect(next.get('or')).toBe(`(at.lt.${page.older!.at},and(at.eq.${page.older!.at},id.lt.${page.older!.act}))`);
    expect((await harness(() => rows([mk(1)])).api.movesLog('director')).older).toBeNull();
  });

  it('reads a staff member\'s latest profile from staff_profile_now, and none before it has one', async () => {
    const h = harness(() => rows([{ staff: 'director', at: '2026-10-30T12:00:00+00:00', interests: ['toast'], favorites: [B], mood: 'Hopeful', signature: 'Slice.' }]));
    expect(await h.api.staffProfile('director')).toEqual({ staff: 'director', at: '2026-10-30T12:00:00+00:00', interests: ['toast'], favorites: [B], mood: 'Hopeful', signature: 'Slice.' });
    expect(h.to('staff_profile_now')[0]?.url.searchParams.get('staff')).toBe('eq.director');
    expect(await harness(() => rows([])).api.staffProfile('bot')).toBeNull();
  });

  it('reads a staff member\'s crowd days from staff_days_crowd, drops a row it cannot read and keeps the rest in the order sent', async () => {
    const counts = { excitedPositive: 4, excitedNegative: 2, calmPositive: 1, boredNegative: 3 };
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/staff_days_crowd') ? json([
      { slot: '2026-10-30T12:00:00+00:00', counts, outcome: 'written', stance: 'doubleDown', about: { act: A, thread: T, seq: 7 }, reason: 'Boo.' },
      { slot: '2026-10-29T12:00:00+00:00', counts, outcome: 'sulking', stance: 'listen', about: null, reason: null },
      { slot: '2026-10-28T12:00:00+00:00', counts, outcome: 'written', stance: 'grumble', about: null, reason: null },
      { slot: 'not a time', counts, outcome: 'written', stance: 'listen', about: null, reason: null },
      { slot: '2026-10-27T12:00:00+00:00', counts: { excitedPositive: 2 }, outcome: 'quiet', stance: null, about: null, reason: null },
      { slot: '2026-10-26T12:00:00+00:00', counts, outcome: 'failed', stance: null, about: { act: A }, reason: null },
    ]) : json({}, 404)));
    expect(await h.api.staffCrowd('director')).toEqual([
      { slot: '2026-10-30T12:00:00.000Z', counts, outcome: 'written', stance: 'doubleDown', about: { act: A, thread: T, seq: 7 }, reason: 'Boo.' },
      { slot: '2026-10-27T12:00:00.000Z', counts: { excitedPositive: 2, excitedNegative: 0, calmPositive: 0, boredNegative: 0 }, outcome: 'quiet', stance: null, about: null, reason: null },
      { slot: '2026-10-26T12:00:00.000Z', counts, outcome: 'failed', stance: null, about: null, reason: null },
    ]);
    expect(h.to('rpc/staff_days_crowd')[0]?.body).toEqual({ of_staff: 'director' });
  });

  it('marks a character as staff from characters_public, and not otherwise', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/characters_public') ? rows([{ id: B, name: 'The Director', joined: '2026-10-01', staff: 'director', office: 'boss', group: 'personalityCores' }, { id: C, name: 'Al', joined: '2026-10-01', staff: null, office: null, group: 'members' }]) : rows([])));
    const [boss, al] = await h.api.characters([B, C]);
    expect([boss?.staff, boss?.office, al?.staff, al?.office]).toEqual(['director', 'boss', undefined, undefined]);
    expect([boss?.group, al?.group]).toEqual(['personalityCores', 'members']);
    expect(h.to('characters_public')[0]?.url.searchParams.get('select')).toBe('id,name,joined,staff,office,group,warn_points,banned_until');
  });

  it('maps a to-do with no cause to a roll-over', async () => {
    const queue = { cap: 100, waiting: [], inForce: [], ended: [], staffCards: [], more: {}, roster: [], todos: [{ handover: 8, season: 3, boss: 'the-clerk', bossName: 'The Clerk', outgoing: null, outgoingName: null, outgoingOffice: null, how: 'rotation', landedAt: '2026-11-01T00:00:00+00:00' }] };
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/admin_queue') ? json(queue) : json({}, 404)));
    const q = await h.api.adminQueue();
    expect(q.todos[0]?.cause).toBe('rollover');
  });

  it('reads the admin queue in its three groups, and holds and reverses through the admin functions', async () => {
    const queue = {
      cap: 100,
      waiting: [{ id: 4, staff: 'director', boss: 'The Director', bossPronouns: PRONOUN_PRESETS.she, kind: 'renameBoard', params: { board: C, name: 'Toast' }, demand: { kind: 'postsOnBoard', params: { board: C, count: 5 } }, why: 'Toast.', goLiveAt: '2026-10-31T14:10:00+00:00', expiresAt: '2026-11-14T00:00:00+00:00', structural: true, boardName: 'General', failedAt: '2026-10-31T14:11:00+00:00', failure: 'it did not land' }],
      inForce: [{ act: A, id: 3, staff: 'director', boss: 'The Director', bossPronouns: PRONOUN_PRESETS.she, kind: 'renameBoard', params: {}, demand: { kind: 'postsOnBoard', params: { board: C, count: 5 } }, why: 'Why.', landedAt: '2026-10-30T12:00:00+00:00', expiresAt: '2026-11-13T12:00:00+00:00', progress: { done: 2, of: 5, met: false, checkedAt: '2026-11-01T14:05:00+00:00' } }],
      ended: [{ how: 'held', by: 'admin', at: '2026-10-30T10:00:00+00:00', act: null, id: 2, staff: 'director', boss: 'The Director', bossPronouns: PRONOUN_PRESETS.they, kind: 'renameBoard', params: {}, demand: null, why: 'x', landedAt: null }, { how: 'met', by: 'tick', at: '2026-10-29T10:00:00+00:00', act: B, id: 1, staff: 'director', boss: 'The Director', kind: 'renameBoard', params: {}, demand: null, why: null, landedAt: '2026-10-28T10:00:00+00:00' }],
      staffCards: [{ play: A, card: 'whoops', cardName: 'Whoops!', staff: 'hall-monitor', persona: 'Hall Monitor', targetName: 'Ana Face', thread: B, threadTitle: 'A thread', at: '2026-11-01T10:00:00+00:00' }],
      more: { waiting: false, inForce: false, staffCards: false, ended: true },
      roster: [{ staff: 'the-clerk', name: 'The Clerk', pronouns: PRONOUN_PRESETS.he }, { staff: 7, name: 'bad' }],
      todos: [{ handover: 7, cause: 'departure', season: 3, boss: 'the-clerk', bossName: 'The Clerk', bossPronouns: PRONOUN_PRESETS.he, bossWas: 'mod', outgoing: 'director', outgoingName: 'The Director', outgoingPronouns: null, outgoingOffice: 'member', how: 'rotation', landedAt: '2026-11-01T00:00:00+00:00' }],
    };
    /* A part of a bundle says its bundle, role and the bundle's name (0329); a move that is none says null for each. */
    queue.waiting[0] = { ...queue.waiting[0]!, bundle: C, role: 'minus', bundleName: 'The Split', waitsFor: [{ id: 3, role: 'minus', kind: 'createBoard', name: 'World -1' }, 'junk'] } as (typeof queue.waiting)[0];
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/admin_queue')) return json(queue);
      if (r.url.pathname.endsWith('/rpc/dismiss_handover_todo')) return json({ handover: 7, season: 3 });
      if (r.url.pathname.endsWith('/rpc/hold_move')) return json({ id: 4, heldAt: '2026-10-31T15:00:00+00:00', heldAlso: [5, 6] });
      if (r.url.pathname.endsWith('/rpc/reverse_move')) return json({ act: A, endedBy: B, alsoEnded: [C], heldAlso: [7] });
      return json({}, 404);
    });
    const q = await h.api.adminQueue();
    expect(q.todos[0]).toMatchObject({ handover: 7, cause: 'departure', season: 3 });
    expect(await h.api.dismissHandoverTodo(7)).toEqual({ ok: true, value: { handover: 7, season: 3 } });
    expect(h.to('rpc/dismiss_handover_todo')[0]?.body).toEqual({ handover: 7 });
    expect(q.waiting[0]).toMatchObject({ id: 4, boss: 'The Director', boardName: 'General', failure: 'it did not land', failedAt: '2026-10-31T14:11:00+00:00', demand: { kind: 'postsOnBoard' } });
    expect(q.waiting[0]).toMatchObject({ bundle: C, role: 'minus', bundleName: 'The Split' });
    expect(q.waiting[0]?.waitsFor).toEqual([{ id: 3, role: 'minus', kind: 'createBoard', name: 'World -1' }]);
    expect([q.inForce[0], q.ended[0]]).toMatchObject([{ bundle: null, role: null, bundleName: null }, { bundle: null, role: null, bundleName: null }]);
    expect(q.inForce[0]?.progress).toEqual({ done: 2, of: 5, met: false, checkedAt: '2026-11-01T14:05:00+00:00' });
    expect(q.ended.map((e) => e.how)).toEqual(['held', 'met']);
    expect(q.more).toEqual({ waiting: false, inForce: false, staffCards: false, ended: true });
    expect(q.staffCards).toEqual([{ play: A, card: 'whoops', cardName: 'Whoops!', staff: 'hall-monitor', persona: 'Hall Monitor', targetName: 'Ana Face', thread: B, threadTitle: 'A thread', at: '2026-11-01T10:00:00+00:00' }]);
    expect(q.roster).toEqual([{ staff: 'the-clerk', name: 'The Clerk', pronouns: PRONOUN_PRESETS.he }]);
    // The Boss's set comes beside its name, in every group; a name no character holds (a null set) reads as the engine's it/its.
    expect([q.waiting[0]?.bossPronouns, q.inForce[0]?.bossPronouns, q.ended[0]?.bossPronouns]).toEqual([PRONOUN_PRESETS.she, PRONOUN_PRESETS.she, PRONOUN_PRESETS.they]);
    expect(q.ended[1]?.bossPronouns).toEqual(ENGINE_DEFAULT_PRONOUNS);
    expect(q.todos[0]).toMatchObject({ bossPronouns: PRONOUN_PRESETS.he, outgoingPronouns: ENGINE_DEFAULT_PRONOUNS });
    expect(q.waiting[0]?.replacedAt).toBeNull();
    expect(await h.api.holdMove(4)).toEqual({ ok: true, value: { id: 4, heldAt: '2026-10-31T15:00:00+00:00', heldAlso: [5, 6] } });
    expect(h.to('rpc/hold_move')[0]?.body).toEqual({ id: 4 });
    expect(await h.api.reverseMove(A)).toEqual({ ok: true, value: { act: A, endedBy: B, alsoEnded: [C], heldAlso: [7] } });
    expect(h.to('rpc/reverse_move')[0]?.body).toEqual({ move_act: A });
  });

  it('reads the handover: a move set aside or used up at it, who keeps a move, the roster of Bosses, and replaces a nominated Boss through the admin function', async () => {
    const mk = (i: number, why: string | null, kept: string | null) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, kind: 'renameBoard', params: {}, demand: null, expires_at: null, thread: T, at: '2026-10-30T12:00:00+00:00', ended_why: why, ended_by: why ? 'boss' : null, ended_at: why ? '2026-10-31T00:00:00+00:00' : null, kept_by: kept });
    const log = await harness(() => rows([mk(1, 'superseded', null), mk(2, 'spent', null), mk(3, null, 'the-clerk'), mk(4, 'nonsense', null)])).api.movesLog('director');
    expect(log.rows.map((r) => [r.end?.why ?? null, r.keptBy])).toEqual([['superseded', null], ['spent', null], [null, 'the-clerk'], [null, null]]);
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/replace_successor')) return json({ id: 4, boss: 'hype-man' });
      if (r.url.pathname.endsWith('/rpc/boss_roster_names')) return json([{ staff: 'hype-man', name: 'Hype Man', office: 'member', pronouns: PRONOUN_PRESETS.they }, { staff: 'the-clerk', name: 'The Clerk', office: 'waiting', pronouns: null }, { staff: 7, name: 'no key' }]);
      return json({}, 404);
    });
    expect(h.to('moves_log')).toHaveLength(0);
    /* The Boss list is the database's own roster (waiting personas included, whose names characters_public does not hold), read through the admin function. */
    expect(await h.api.bosses()).toEqual([{ staff: 'hype-man', name: 'Hype Man', pronouns: PRONOUN_PRESETS.they }, { staff: 'the-clerk', name: 'The Clerk', pronouns: ENGINE_DEFAULT_PRONOUNS }]);
    expect(h.to('characters_public')).toHaveLength(0);
    expect(h.to('rpc/boss_roster_names')).toHaveLength(1);
    /* The public names come from characters_public alone: debuted staff, by key. */
    const pub = harness((r) => (r.url.pathname.endsWith('/characters_public') ? rows([{ id: B, staff: 'the-clerk', name: 'The Clerk' }, { id: A, staff: 'hall-monitor', name: 'Hall Monitor' }, { id: C, staff: null, name: 'Al' }]) : rows([{ character: B, pronouns: PRONOUN_PRESETS.he }])));
    expect(await pub.api.staffNames()).toEqual([{ staff: 'the-clerk', name: 'The Clerk', pronouns: PRONOUN_PRESETS.he }, { staff: 'hall-monitor', name: 'Hall Monitor', pronouns: ENGINE_DEFAULT_PRONOUNS }]);
    expect(pub.to('characters_public')[0]?.url.searchParams.get('select')).toBe('id,staff,name');
    expect(pub.to('character_profiles')[0]?.url.searchParams.get('select')).toBe('character,pronouns');
    expect(pub.to('rpc/boss_roster_names')).toHaveLength(0);
    expect(await h.api.replaceSuccessor(4, 'hype-man')).toEqual({ ok: true, value: { id: 4, boss: 'hype-man' } });
    expect(h.to('rpc/replace_successor')[0]?.body).toEqual({ id: 4, boss: 'hype-man' });
    const refused = harness(() => json({ code: '55000', message: 'that nomination has already landed; reverse it instead', hint: 'kayfabb.refusal' }, 400));
    expect(await refused.api.replaceSuccessor(4, 'hype-man')).toEqual({ ok: false, error: 'that nomination has already landed; reverse it instead' });
  });

  it('reads the jobs from job_status, and the Jobs page from admin_jobs with each last run and the Vault entries, and gives a player no page', async () => {
    const row = { job: 'kayfabb-mail', schedule: '* * * * *', active: true, first_seen: '2026-11-01T10:00:00+00:00', last_ok_at: null, grace: { 'kayfabb-mail': 20, odd: 'x' } };
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/is_admin')) return json(true);
      if (r.url.pathname.endsWith('/rpc/job_status')) return json([row, { job: 'kayfabb-meet', schedule: null, active: false, first_seen: null, last_ok_at: null, grace: null }]);
      if (r.url.pathname.endsWith('/rpc/admin_jobs')) return json([{ ...row, last_status: 'succeeded', last_message: '1 row', last_start: '2026-11-02T10:00:00+00:00', url_set: true, key_set: false, found_at: null, found: null, mended: null }, { ...row, job: 'kayfabb-meet', last_status: null, last_message: null, last_start: null, url_set: true, key_set: false }, { ...row, job: 'kayfabb-log-check', last_status: 'starting', last_message: null, last_start: null, url_set: true, key_set: false, found_at: '2026-11-02T09:13:00+00:00', found: 3, mended: 2, behind: 41, behind_now: false }, { ...row, job: 'kayfabb-mail', last_status: null, last_message: null, last_start: null, url_set: true, key_set: false, behind: 35, behind_now: true }]);
      return json({}, 404);
    });
    expect(await h.api.jobStatus()).toEqual([
      { job: 'kayfabb-mail', schedule: '* * * * *', active: true, firstSeen: '2026-11-01T10:00:00+00:00', lastOkAt: null, grace: { 'kayfabb-mail': 20 } },
      { job: 'kayfabb-meet', schedule: null, active: false, firstSeen: null, lastOkAt: null, grace: null },
    ]);
    const page = await h.api.adminJobs();
    expect(page?.vault).toEqual({ functionsUrl: true, jobsKey: false });
    expect(page?.jobs[0]?.lastRun).toEqual({ status: 'succeeded', message: '1 row', at: '2026-11-02T10:00:00+00:00' });
    expect(page?.jobs[1]?.lastRun).toBeNull();
    /* A run that has not begun yet has a status and no time. */
    expect(page?.jobs[2]?.lastRun).toEqual({ status: 'starting', message: null, at: '' });
    /* No find, a server older than the columns, and a find. */
    expect(page?.jobs.map((j) => j.lastFind)).toEqual([null, null, { at: '2026-11-02T09:13:00+00:00', found: 3, mended: 2 }, null]);
    expect(page?.jobs.map((j) => j.behind)).toEqual([null, null, { nights: 41, now: false }, { nights: 35, now: true }]);
    const player = harness((r) => (r.url.pathname.endsWith('/rpc/is_admin') ? json(false) : json({}, 404)));
    expect(await player.api.adminJobs()).toBeNull();
    expect(player.to('rpc/admin_jobs')).toHaveLength(0);
  });

  it('reads the links page from admin_links, closes a flag, removes a known link, allows an address and removes one through their functions, and gives a player no page', async () => {
    const acct = (account: string, characters: string[]) => ({ account, characters });
    const body = { flags: [{ id: 5, signal: 'network', at: 't', evidence: { sign_ins: 3, days: 30 }, a: acct('x', ['Mira']), b: acct('y', []) }, { id: 4, signal: 'door', at: 't', evidence: {}, a: acct('x', []), b: null }, { id: 3, signal: 'door', at: 't', evidence: {}, opened: false, a: acct('z', []), b: null }], more: true, known: [{ a: acct('p', ['Q']), b: acct('r', []), at: 't' }], allowed: [{ id: 7, address: 'j+x@corp.example', holder: acct('x', ['Mira']), at: 't' }] };
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/is_admin')) return json(true);
      if (r.url.pathname.endsWith('/rpc/admin_links')) return json(body);
      if (['close_link_flag', 'remove_known_link', 'allow_door_address', 'remove_address_allowance'].some((f) => r.url.pathname.endsWith(`/rpc/${f}`))) return json(null);
      return json({}, 404);
    });
    expect(await h.api.linksPage()).toEqual(body);
    expect(await h.api.closeLinkFlag(5, 'known')).toEqual({ ok: true, value: null });
    expect(h.to('rpc/close_link_flag')[0]?.body).toEqual({ flag: 5, as_: 'known' });
    expect(await h.api.removeKnownLink('p', 'r')).toEqual({ ok: true, value: null });
    expect(h.to('rpc/remove_known_link')[0]?.body).toEqual({ a: 'p', b: 'r' });
    expect(await h.api.allowDoorAddress(4, 'j+x@corp.example')).toEqual({ ok: true, value: null });
    expect(h.to('rpc/allow_door_address')[0]?.body).toEqual({ flag: 4, address: 'j+x@corp.example' });
    expect(await h.api.removeAllowedAddress(7)).toEqual({ ok: true, value: null });
    expect(h.to('rpc/remove_address_allowance')[0]?.body).toEqual({ allowance: 7 });
    const refused = harness(() => json({ code: '55000', message: 'that flag is not open', hint: 'kayfabb.refusal' }, 400));
    expect(await refused.api.closeLinkFlag(5, 'dismissed')).toEqual({ ok: false, error: 'that flag is not open' });
    expect(await refused.api.allowDoorAddress(5, 'a@b.c')).toEqual({ ok: false, error: 'that flag is not open' });
    const bare = harness((r) => (r.url.pathname.endsWith('/rpc/admin_links') ? json({ flags: [], more: false, known: [] }) : json({}, 404)));
    expect((await bare.api.linksPage())?.allowed).toEqual([]);
    const player = harness((r) => (r.url.pathname.endsWith('/rpc/admin_links') ? json(null) : json({}, 404)));
    expect(await player.api.linksPage()).toBeNull();
    expect(player.to('rpc/is_admin')).toHaveLength(0);
  });

  it('asks whether an admin address is set with the one rpc admin_address_set, and gives null for a caller who is not an admin', async () => {
    const set = harness((r) => (r.url.pathname.endsWith('/rpc/admin_address_set') ? json(true) : json({}, 404)));
    expect(await set.api.adminAddressSet()).toBe(true);
    expect(set.to('rpc/admin_address_set')).toHaveLength(1);
    expect(set.to('rpc/admin_reports')).toHaveLength(0);
    expect(set.to('rpc/admin_failed_mail')).toHaveLength(0);
    const unset = harness((r) => (r.url.pathname.endsWith('/rpc/admin_address_set') ? json(false) : json({}, 404)));
    expect(await unset.api.adminAddressSet()).toBe(false);
    const player = harness((r) => (r.url.pathname.endsWith('/rpc/admin_address_set') ? json(null) : json({}, 404)));
    expect(await player.api.adminAddressSet()).toBeNull();
  });

  it('reads the reports screen from admin_reports and admin_failed_mail, sends a decision as decide_report and an approval as decide, and gives a player no page', async () => {
    const A = '00000000-0000-4000-8000-00000000000a';
    const B = '00000000-0000-4000-8000-00000000000b';
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/is_admin')) return json(true);
      if (r.url.pathname.endsWith('/rpc/admin_reports')) {
        return json({
          reports: [{ id: 3, versionAct: A, post: A, thread: B, section: 'hate', note: null, at: '2026-11-01T10:00:00+00:00', author: B, words: 'Words.', past: [{ outcome: 'nudge', until: null, at: '2026-10-30T10:00:00+00:00', note: 'Easy.' }] }],
          reviews: [{ decision: 9, post: A, versionAct: B, thread: B, editedAt: '2026-11-02T10:00:00+00:00', author: null, words: 'Better.' }],
        });
      }
      if (r.url.pathname.endsWith('/rpc/admin_failed_mail')) return json({ failed: [{ id: 5, template: 'nudge', account: B, kind: 'refused', error: 'no mailbox', at: '2026-11-02T11:00:00+00:00' }], waiting: 2, addressSet: false });
      if (r.url.pathname.endsWith('/rpc/decide_report')) return json([11, 12]);
      if (r.url.pathname.endsWith('/rpc/decide')) return json(13);
      return json({}, 404);
    });
    const page = await h.api.reportsPage();
    expect(page?.reports[0]).toEqual({ id: 3, versionAct: A, post: A, thread: B, section: 'hate', note: null, at: '2026-11-01T10:00:00+00:00', author: B, words: 'Words.', past: [{ outcome: 'nudge', until: null, at: '2026-10-30T10:00:00+00:00', note: 'Easy.' }] });
    expect(page?.reviews[0]).toMatchObject({ decision: 9, versionAct: B, author: null, words: 'Better.' });
    expect(page?.failed).toEqual([{ id: 5, template: 'nudge', account: B, kind: 'refused', error: 'no mailbox', at: '2026-11-02T11:00:00+00:00' }]);
    expect([page?.waiting, page?.addressSet]).toEqual([2, false]);
    expect(await h.api.decideReport(3, [{ outcome: 'suspend', until: '2026-12-01T12:00:00.000Z', note: 'A week.' }])).toEqual({ ok: true, value: { decisions: [11, 12] } });
    expect(h.to('rpc/decide_report')[0]?.body).toEqual({ report: 3, outcomes: [{ outcome: 'suspend', until: '2026-12-01T12:00:00.000Z', note: 'A week.' }] });
    expect(await h.api.decide({ version: B }, 'approve')).toEqual({ ok: true, value: null });
    expect(h.to('rpc/decide')[0]?.body).toEqual({ account: null, version_act: B, outcome: 'approve', until: null, note: '' });
    const player = harness((r) => (r.url.pathname.endsWith('/rpc/is_admin') ? json(false) : json({}, 404)));
    expect(await player.api.reportsPage()).toBeNull();
    expect(player.to('rpc/admin_reports')).toHaveLength(0);
  });

  it('reads the page\'s cut flags, coerces a mail kind it does not know to failed, and passes decide_report\'s and decide\'s refusals through in the server\'s words', async () => {
    const B = '00000000-0000-4000-8000-00000000000b';
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/rpc/is_admin')) return json(true);
      if (r.url.pathname.endsWith('/rpc/admin_reports')) return json({ reports: [], moreReports: true, reviews: [], moreReviews: true });
      if (r.url.pathname.endsWith('/rpc/admin_failed_mail')) {
        return json({ failed: [{ id: 5, template: 'nudge', account: B, kind: 'bounced', error: 'x', at: '2026-11-02T11:00:00+00:00' }, { id: 6, template: 'nudge', account: B, kind: 'refused', error: 'y', at: '2026-11-02T11:00:00+00:00' }], moreFailed: true, waiting: 0, addressSet: true });
      }
      if (r.url.pathname.endsWith('/rpc/decide_report')) return json({ code: '23514', message: 'that report is already decided; use decide to act further', hint: 'kayfabb.refusal' }, 400);
      if (r.url.pathname.endsWith('/rpc/decide')) return json({ code: '42501', message: 'only an admin decides', hint: 'kayfabb.refusal' }, 403);
      return json({}, 404);
    });
    const page = await h.api.reportsPage();
    expect([page?.moreReports, page?.moreReviews, page?.moreFailed]).toEqual([true, true, true]);
    expect(page?.failed.map((m) => m.kind)).toEqual(['failed', 'refused']);
    expect(await h.api.decideReport(3, [{ outcome: 'none' }])).toEqual({ ok: false, error: 'that report is already decided; use decide to act further' });
    expect(await h.api.decide({ version: B }, 'approve')).toEqual({ ok: false, error: 'only an admin decides' });
    const plain = harness((r) => (r.url.pathname.endsWith('/rpc/is_admin') ? json(true) : r.url.pathname.endsWith('/rpc/admin_reports') ? json({ reports: [], reviews: [] }) : json({ failed: [], waiting: 0, addressSet: true })));
    expect(await plain.api.reportsPage()).toMatchObject({ moreReports: false, moreReviews: false, moreFailed: false });
  });

  it('passes an admin function\'s refusal through in the server\'s words, and throws a plain error when the queue cannot be read', async () => {
    const refused = harness(() => json({ code: '42501', message: 'only an admin holds a move', hint: 'kayfabb.refusal' }, 403));
    expect(await refused.api.holdMove(4)).toEqual({ ok: false, error: 'only an admin holds a move' });
    await expect(refused.api.adminQueue()).rejects.toThrow('that could not be read right now; try again');
  });
});

describe('Contact', () => {
  const LINKS = [{ label: 'Discord', href: 'https://discord.gg/x' }, { label: 'Email', href: 'mailto:a@b.c' }];

  it('reads admin_contact and leaves out a row that is not a link', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/admin_contact') ? json([...LINKS, { label: 'No href' }, { href: 'x' }, null, { label: 5, href: 'y' }]) : undefined));
    expect(await h.api.adminContact()).toEqual(LINKS);
    expect(h.to('rpc/admin_contact')).toHaveLength(1);
    const none = harness((r) => (r.url.pathname.endsWith('/rpc/admin_contact') ? json(null) : undefined));
    expect(await none.api.adminContact()).toEqual([]);
  });

  it('writes through set_admin_contact by its parameter name, and answers the links as they read', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/set_admin_contact') ? json(LINKS) : undefined));
    expect(await h.api.setAdminContact([{ label: 'Discord', href: 'https://discord.gg/x', extra: 1 } as never, LINKS[1]!])).toEqual({ ok: true, value: LINKS });
    expect(h.to('rpc/set_admin_contact')[0]?.body).toEqual({ links: LINKS });
    const refused = harness(() => json({ code: '42501', message: 'only an admin sets how to reach one', hint: 'kayfabb.refusal' }, 403));
    expect(await refused.api.setAdminContact([])).toEqual({ ok: false, error: 'only an admin sets how to reach one' });
    const lost = harness(() => new Error('network'));
    expect(await lost.api.setAdminContact([])).toMatchObject({ ok: false, uncertain: true });
  });
});

describe('Updates', () => {
  const ROW = {
    act: A, thread: T, character: B, name: 'Gabe', tagline: 'Made this. Sorry.', avatar: 'gabe', title: 'Traps bite', body: 'The trap was offended.',
    changes: [{ label: 'Trap Card', text: 'catches more.' }], at: '2026-11-02T08:00:00+00:00', seq: 2, pronouns: PRONOUN_PRESETS.he,
  };
  const UPDATE = { act: A, thread: T, character: B, name: 'Gabe', tagline: 'Made this. Sorry.', pronouns: PRONOUN_PRESETS.he, avatar: 'gabe', title: 'Traps bite', body: 'The trap was offended.', changes: [{ label: 'Trap Card', text: 'catches more.' }], at: '2026-11-02T08:00:00+00:00', seq: 2 };

  it('reads a page through updates, from a cursor, and takes what a row holds as it is', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/updates') ? json([ROW, { ...ROW, act: C, avatar: null, changes: null, tagline: null, seq: 1, pronouns: null }]) : undefined));
    expect(await h.api.updates()).toEqual([UPDATE, { ...UPDATE, act: C, avatar: null, changes: [], tagline: '', seq: 1, pronouns: ENGINE_DEFAULT_PRONOUNS }]);
    await h.api.updates('2026-11-02T08:00:00+00:00');
    expect(h.to('rpc/updates').map((r) => r.body)).toEqual([{ before: null, most: 20 }, { before: '2026-11-02T08:00:00+00:00', most: 20 }]);
  });

  it('writes through post_update by its parameter names, and answers the update as it reads it', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/post_update') ? json(ROW) : undefined));
    expect(await h.api.postUpdate('Traps bite', 'The trap was offended.', [{ label: 'Trap Card', text: 'catches more.' }])).toEqual({ ok: true, value: UPDATE });
    expect(h.to('rpc/post_update')[0]?.body).toEqual({ title: 'Traps bite', body: 'The trap was offended.', changes: [{ label: 'Trap Card', text: 'catches more.' }] });
    const refused = harness(() => json({ code: '22023', message: 'change 2 has a label and no text; give it a text, or leave the row out', hint: 'kayfabb.refusal' }, 400));
    expect(await refused.api.postUpdate('T', 'B', [])).toEqual({ ok: false, error: 'change 2 has a label and no text; give it a text, or leave the row out' });
    const lost = harness(() => new Error('network'));
    expect(await lost.api.postUpdate('T', 'B', [])).toMatchObject({ ok: false, uncertain: true });
  });

  it('knows the developer as an office of its own', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/characters_public')) return rows([{ id: B, name: 'Gabe', joined: '2026-10-01', staff: 'developer', office: 'developer' }], 1);
      return rows([], 0);
    });
    expect((await h.api.characters([B]))[0]).toMatchObject({ name: 'Gabe', staff: 'developer', office: 'developer' });
  });

  it('knows the anonymous stand-in as an office of its own', async () => {
    const h = harness((r) => {
      if (r.url.pathname.endsWith('/characters_public')) return rows([{ id: B, name: 'Anonymous', joined: '2026-10-01', staff: 'anonymous', office: 'anonymous' }], 1);
      return rows([], 0);
    });
    expect((await h.api.characters([B]))[0]).toMatchObject({ name: 'Anonymous', staff: 'anonymous', office: 'anonymous' });
  });

  it('answers a reaction to a blind post with no tally', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/act' ? json({ act: A, thread: T, tally: null }) : undefined));
    expect(await h.api.react(A, B, 'x-1f480')).toEqual({ ok: true, value: { act: A, tally: null } });
  });
});


describe('a screen in one call', () => {
  const PROFILE = { title: 'Champ', signature: 'sig', avatar_square: 'sq', avatar_portrait: null, square_frame: { x: 1, y: 2, w: 3, h: 4 }, portrait_frame: null, pip_style: 'star', pronouns: PRONOUN_PRESETS.she };
  const CHAR = { id: B, name: 'Bea', joined: '2026-10-01', staff: null, office: null };
  const BEA = { id: B, name: 'Bea', title: 'Champ', signature: 'sig', avatarSquare: `${URL_}/storage/v1/object/public/avatars/sq`, avatarPortrait: null, squareFrame: { x: 1, y: 2, w: 3, h: 4 }, portraitFrame: null, portraitTallness: null, outfit: [], trophies: [], pipStyle: 'star', pronouns: PRONOUN_PRESETS.she, joined: '2026-10-01', group: '' };
  const PRESENCE = { names: [{ id: B, name: 'Bea', staff: false }], others: 1 };
  const PLAY_ROW = { ...ACT_ROW, id: SET, kind: 'card', target_act_id: A, payload: { card: 'splat' }, current_payload: { card: 'splat' } };
  const ABOVE_ROW = { play: SPRING, reach: 'thread', target: T, ends_at: '2026-10-02T10:00:00+00:00', act: { ...ACT_ROW, id: SPRING, kind: 'card', payload: { card: 'whoops' } } };
  const BOARD_ROW = { id: C, slug: 'general', name: 'General', description: 'All', is_system: false, move_act: null };
  const BOARD = { id: C, slug: 'general', name: 'General', description: 'All', isSystem: false, moveAct: null };
  /** A harness that answers one rpc with `answer` and nothing else, and the one request it should have been sent. */
  const once = (name: string, answer: unknown) => harness((r) => (r.url.pathname.endsWith(`/rpc/${name}`) ? json(answer) : json({}, 404)));
  const only = (h: ReturnType<typeof harness>, name: string) => {
    expect(h.rest().map((r) => r.url.pathname.replace(`${REST}/`, ''))).toEqual([`rpc/${name}`]);
    return h.to(`rpc/${name}`)[0]?.body;
  };

  it('boot: sends one request and maps the document to what the separate reads answer', async () => {
    const h = once('boot', {
      settings: { postsPerPage: 7, hotReplies: 'x' }, account: A, preferences: { theme: 'dark', text_size: 125, tips: 'off' },
      characters: [{ id: B, name: 'Bea', class: 'face', class_since: '2026-10-01T00:00:00+00:00', presence_hidden: true }],
      faces: [{ ...CHAR, profile: PROFILE }], wallet: { balance: 40, cap: null }, cards: [{ card: 'splat', held: 2 }],
      boards: [{ ...BOARD_ROW, thread_count: 5, last_at: '2026-10-01T10:00:00+00:00', last_character: B, last_thread: T, last_title: 'A title' }],
      unread: 99999, nextSettlementAt: '2026-10-02T08:17:00+00:00', lastSettledAt: '2026-10-01T08:17:00+00:00', newestSettlement: '2026-09-30T08:17:00+00:00',
    });
    const boot = await h.api.boot();
    expect(only(h, 'boot') ?? {}).toEqual({});
    expect(boot.settings.postsPerPage).toBe(7);
    expect(boot.settings.hotReplies).toBe(FALLBACK.hotReplies);
    expect(boot.account).toBe(A);
    expect(boot.preferences).toMatchObject({ theme: 'dark', textSize: 125, tips: 'off' });
    expect(boot.characters[0]).toMatchObject({ id: B, name: 'Bea', class: 'face', presenceHidden: true });
    expect(boot.faces).toEqual([BEA]);
    expect(boot.wallet).toEqual({ balance: 40, cap: FALLBACK.walletCap });
    expect(boot.cards).toEqual([{ card: 'splat', held: 2 }]);
    expect(boot.boards).toEqual([{ ...BOARD, threadCount: 5, lastAt: '2026-10-01T10:00:00+00:00', lastCharacter: B, lastThread: T, lastTitle: 'A title' }]);
    expect(boot.unread).toBe(10);
    expect([boot.nextSettlementAt, boot.lastSettledAt, boot.newestSettlement]).toEqual(['2026-10-02T08:17:00+00:00', '2026-10-01T08:17:00+00:00', '2026-09-30T08:17:00+00:00']);
  });

  it('boot: carries the tilt choice as the separate read maps it, and anything but on is off', async () => {
    const on = await once('boot', { settings: {}, account: A, preferences: { theme: 'dark', tilt: 'on' }, characters: [], faces: [], wallet: null, cards: [], boards: [], unread: 0, nextSettlementAt: null, lastSettledAt: null, newestSettlement: null }).api.boot();
    expect(on.preferences.tilt).toBe('on');
    const odd = await once('boot', { settings: {}, account: A, preferences: { theme: 'dark', tilt: 'sideways' }, characters: [], faces: [], wallet: null, cards: [], boards: [], unread: 0, nextSettlementAt: null, lastSettledAt: null, newestSettlement: null }).api.boot();
    expect(odd.preferences.tilt).toBe('off');
  });

  it('boot: answers when the figure\'s window is due to close, null where the server does not know, and leaves it out where the payload does', async () => {
    const until = async (over: Record<string, unknown>) => once('boot', { settings: {}, account: A, ...over }).api.boot();
    expect((await until({ auraMultiplierUntil: '2026-10-30T08:17:00+00:00' })).auraMultiplierUntil).toBe('2026-10-30T08:17:00+00:00');
    expect((await until({ auraMultiplierUntil: null })).auraMultiplierUntil).toBeNull();
    expect(await until({})).not.toHaveProperty('auraMultiplierUntil');
  });

  it('boot: a caller with no account has none, and a refused boot throws', async () => {
    const boot = await once('boot', { settings: {}, account: null, preferences: null, characters: [], faces: [], wallet: null, cards: [], boards: [], unread: 0, nextSettlementAt: null, lastSettledAt: null, newestSettlement: null }).api.boot();
    expect(boot).toMatchObject({ account: null, characters: [], cards: [], boards: [], unread: 0, newestSettlement: null, wallet: { balance: 0, cap: FALLBACK.walletCap } });
    await expect(harness(() => json({ code: '28000', message: 'sign in', hint: 'kayfabb.refusal' }, 401)).api.boot()).rejects.toThrow();
  });

  it('index_page: sends one request and maps boards, characters and the box', async () => {
    const h = once('index_page', { boards: [{ ...BOARD_ROW, thread_count: 5, last_at: null, last_character: null, last_thread: null, last_title: null }], characters: [{ ...CHAR, profile: PROFILE }], presence: PRESENCE, unread: 3 });
    const page = await h.api.indexPage();
    expect(only(h, 'index_page') ?? {}).toEqual({});
    expect(page).toEqual({ boards: [{ ...BOARD, threadCount: 5, lastAt: null, lastCharacter: null, lastThread: null, lastTitle: null }], characters: [BEA], presence: PRESENCE, unread: 3 });
  });

  it('board_page: sends the slug, page and cards by name, and maps the document; no such board is null', async () => {
    const answer = {
      board: BOARD_ROW, total: 41, page: 2, threads: [THREAD_ROW], pins: [{ thread: THREAD_ROW, play: SET, ends_at: '2026-10-02T10:00:00+00:00', act: PLAY_ROW }], banner: [ABOVE_ROW],
      states: [{ play: SET, state: { n: 1 }, saved_at: '2026-10-01T11:00:00+00:00' }], releases: [{ play: SET }],
      tallies: [{ act: SET, kind: 'fire', count: 2 }], mine: [{ act: SET, kind: 'fire', character: B }], reading: [{ thread: T, furthest_seq: 2 }],
      views: [{ thread: T, views: 9 }], characters: [{ ...CHAR, profile: null }], presence: PRESENCE, unread: 0,
    };
    const h = once('board_page', answer);
    const page = await h.api.boardPage('general', 2, ['splat']);
    expect(only(h, 'board_page')).toEqual({ in_slug: 'general', in_page: 2, effect_cards: ['splat'] });
    expect(page).toMatchObject({ board: BOARD, total: 41, page: 2, releases: [SET], reading: { [T]: 2 }, views: { [T]: 9 }, presence: PRESENCE, unread: 0 });
    expect(page?.threads[0]).toMatchObject({ id: T, lastSeq: 2 });
    expect(page?.pins[0]).toMatchObject({ play: SET, endsAt: '2026-10-02T10:00:00+00:00', thread: { id: T }, act: { id: SET, currentPayload: { card: 'splat' } } });
    expect(page?.banner[0]).toMatchObject({ play: SPRING, reach: 'thread', target: T, act: { id: SPRING } });
    expect(page?.states).toEqual({ [SET]: { state: { n: 1 }, savedAt: '2026-10-01T11:00:00+00:00' } });
    expect(page?.tallies).toEqual({ [SET]: { fire: 2 }, [SPRING]: {} });
    expect(page?.mine).toEqual([{ act: SET, kind: 'fire', character: B }]);
    expect(page?.characters).toEqual([{ ...BEA, title: '', signature: '', avatarSquare: null, squareFrame: null, pipStyle: 'default', pronouns: ENGINE_DEFAULT_PRONOUNS }]);
    expect(await once('board_page', null).api.boardPage('nowhere', 1, [])).toBeNull();
  });

  it('board_page: maps the stickies as thread rows, and their ids are among the views; a document without them has none', async () => {
    const rest = { board: BOARD_ROW, total: 1, page: 1, threads: [THREAD_ROW], pins: [], banner: [], states: [], releases: [], tallies: [], mine: [], reading: [], characters: [], presence: PRESENCE, unread: 0 };
    const sticky = { ...THREAD_ROW, id: C, title: 'Improvement Initiative #1' };
    const page = await once('board_page', { ...rest, stickies: [sticky], views: [{ thread: C, views: 4 }, { thread: T, views: 9 }] }).api.boardPage('announcements', 1, []);
    expect(page?.stickies).toHaveLength(1);
    expect(page?.stickies[0]).toMatchObject({ id: C, title: 'Improvement Initiative #1', lastSeq: 2 });
    expect(page?.views).toEqual({ [C]: 4, [T]: 9 });
    expect((await once('board_page', { ...rest, views: [] }).api.boardPage('general', 1, []))?.stickies).toEqual([]);
  });

  it('admin_staff_pins: maps the live pins; a malformed row is dropped, a missing title or date reads empty, a non-array is none', async () => {
    const got = await once('admin_staff_pins', [{ thread: T, title: 'Initiative', pinned_at: '2026-11-20T13:00:00+00:00' }, { thread: C }, { title: 'No thread', pinned_at: 'x' }, null]).api.adminStaffPins();
    expect(got).toEqual([{ thread: T, title: 'Initiative', pinnedAt: '2026-11-20T13:00:00+00:00' }, { thread: C, title: '', pinnedAt: '' }]);
    expect(await once('admin_staff_pins', { nope: 1 }).api.adminStaffPins()).toEqual([]);
  });

  it('unpin_staff_thread: sends the thread and returns it; the server\'s refusal comes back in its own words', async () => {
    const h = once('unpin_staff_thread', { thread: T });
    expect(await h.api.unpinStaffThread(T)).toEqual({ ok: true, value: { thread: T } });
    expect(only(h, 'unpin_staff_thread')).toEqual({ in_thread: T });
    const refused = harness((r) => (r.url.pathname.endsWith('/rpc/unpin_staff_thread') ? json({ code: 'P0002', message: 'That thread has no live pin.', hint: 'kayfabb.refusal' }, 404) : json({}, 404)));
    expect(await refused.api.unpinStaffThread(T)).toEqual({ ok: false, error: 'That thread has no live pin.' });
  });

  it('board_page: maps the stubs of moved threads, and a closed board\'s merge or fallback; an open board is not closed', async () => {
    const rest = { board: BOARD_ROW, total: 0, page: 1, threads: [], pins: [], banner: [], states: [], releases: [], tallies: [], mine: [], reading: [], views: [], characters: [], presence: PRESENCE, unread: 0 };
    const open = await once('board_page', { ...rest, closed: false, mergedInto: null, fallback: null, stubs: [{ id: T, title: 'Best bread', moved_to: C, moved_to_slug: 'off-topic', moved_to_name: 'Off Topic', moved_at: '2026-10-01T10:00:00+00:00' }] }).api.boardPage('general', 1, []);
    expect(open?.closed).toBeNull();
    expect(open?.stubs).toEqual([{ thread: T, title: 'Best bread', movedTo: { id: C, slug: 'off-topic', name: 'Off Topic' }, movedAt: '2026-10-01T10:00:00+00:00' }]);
    const merged = await once('board_page', { ...rest, closed: true, mergedInto: { id: C, slug: 'general', name: 'General' }, goesTo: { id: B, slug: 'open', name: 'Open' }, fallback: null, stubs: [], presence: null }).api.boardPage('minus', 1, []);
    expect(merged?.closed).toEqual({ mergedInto: { id: C, slug: 'general', name: 'General' }, fallback: null, goesTo: { id: B, slug: 'open', name: 'Open' } });
    expect(merged?.threads).toEqual([]);
    const made = await once('board_page', { ...rest, closed: true, mergedInto: null, fallback: { id: C, slug: 'general', name: 'General' }, stubs: [], presence: null }).api.boardPage('short', 1, []);
    expect(made?.closed).toEqual({ mergedInto: null, fallback: { id: C, slug: 'general', name: 'General' }, goesTo: null });
    /* A page from before the stubs (no keys) is an open board with none. */
    const older = await once('board_page', rest).api.boardPage('general', 1, []);
    expect(older?.closed).toBeNull();
    expect(older?.stubs).toEqual([]);
  });

  it('move_thread_names: sends the thread and move of each item, and maps the titles and the boards left by key; a bad id is not sent', async () => {
    const h = once('move_thread_names', [{ key: A, title: 'Best bread', left: C }, { key: T, title: 'Waiting', left: null }]);
    const got = await h.api.moveThreadNames([{ thread: T, act: A }, { thread: T, act: null }, { thread: 'nope', act: null }]);
    expect(only(h, 'move_thread_names')).toEqual({ items: [{ thread: T, act: A }, { thread: T, act: null }] });
    expect(got).toEqual({ [A]: { title: 'Best bread', left: C }, [T]: { title: 'Waiting', left: null } });
  });

  it('move_slots: sends the Act of a landed move and the slot of a waiting one, and maps each by key; a bad id is not sent', async () => {
    const h = once('move_slots', [{ key: A, card: 'whoops', pack: null, was: 100, price: 50 }, { key: T, card: null, pack: 'booster', was: null, price: null }]);
    const got = await h.api.moveSlots([{ act: A, slot: 'nope' }, { act: null, slot: T }, { act: 'nope', slot: T }, { act: null, slot: 'nope' }]);
    expect(only(h, 'move_slots')).toStrictEqual({ items: [{ act: A }, { slot: T }] });
    expect(got).toEqual({ [A]: { card: 'whoops', pack: null, was: 100, price: 50 }, [T]: { card: null, pack: 'booster', was: null, price: null } });
  });

  it('move_slots: at most 50 go, and no call is made when nothing is left', async () => {
    const h = once('move_slots', []);
    await h.api.moveSlots(Array.from({ length: 51 }, () => ({ act: A, slot: T })));
    expect((only(h, 'move_slots') as { items: unknown[] }).items).toHaveLength(50);
    const none = once('move_slots', []);
    expect(await none.api.moveSlots([{ act: null, slot: 'nope' }])).toEqual({});
    expect(none.rest()).toHaveLength(0);
  });

  it('search_posts and search_threads: send the filters by their column names and the cursor as given, and map the page to camelCase', async () => {
    const hit = { act: A, thread: T, title: 'Mario Kart', board: C, board_slug: 'general', board_name: 'General', seq: 3, page: 2, character: B, name: 'Bea', created_at: '2026-10-01T10:00:00+00:00', snippet: 'a <<banana>> day', cards: ['splat', 7] };
    const query = { q: 'banana', author: B, board: C, fromAt: '2026-10-01T00:00:00Z', toAt: '2026-10-02T00:00:00Z', titlesOnly: true, sort: 'newest', perPage: 10 } as const;
    const cursor = { rank: 0.5, at: '2026-10-01T09:00:00+00:00', act: C };
    const h = once('search_posts', { count: 1001, more: true, pooled: true, results: [hit], next: { rank: 0.25, at: '2026-10-01T08:00:00+00:00', act: A } });
    const page = await h.api.searchPosts(query, cursor);
    expect(only(h, 'search_posts')).toEqual({ q: 'banana', author: B, board: C, from_at: '2026-10-01T00:00:00Z', to_at: '2026-10-02T00:00:00Z', titles_only: true, sort: 'newest', after: cursor, per_page: 10 });
    expect(page).toEqual({
      count: 1001, more: true, pooled: true, next: { rank: 0.25, at: '2026-10-01T08:00:00+00:00', act: A },
      results: [{ act: A, thread: T, title: 'Mario Kart', board: C, boardSlug: 'general', boardName: 'General', seq: 3, page: 2, character: B, face: null, name: 'Bea', createdAt: '2026-10-01T10:00:00+00:00', snippet: 'a <<banana>> day', cards: ['splat'] }],
    });
    const bare = once('search_posts', { count: 0, more: false, pooled: false, results: [], next: null });
    const none = await bare.api.searchPosts({ ...query, q: '', author: null, board: null, fromAt: null, toAt: null, titlesOnly: false, sort: null, perPage: null });
    expect(only(bare, 'search_posts')).toEqual({ q: '', author: null, board: null, from_at: null, to_at: null, titles_only: false, sort: null, after: null, per_page: null });
    expect(none).toEqual({ count: 0, more: false, pooled: false, results: [], next: null });
    const threads = once('search_threads', { count: 1, more: false, pooled: false, results: [{ ...hit, matches: 100, matches_more: true }, { ...hit, matches: '100+' }, { ...hit, matches: 4 }], next: { at: '2026-10-01T08:00:00+00:00', act: A } });
    const t = await threads.api.searchThreads(query);
    expect(only(threads, 'search_threads')).toMatchObject({ q: 'banana', after: null });
    expect(t.results.map((r) => [r.matches, r.matchesMore])).toEqual([[100, true], [100, true], [4, false]]);
    expect(t.next).toEqual({ rank: null, at: '2026-10-01T08:00:00+00:00', act: A });
  });

  it('search_posts: a cursor with no rank (a newest or oldest page) is sent without the key, which search_cursor_ok refuses as null', async () => {
    const h = once('search_posts', { count: 0, more: false, pooled: false, results: [], next: null });
    await h.api.searchPosts({ q: 'x', author: null, board: null, fromAt: null, toAt: null, titlesOnly: false, sort: 'newest', perPage: null }, { rank: null, at: '2026-10-01T08:00:00+00:00', act: A });
    expect((only(h, 'search_posts') as { after: unknown }).after).toEqual({ at: '2026-10-01T08:00:00+00:00', act: A });
  });

  it('search_posts: a read the server refuses is thrown in the server\'s words, apart from one that never reached it', async () => {
    const q = { q: '', author: null, board: null, fromAt: null, toAt: null, titlesOnly: false, sort: null, perPage: 99 } as const;
    const refused = harness((r) => (r.url.pathname.endsWith('/rpc/search_posts') ? json({ message: 'a page holds 1 to 50 results', hint: 'kayfabb.refusal', code: '22023' }, 400) : json({}, 404)));
    await expect(refused.api.searchPosts(q)).rejects.toThrow('a page holds 1 to 50 results');
    const down = harness((r) => (r.url.pathname.endsWith('/rpc/search_posts') ? json({ message: 'upstream' }, 503) : json({}, 404)));
    await expect(down.api.searchPosts(q)).rejects.toThrow('could not be read right now');
  });

  it('search_suggest: sends the prefix and options by name, and maps the three groups', async () => {
    const answer = {
      threads: [{ id: T, title: 'Mario Kart', board: C, board_name: 'General' }], characters: [{ id: B, name: 'Bea' }], boards: [{ id: C, slug: 'general', name: 'General' }],
    };
    const h = once('search_suggest', answer);
    expect(await h.api.suggest('mar', { kinds: ['threads', 'boards'], board: C, excludeSystem: true, most: 3 })).toEqual({
      threads: [{ id: T, title: 'Mario Kart', board: C, boardName: 'General' }], characters: [{ id: B, name: 'Bea' }], boards: [{ id: C, slug: 'general', name: 'General' }],
    });
    expect(only(h, 'search_suggest')).toEqual({ prefix: 'mar', kinds: ['threads', 'boards'], board: C, exclude_system: true, most: 3 });
    const bare = once('search_suggest', { threads: [], characters: [], boards: [] });
    await bare.api.suggest('');
    expect(only(bare, 'search_suggest')).toEqual({ prefix: '', kinds: null, board: null, exclude_system: false, most: null });
  });

  it('thread_page: reads moves off the answer as moves_now rows, and an answer without them (an older database) reads as none', async () => {
    const base = { summary: THREAD_ROW, page: 1, acts: [ACT_ROW], people: [] };
    const move = { act: A, seq: 2, thread: T, character: B, office: 'boss', kind: 'renameBoard', params: {}, demand: null, landedAt: '2026-10-01T10:00:00+00:00', expiresAt: null, progress: null, end: null, keep: null };
    const page = await once('thread_page', { ...base, moves: [move] }).api.threadPage(T, { page: 1 }, 20, []);
    expect(page?.moves).toEqual([{ ...move, office: 'boss' }]);
    expect((await once('thread_page', base).api.threadPage(T, { page: 1 }, 20, []))?.moves).toEqual([]);
  });

  it('thread_page: sends the thread, page or seq and per page by name, and maps the document', async () => {
    const answer = {
      summary: THREAD_ROW, page: 3, acts: [ACT_ROW], plays: [PLAY_ROW], above: [ABOVE_ROW], faces: [{ play: SET, card: 'splat' }], veiled: [{ post: A, character: B, play: SET, ends_at: '2026-10-04T10:00:00+00:00' }],
      states: [{ play: SET, state: { n: 1 }, saved_at: '2026-10-01T11:00:00+00:00' }], releases: [SET], tallies: [{ act: A, kind: 'fire', count: 1 }],
      mine: [{ act: A, kind: 'fire', character: B }], spun: [{ ...THREAD_ROW, id: C }], reading: 2, counts: [{ post: A, card: 'splat', all: 2, took: 2 }, { post: A, card: null, all: 1, took: 1 }], board: BOARD_ROW, following: true, presence: PRESENCE, unread: 4,
      people: [{ character: CHAR, profile: PROFILE, posts: 12, standing: 340, reveals: [{ act: A, character: B, class: 'face', at: '2026-10-01T10:00:00+00:00', via: 'act', thread: T }], turns: [{ act: C, character: B, at: '2026-10-02T10:00:00+00:00', was: null }], entrance: A, entered: true, returns: [B, C], returning: true }],
    };
    const h = once('thread_page', answer);
    const page = await h.api.threadPage(T, { page: null, seq: 41 }, 20, ['splat']);
    expect(only(h, 'thread_page')).toEqual({ in_thread: T, in_page: null, in_seq: 41, per_page: 20, effect_cards: ['splat'] });
    expect(page?.thread).toMatchObject({ id: T, lastSeq: 2 });
    expect(page?.page).toBe(3);
    expect(page?.acts).toEqual([ACT]);
    expect(page?.acts[0]?.currentPayload).toEqual({ body: 'hello' });
    expect(page?.people).toEqual([{
      character: BEA, posts: 12, standing: 340,
      reveals: [{ act: A, character: B, class: 'face', at: '2026-10-01T10:00:00+00:00', via: 'act', thread: T }], turns: [{ act: C, character: B, at: '2026-10-02T10:00:00+00:00', was: null }], placements: [], entrance: A, entered: true, returns: [B, C], returning: true,
    }]);
    /* A person with a null entrance has entered by a reveal; a document without the fields (an older server) has not entered. */
    const pageOf = async (person: Record<string, unknown>) => (await once('thread_page', { ...answer, people: [{ ...answer.people[0]!, ...person }] }).api.threadPage(T, { page: 1 }, 20, []))?.people[0];
    expect(await pageOf({ entrance: null, entered: true })).toMatchObject({ entrance: null, entered: true });
    expect(await pageOf({ entrance: undefined, entered: undefined })).toMatchObject({ entrance: null, entered: false });
    expect(await pageOf({ returns: undefined, returning: undefined })).toMatchObject({ returns: [], returning: false });
    /* A person's locked_until (0402) is carried while it is ahead and left out once it has passed. */
    const lockedPeople = async (until: string) => (await once('thread_page', { ...answer, people: [{ ...answer.people[0]!, character: { ...CHAR, locked_until: until } }] }).api.threadPage(T, { page: 1 }, 20, []))?.people[0]?.character;
    const ahead = new Date(Date.now() + 3_600_000).toISOString();
    expect((await lockedPeople(ahead))?.lockedUntil).toBe(ahead);
    expect((await lockedPeople(new Date(Date.now() - 3_600_000).toISOString()))?.lockedUntil).toBeUndefined();
    expect(page?.plays[0]).toMatchObject({ id: SET, targetActId: A });
    expect(page?.counts).toEqual([{ post: A, card: 'splat', all: 2, took: 2 }, { post: A, card: null, all: 1, took: 1 }]);
    expect(page?.above[0]).toMatchObject({ play: SPRING, target: T });
    expect(page?.faces).toEqual({ [SET]: 'splat' });
    expect(page?.veiled).toEqual([{ post: A, character: B, play: SET, endsAt: '2026-10-04T10:00:00+00:00' }]);
    expect(page?.states).toEqual({ [SET]: { state: { n: 1 }, savedAt: '2026-10-01T11:00:00+00:00' } });
    expect(page?.releases).toEqual([SET]);
    /* The falls a filing has spent (0361): a document from before them reads none, and one that names a play reads it. */
    expect(page?.spent).toEqual([]);
    expect((await once('thread_page', { ...answer, spent: [SET, 7] }).api.threadPage(T, { page: 1 }, 20, []))?.spent).toEqual([SET]);
    expect(page?.tallies).toEqual({ [A]: { fire: 1 }, [SET]: {}, [SPRING]: {} });
    expect(page?.mine).toEqual([{ act: A, kind: 'fire', character: B }]);
    expect(page?.spun[0]).toMatchObject({ id: C });
    expect(page).toMatchObject({ reading: { [T]: 2 }, board: BOARD, following: true, presence: PRESENCE, unread: 4 });
    /* A document from before the three keys reads them as none. */
    expect(page).toMatchObject({ under: [], cut: [], kept: [] });
    const second = once('thread_page', { ...answer, reading: null, board: null });
    await second.api.threadPage(T, { page: 2 }, 20, []);
    expect(only(second, 'thread_page')).toEqual({ in_thread: T, in_page: 2, in_seq: null, per_page: 20, effect_cards: [] });
    expect(await once('thread_page', { ...answer, reading: null, board: null }).api.threadPage(T, { page: 1 }, 20, [])).toMatchObject({ reading: {}, board: null });
    expect(await once('thread_page', null).api.threadPage(T, { page: 1 }, 20, [])).toBeNull();
    /* No page size is sent as null, which the function reads as the instance's own setting; an address that is no id is no thread, and no request. */
    const third = once('thread_page', answer);
    await third.api.threadPage(T, { page: 1 }, null, []);
    expect(only(third, 'thread_page')).toMatchObject({ per_page: null });
    expect(await once('thread_page', answer).api.threadPage('not-an-id', { page: 1 }, null, [])).toBeNull();
  });

  it('post_plays: sends the posts by name, maps the plays and the counts, carries a set\'s `ends_at` and a play\'s `untaken` onto the Act, and the end of a play beside it', async () => {
    const END = '2026-11-20T00:00:00+00:00';
    const answer = {
      plays: [{ ...ACT_ROW, id: A, kind: 'set', target_act_id: B, ends_at: END }, { ...ACT_ROW, id: C, kind: 'card', target_act_id: B, ends_at: null, untaken: true }, { ...ACT_ROW, id: D, kind: 'card_end', target_act_id: C, seq: null }],
      counts: [{ post: B, card: 'whoops', all: 3, took: 2 }, { post: B, card: null, all: 1, took: 1 }],
    };
    const h = once('post_plays', answer);
    const read = await h.api.postPlays([B, B]);
    expect(only(h, 'post_plays')).toEqual({ posts: [B] });
    expect(read.plays.map((p) => [p.id, p.kind, p.targetActId, p.endsAt, p.untaken])).toEqual([[A, 'set', B, END, undefined], [C, 'card', B, undefined, true], [D, 'card_end', C, undefined, undefined]]);
    expect(read.plays.slice(1)).toSatisfy((rest: readonly object[]) => rest.every((p) => !('endsAt' in p)));
    expect(read.counts).toEqual([{ post: B, card: 'whoops', all: 3, took: 2 }, { post: B, card: null, all: 1, took: 1 }]);
    /* A document that is no object reads as nothing, and no post, or no id, asks nothing. */
    expect(await once('post_plays', null).api.postPlays([B])).toEqual({ plays: [], counts: [] });
    const none = once('post_plays', answer);
    expect(await none.api.postPlays([])).toEqual({ plays: [], counts: [] });
    expect(await none.api.postPlays(['x),y'])).toEqual({ plays: [], counts: [] });
    expect(none.to('rpc/post_plays')).toHaveLength(0);
  });

  it('post_plays: 450 posts are read in three calls of 200, 200 and 50, run together, and their plays are merged by date and id and their counts joined', async () => {
    const pid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const posts = Array.from({ length: 450 }, (_, n) => pid(n + 1));
    /* A time that does not follow the post's number, so only a merge across the calls puts the plays in the server's order. */
    const at = (n: number) => `2026-10-01T10:${String(59 - (n % 60)).padStart(2, '0')}:00+00:00`;
    const playOf = (p: string) => ({ ...ACT_ROW, id: pid(10_000 + Number(p.slice(-12))), kind: 'card', seq: null, target_act_id: p, created_at: at(Number(p.slice(-12))) });
    const byDate = (a: { created_at: string; id: string }, b: { created_at: string; id: string }) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
    const h = harness((r) => {
      if (!r.url.pathname.endsWith('/rpc/post_plays')) return json({}, 404);
      const asked = (r.body as { posts: string[] }).posts;
      return json({ plays: asked.map(playOf).sort(byDate), counts: asked.map((p) => ({ post: p, card: 'whoops', all: 1, took: 1 })) });
    });
    const read = await h.api.postPlays([...posts, posts[0]!, 'x),y']);
    const calls = h.to('rpc/post_plays').map((q) => (q.body as { posts: string[] }).posts);
    expect(calls.map((c) => c.length)).toEqual([200, 200, 50]);
    expect(calls.flat()).toEqual(posts);
    expect(read.plays).toHaveLength(450);
    expect(read.plays.map((a) => a.id)).toEqual(posts.map(playOf).sort(byDate).map((x) => x.id));
    expect(read.counts.map((c) => c.post)).toEqual(posts);
    /* One call that fails fails the whole read: the other calls' plays are never answered as all there is. */
    let n = 0;
    const failing = harness((r) => (r.url.pathname.endsWith('/rpc/post_plays') && (n += 1) === 2 ? json({ message: 'bad' }, 400) : json({ plays: [], counts: [] })));
    await expect(failing.api.postPlays(posts)).rejects.toThrow();
  });

  it('kind_plays: sends the post, card, cursor and size by name, maps its page (tallies as a record), and a null card asks for the backs', async () => {
    const answer = {
      plays: [{ ...ACT_ROW, id: A, kind: 'card', target_act_id: B, seq: null }, { ...ACT_ROW, id: D, kind: 'card_end', target_act_id: A, seq: null }],
      tallies: [{ act: A, kind: 'fire', count: 2 }], mine: [{ act: A, kind: 'fire', character: B }], spun: [{ ...THREAD_ROW, id: C, origin_act_id: A }],
      cast: [{ character: CHAR, profile: PROFILE }], next: { at: '2026-10-01T09:00:00+00:00', id: A },
    };
    const h = once('kind_plays', answer);
    const page = await h.api.kindPlays(B, 'whoops', { at: '2026-10-01T11:00:00+00:00', id: C }, 20);
    expect(only(h, 'kind_plays')).toEqual({ post: B, card: 'whoops', before_at: '2026-10-01T11:00:00+00:00', before_id: C, size: 20 });
    expect(page.plays.map((a) => [a.id, a.kind, a.targetActId])).toEqual([[A, 'card', B], [D, 'card_end', A]]);
    expect(page.tallies).toEqual({ [A]: { fire: 2 }, [D]: {} });
    expect(page.mine).toEqual([{ act: A, kind: 'fire', character: B }]);
    expect(page.spun.map((t) => [t.id, t.originActId])).toEqual([[C, A]]);
    expect(page.cast).toEqual([BEA]);
    expect(page.next).toEqual({ at: '2026-10-01T09:00:00+00:00', id: A });
    const backs = once('kind_plays', { ...answer, next: null });
    const last = await backs.api.kindPlays(B, null, null, 3);
    expect(only(backs, 'kind_plays')).toEqual({ post: B, card: null, before_at: null, before_id: null, size: 3 });
    expect(last.next).toBeNull();
    expect(await once('kind_plays', null).api.kindPlays(B, 'whoops', null, 20)).toEqual({ plays: [], tallies: {}, mine: [], spun: [], cast: [], next: null });
    expect(await once('kind_plays', answer).api.kindPlays('x),y', 'whoops', null, 20)).toMatchObject({ plays: [], next: null });
  });

  it('thread_page: maps the origin a spun thread\'s page carries (its Act, plays, moment, place and cast), asks the tallies of the origin and its plays, and a page without the key has none', async () => {
    const ORIGIN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const PLAY1 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const END1 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const DOC = { summary: THREAD_ROW, page: 1, acts: [ACT_ROW], plays: [], above: [], people: [], tallies: [{ act: ORIGIN, kind: 'fire', count: 2 }, { act: PLAY1, kind: 'tea', count: 1 }] };
    const origin = {
      act: { ...ACT_ROW, id: ORIGIN, kind: 'post', thread: C, seq: 5, payload: { body: 'the origin' }, current_payload: { body: 'the origin' } },
      plays: [{ ...PLAY_ROW, id: PLAY1, target_act_id: ORIGIN }, { ...ACT_ROW, id: END1, kind: 'card_end', target_act_id: PLAY1, seq: null, payload: { why: 'reversed' } }],
      counts: [{ post: ORIGIN, card: 'whoops', all: 3, took: 2 }, { post: ORIGIN, card: null, all: 1, took: 1 }],
      moment: {
        version: { ...ACT_ROW, id: ORIGIN, current_payload: { body: 'then' } },
        layers: [{ act: { ...ACT_ROW, id: PLAY1, kind: 'card' }, state: { washed: 0.4 }, savedAt: '2026-10-01T10:00:00+00:00' }],
        above: [ABOVE_ROW], recorded: true, at: '2026-10-01T09:30:00+00:00',
      },
      at: { thread: C, seq: 5 },
      cast: [{ character: CHAR, profile: PROFILE }],
    };
    const page = await once('thread_page', { ...DOC, origin }).api.threadPage(T, { page: 1 }, 20, []);
    expect(page?.origin?.act).toMatchObject({ id: ORIGIN, kind: 'post', thread: C, seq: 5, currentPayload: { body: 'the origin' } });
    expect(page?.origin?.plays.map((a) => [a.id, a.kind, a.targetActId])).toEqual([[PLAY1, 'card', ORIGIN], [END1, 'card_end', PLAY1]]);
    expect(page?.origin?.counts).toEqual([{ post: ORIGIN, card: 'whoops', all: 3, took: 2 }, { post: ORIGIN, card: null, all: 1, took: 1 }]);
    expect(page?.origin).not.toHaveProperty('more');
    /* The moment is what playMoment reads of the same document. */
    expect(page?.origin?.moment?.version.currentPayload).toEqual({ body: 'then' });
    expect(page?.origin?.moment?.layers.map((l) => [l.act.id, l.state])).toEqual([[PLAY1, { state: { washed: 0.4 }, savedAt: '2026-10-01T10:00:00+00:00' }]]);
    expect(page?.origin?.moment?.above).toMatchObject([{ play: SPRING, reach: 'thread', target: T }]);
    expect(page?.origin?.moment).toMatchObject({ recorded: true, at: '2026-10-01T09:30:00+00:00' });
    expect(page?.origin?.at).toEqual({ thread: C, seq: 5 });
    expect(page?.origin?.cast).toEqual([BEA]);
    /* The tallies are asked for the origin's Act and its plays (not the ends'). */
    expect(page?.tallies).toEqual({ [A]: {}, [ORIGIN]: { fire: 2 }, [PLAY1]: { tea: 1 } });
    /* An origin with no moment and no place, and one the instance no longer holds. */
    const bare = await once('thread_page', { ...DOC, origin: { act: null, plays: [], moment: null, at: null, cast: [] } }).api.threadPage(T, { page: 1 }, 20, []);
    expect(bare?.origin).toEqual({ act: null, plays: [], counts: [], moment: null, at: null, cast: [], polls: [], voters: [], votersMore: [], myBallots: [] });
    /* A moment without `at` reads its first layer's time, as playMoment's does. */
    const old = await once('thread_page', { ...DOC, origin: { ...origin, moment: { ...origin.moment, at: undefined } } }).api.threadPage(T, { page: 1 }, 20, []);
    expect(old?.origin?.moment?.at).toBe(ACT.createdAt);
    /* A document without the key (another page, a thread that was not spun) has no origin. */
    expect((await once('thread_page', DOC).api.threadPage(T, { page: 2 }, 20, []))?.origin).toBeNull();
  });

  it('thread_page: maps who passed over the page\'s posts and the origin\'s, and a page without the keys (an older database) has none', async () => {
    const DOC = { summary: THREAD_ROW, page: 1, acts: [ACT_ROW], plays: [], above: [], people: [], tallies: [] };
    const row = { act: SET, post: A, by: B, at: '2026-10-01T09:00:00+00:00' };
    const origin = { act: null, plays: [], moment: null, at: null, cast: [] };
    const page = await once('thread_page', { ...DOC, seen: [row], origin: { ...origin, seen: [row] } }).api.threadPage(T, { page: 1 }, 20, []);
    expect(page?.seen).toEqual([row]);
    expect(page?.origin?.seen).toEqual([row]);
    const old = await once('thread_page', { ...DOC, origin }).api.threadPage(T, { page: 1 }, 20, []);
    expect(old).not.toHaveProperty('seen');
    expect(old?.origin).not.toHaveProperty('seen');
  });

  it('thread_page: maps the poll parts of the page and of the origin, and a page without them has none', async () => {
    const poll = { post: A, act: { ...ACT_ROW, id: B, kind: 'poll', seq: null, payload: { question: 'Which?' } }, counts: [2, 1], voters: 3, ends_at: '2026-10-02T09:00:00+00:00', closed: false, close: null };
    const DOC = { summary: THREAD_ROW, page: 1, acts: [ACT_ROW], plays: [], above: [], people: [], tallies: [] };
    const doc = {
      ...DOC, polls: [poll], voters: [{ poll: B, act: C, character: B, picks: [0], at: '2026-10-01T09:00:00+00:00' }], votersMore: [B],
      voterCast: [{ character: { id: B, name: 'Bea', joined: '2026-10-01', staff: null, office: null }, profile: {} }], myBallots: [{ act: C, poll: B, character: B, picks: [], at: '2026-10-01T09:00:00+00:00' }],
    };
    const page = await once('thread_page', doc).api.threadPage(T, { page: 1 }, 20, []);
    expect(page?.polls).toMatchObject([{ post: A, counts: [2, 1], voters: 3, endsAt: '2026-10-02T09:00:00+00:00', closed: false, close: null, act: { id: B, kind: 'poll' } }]);
    expect(page?.voters).toEqual([{ poll: B, act: C, character: B, picks: [0], at: '2026-10-01T09:00:00+00:00' }]);
    expect(page?.votersMore).toEqual([B]);
    expect(page?.voterCast.map((c) => c.id)).toEqual([B]);
    expect(page?.myBallots).toEqual([{ act: C, poll: B, character: B, picks: [], at: '2026-10-01T09:00:00+00:00' }]);
    const plain = await once('thread_page', DOC).api.threadPage(T, { page: 1 }, 20, []);
    expect([plain?.polls, plain?.voters, plain?.votersMore, plain?.voterCast, plain?.myBallots]).toEqual([[], [], [], [], []]);
    const spun = await once('thread_page', { ...DOC, origin: { act: null, plays: [], more: false, moment: null, at: null, cast: [], polls: [poll], voters: [], votersMore: [], myBallots: [] } }).api.threadPage(T, { page: 1 }, 20, []);
    expect(spun?.origin?.polls).toHaveLength(1);
  });

  it('thread_page passes `rewinds` through as rewind_view gave them, empty when the document has none', async () => {
    const DOC = { summary: THREAD_ROW, page: 1, acts: [ACT_ROW], plays: [], above: [], people: [], tallies: [] };
    const rewinds = [{ play: B, post: A, at: '2026-10-01T09:02:00+00:00', version: { ...ACT_ROW, id: A, current_payload: { body: 'then' }, edited_at: '2026-10-01T09:05:00+00:00', shown_edited_at: '2026-10-01T09:05:00+00:00' } }];
    const page = await once('thread_page', { ...DOC, rewinds }).api.threadPage(T, { page: 1 }, 20, []);
    expect(page?.rewinds).toMatchObject([{ play: B, post: A, at: '2026-10-01T09:02:00+00:00', version: { id: A, currentPayload: { body: 'then' }, editedAt: '2026-10-01T09:05:00+00:00', shownEditedAt: '2026-10-01T09:05:00+00:00' } }]);
    expect((await once('thread_page', DOC).api.threadPage(T, { page: 1 }, 20, []))?.rewinds).toEqual([]);
    expect((await once('thread_page', { ...DOC, rewinds: null }).api.threadPage(T, { page: 1 }, 20, []))?.rewinds).toEqual([]);
  });

  it('thread_page maps `boardCards` to Acts, asks their tallies, and reads none where the document has none (0438)', async () => {
    const DOC = { summary: THREAD_ROW, page: 1, acts: [ACT_ROW], plays: [], above: [], people: [], tallies: [] };
    const card = { ...ACT_ROW, id: B, kind: 'card', seq: null, target_act_id: null, payload: { card: 'quake', reach: 'board', board: A, targetName: 'Help' }, current_payload: { card: 'quake', reach: 'board', board: A, targetName: 'Help' } };
    const page = await once('thread_page', { ...DOC, boardCards: [card] }).api.threadPage(T, { page: 1 }, 20, []);
    expect(page?.boardCards).toMatchObject([{ id: B, kind: 'card', targetActId: null, payload: { card: 'quake', reach: 'board', targetName: 'Help' } }]);
    expect((await once('thread_page', DOC).api.threadPage(T, { page: 1 }, 20, []))?.boardCards).toEqual([]);
  });

  it('thread_page: maps `under`, `cut` and `kept`, and asks the tallies of the nested replies and the kept plays too', async () => {
    const REPLY = '99999999-9999-4999-8999-999999999999';
    const KEPT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const answer = {
      summary: THREAD_ROW, page: 1, acts: [ACT_ROW], plays: [], above: [], people: [], tallies: [{ act: REPLY, kind: 'fire', count: 2 }, { act: KEPT, kind: 'tea', count: 1 }],
      under: [{ parent: A, play: SET, act: { ...ACT_ROW, id: REPLY, seq: 46, payload: { body: 'Excuse me.' }, current_payload: { body: 'Excuse me.' } } }],
      cut: [{ seq: 46, parent_seq: 3 }],
      kept: [{ ...ABOVE_ROW, play: KEPT, act: { ...ACT_ROW, id: KEPT, kind: 'card', seq: null } }],
    };
    const page = await once('thread_page', answer).api.threadPage(T, { page: 1 }, 20, []);
    expect(page?.under).toEqual([{ parent: A, play: SET, act: { ...ACT, id: REPLY, seq: 46, payload: { body: 'Excuse me.' }, currentPayload: { body: 'Excuse me.' } } }]);
    expect(page?.cut).toEqual([{ seq: 46, parentSeq: 3 }]);
    expect(page?.kept).toHaveLength(1);
    expect(page?.kept[0]).toMatchObject({ play: KEPT, target: T, act: { id: KEPT, kind: 'card' } });
    expect(page?.tallies).toEqual({ [A]: {}, [REPLY]: { fire: 2 }, [KEPT]: { tea: 1 } });
  });

  it('profile_page: sends the character and maps the document; no such character is null', async () => {
    const answer = {
      character: CHAR, profile: PROFILE, counts: { character: B, posts: 4, spins: 1, cards: 2 }, standing: { standing: 300, place: 2, of: 40 }, settled_at: '2026-10-01T08:17:00+00:00',
      season: { id: 3, number: 2, starts_at: '2026-10-01T00:00:00+00:00', ends_at: null, turns_thread: null, reveal_act: null },
      reveals: [{ act: A, character: B, class: 'face', at: '2026-10-01T10:00:00+00:00', via: 'debut', thread: T }], turns: [], acts: [ACT_ROW], targets: [PLAY_ROW], seasons: [{ season: 2, place: 3, standing: 410, at: '2026-10-28T12:00:00+00:00' }, { season: 1, place: 1, standing: 985, at: '2026-09-28T12:00:00+00:00' }, { place: 'x' }], unread: 1,
    };
    const h = once('profile_page', answer);
    const page = await h.api.profilePage(B);
    expect(only(h, 'profile_page')).toEqual({ in_character: B });
    expect(page).toMatchObject({
      character: BEA, counts: { posts: 4, spins: 1, cards: 2 }, standing: { standing: 300, place: 2, of: 40 }, settledAt: '2026-10-01T08:17:00+00:00',
      season: { id: 3, number: 2, endsAt: null }, turns: [], unread: 1,
      seasons: [{ season: 2, place: 3, standing: 410, at: '2026-10-28T12:00:00+00:00' }, { season: 1, place: 1, standing: 985, at: '2026-09-28T12:00:00+00:00' }],
    });
    expect(page?.reveals[0]).toMatchObject({ class: 'face', via: 'debut' });
    expect(page?.acts[0]?.currentPayload).toEqual({ body: 'hello' });
    expect(page?.targets[0]?.id).toBe(SET);
    expect(await once('profile_page', null).api.profilePage(B)).toBeNull();
  });

  it('profile_page: the last active time is read, and none is null', async () => {
    const doc = { character: CHAR, profile: null };
    expect((await once('profile_page', { ...doc, last_active: '2026-10-02T08:00:00+00:00' }).api.profilePage(B))?.lastActive).toBe('2026-10-02T08:00:00+00:00');
    expect((await once('profile_page', { ...doc, last_active: null }).api.profilePage(B))?.lastActive).toBeNull();
  });

  it('members_page: sends the order and the page, and maps the rows', async () => {
    const h = once('members_page', { sort: 'posts', page: 2, total: 61, rows: [
      { id: A, name: 'Bea', staff: null, office: null, group: 'regulars', joined: '2026-10-01', posts: 12, last_active: '2026-10-02T08:00:00+00:00', in_pound: false },
      { id: B, name: 'The Director', staff: 'director', office: 'boss', group: 'staff', joined: '2026-09-01', posts: 0, last_active: null, in_pound: true },
    ] });
    const page = await h.api.membersPage('posts', 2);
    expect(only(h, 'members_page')).toEqual({ in_sort: 'posts', in_page: 2 });
    expect(page).toStrictEqual({ sort: 'posts', page: 2, total: 61, rows: [
      { id: A, name: 'Bea', group: 'regulars', joined: '2026-10-01', posts: 12, lastActive: '2026-10-02T08:00:00+00:00', inPound: false },
      { id: B, name: 'The Director', staff: 'director', office: 'boss', group: 'staff', joined: '2026-09-01', posts: 0, lastActive: null, inPound: true },
    ] });
  });

  it('members_page: a persona with no office has none, a joined order is kept, and an answer that is no document is a failed read', async () => {
    const page = await once('members_page', { sort: 'joined', page: 1, total: 1, rows: [{ id: A, name: 'Dev', staff: 'developer', office: null, group: null, joined: '2026-09-01', posts: 0 }] }).api.membersPage('joined', 1);
    expect(page.sort).toBe('joined');
    expect(page.rows[0]).toStrictEqual({ id: A, name: 'Dev', staff: 'developer', group: '', joined: '2026-09-01', posts: 0, lastActive: null, inPound: false });
    expect((await once('members_page', { total: 0 }).api.membersPage('x', 1))).toStrictEqual({ sort: 'name', page: 1, total: 0, rows: [] });
    await expect(once('members_page', null).api.membersPage('name', 1)).rejects.toMatchObject({ name: 'ReadFailure', kind: 'server' });
  });

  it('record_page: sends the character, kind and page, and works out where the window starts', async () => {
    const answer = {
      kind: 'all', page: 2, character: CHAR, profile: null, counts: null,
      reveals: [{ act: A, character: B, class: 'face', at: '2026-10-01T10:00:00+00:00', via: 'act', thread: T }], turns: [{ act: C, character: B, at: '2026-10-02T10:00:00+00:00', was: 'heel' }],
      seasons: [{ season: 1, place: 4, standing: -20, at: '2026-09-28T12:00:00+00:00' }], acts: [ACT_ROW], targets: [], unread: 0,
    };
    const h = once('record_page', answer);
    const page = await h.api.recordPage(B, 'all', 2);
    expect(only(h, 'record_page')).toEqual({ in_character: B, in_kind: 'all', in_page: 2 });
    expect(page).toMatchObject({ kind: 'all', page: 2, windowFrom: 17, counts: { posts: 0, spins: 0, cards: 0 }, targets: [], seasons: [{ season: 1, place: 4, standing: -20, at: '2026-09-28T12:00:00+00:00' }], unread: 0 });
    expect(page?.turns).toEqual([{ act: C, character: B, at: '2026-10-02T10:00:00+00:00', was: 'heel' }]);
    expect(page?.acts[0]?.currentPayload).toEqual({ body: 'hello' });
    const posts = await once('record_page', { ...answer, kind: 'post' }).api.recordPage(B, 'post', 2);
    expect(posts).toMatchObject({ kind: 'post', page: 2, windowFrom: 20 });
    expect(await once('record_page', null).api.recordPage(B, 'all', 1)).toBeNull();
  });

  it('record_page and profile_page: titles and the thread kind come through; an answer without them reads as {} and 0', async () => {
    const base = { kind: 'thread', page: 2, character: CHAR, profile: null, counts: { posts: 4, spins: 1, cards: 2, threads: 3 }, reveals: [], turns: [], seasons: [], acts: [ACT_ROW], targets: [], unread: 0 };
    const page = await once('record_page', { ...base, titles: { [T]: 'Warp pipes' } }).api.recordPage(B, 'thread', 2);
    expect(page).toMatchObject({ kind: 'thread', windowFrom: 20, counts: { threads: 3 }, titles: { [T]: 'Warp pipes' } });
    const old = await once('record_page', { ...base, counts: { posts: 4, spins: 1, cards: 2 } }).api.recordPage(B, 'thread', 2);
    expect(old?.titles).toEqual({});
    expect(old?.counts.threads).toBe(0);
    const profile = { character: CHAR, profile: PROFILE, counts: { posts: 4 }, season: null, reveals: [], turns: [], acts: [], targets: [], seasons: [], unread: 0 };
    expect((await once('profile_page', { ...profile, titles: { [T]: 'Warp pipes' } }).api.profilePage(B))?.titles).toEqual({ [T]: 'Warp pipes' });
    const bare = await once('profile_page', profile).api.profilePage(B);
    expect(bare?.titles).toEqual({});
    expect(bare?.counts.threads).toBe(0);
  });

  const SEASON_ROW = { id: 3, number: 2, starts_at: '2026-10-01T00:00:00+00:00', ends_at: null, turns_thread: null, reveal_act: null };
  const REVEAL_ROW = { act: A, character: B, class: 'face', at: '2026-10-01T10:00:00+00:00', via: 'act', thread: T };
  const TURN_ROW = { act: C, character: B, at: '2026-10-02T10:00:00+00:00', was: null };
  const FINISHED_ROW = { number: 1, starts_at: '2026-07-01T00:00:00+00:00', ends_at: '2026-09-30T00:00:00+00:00', results_at: '2026-09-30T12:00:00+00:00', characters: 12 };

  it('my_characters_page: sends no argument and maps characters, faces, counts, standings, reveals and Turns', async () => {
    const mine = { id: B, name: 'Bea', class: 'face', class_since: '2026-10-01T00:00:00+00:00', debuted_at: '2026-10-01T00:00:00+00:00', presence_hidden: false };
    const answer = {
      characters: [
        { ...mine, face: { ...CHAR, profile: PROFILE }, counts: { character: B, posts: 4, spins: 1, cards: 2 }, standing: 340, reveals: [REVEAL_ROW], turns: [TURN_ROW] },
        { ...mine, id: C, name: 'Zed', face: { ...CHAR, id: C, name: 'Zed', profile: null }, counts: null, standing: null,
          reveals: [{ ...REVEAL_ROW, act: SET, character: C, at: '2026-09-30T10:00:00+00:00' }], turns: [{ ...TURN_ROW, act: SPRING, character: C, at: '2026-10-01T10:00:00+00:00' }] },
      ],
      nextSettlementAt: '2026-10-31T08:17:00+00:00',
    };
    const h = once('my_characters_page', answer);
    const page = await h.api.myCharactersPage();
    expect(only(h, 'my_characters_page') ?? {}).toEqual({});
    expect(page.characters.map((c) => [c.id, c.name, c.class])).toEqual([[B, 'Bea', 'face'], [C, 'Zed', 'face']]);
    expect(page.faces.map((f) => f.name)).toEqual(['Bea', 'Zed']);
    expect(page.counts).toEqual({ [B]: { posts: 4, threads: 0, spins: 1, cards: 2 }, [C]: { posts: 0, threads: 0, spins: 0, cards: 0 } });
    expect(page.standings).toEqual({ [B]: 340, [C]: 0 });
    /* Both lists are one list in time order across the characters, whichever is named first. */
    expect(page.reveals.map((r) => [r.act, r.character])).toEqual([[SET, C], [A, B]]);
    expect(page.turns.map((t) => [t.act, t.character])).toEqual([[SPRING, C], [C, B]]);
    expect(page.nextSettlementAt).toBe('2026-10-31T08:17:00+00:00');
  });

  it('season_page: sends the tab, season, character and page by name, and maps each tab\'s document; no such season is null', async () => {
    const news = once('season_page', { season: SEASON_ROW, news: [{ kind: 'tally', act: A, thread: T, seq: 3, at: '2026-10-02T10:00:00+00:00', season: 2, name: null, quote: null, count: 2, detail: { debuts: [{ character: B, name: 'Bea', class: null, was: null }] } }] });
    const a = await news.api.seasonPage('news', null, null, null);
    expect(only(news, 'season_page')).toEqual({ in_tab: 'news', in_season: null, in_character: null, in_page: null });
    expect(a).toMatchObject({ tab: 'news', season: { number: 2 }, news: [{ kind: 'tally', act: A, debuts: [{ character: B, name: 'Bea' }] }] });
    const live = once('season_page', { season: SEASON_ROW, finished: [FINISHED_ROW], page: 2, standings: [{ character: B, name: 'Bea', standing: 300, place: 51 }], size: 61, reveals: [REVEAL_ROW], turns: [TURN_ROW] });
    const b = await live.api.seasonPage(null, null, null, 2);
    expect(only(live, 'season_page')).toEqual({ in_tab: null, in_season: null, in_character: null, in_page: 2 });
    expect(b).toEqual({
      tab: 'standings', season: expect.objectContaining({ id: 3, number: 2 }), page: 2, size: 61, standings: [{ character: B, name: 'Bea', standing: 300, place: 51, face: null }],
      finished: [{ number: 1, startsAt: FINISHED_ROW.starts_at, endsAt: FINISHED_ROW.ends_at, resultsAt: FINISHED_ROW.results_at, characters: 12 }],
      reveals: [expect.objectContaining({ class: 'face' })], turns: [expect.objectContaining({ act: C })], placements: [],
    });
    const done = once('season_page', { season: SEASON_ROW, finished: [FINISHED_ROW], page: 1, place: 4, results: [{ character: B, name: 'Bea', place: 5, standing: 900, shown: [] }] });
    const c = await done.api.seasonPage(null, 1, B, null);
    expect(only(done, 'season_page')).toEqual({ in_tab: null, in_season: 1, in_character: B, in_page: null });
    expect(c).toMatchObject({ tab: 'results', page: 1, place: 4, results: [{ character: B, name: 'Bea', place: 5, standing: 900, shown: [] }] });
    expect(c).not.toHaveProperty('standings');
    const unplaced = once('season_page', { season: SEASON_ROW, finished: [FINISHED_ROW], page: 1, place: null, results: [] });
    expect(await unplaced.api.seasonPage(null, 1, A, null)).toMatchObject({ tab: 'results', place: null, results: [] });
    expect(await once('season_page', null).api.seasonPage(null, 9, null, null)).toBeNull();
  });

  it('alerts_page: sends the cursor and maps the rows, the Acts, the people, the openings and the reading', async () => {
    const answer = {
      alerts: [{ kind: 'quote', sub: null, act: A, character: B, at: '2026-10-02T10:00:00+00:00', thread: T, name: 'Bea', title: null, count: null }, { kind: 'from-the-future', at: '2026-10-02T09:00:00+00:00' }],
      seenAt: '2026-10-01T00:00:00+00:00', openedAt: '2026-09-01T00:00:00+00:00', acts: [ACT_ROW], people: [{ ...CHAR, profile: PROFILE }], openings: [{ ...ACT_ROW, id: C, seq: 1 }], reading: [{ thread: T, furthest_seq: 2 }],
      boards: [{ id: A, name: 'Hobbies' }, { id: 7, name: 'bad' }], threads: [{ id: T, title: 'Moved' }, { id: 5, title: 'bad' }],
    };
    const h = once('alerts_page', answer);
    const page = await h.api.alertsPage('2026-10-03T00:00:00+00:00');
    expect(only(h, 'alerts_page')).toEqual({ in_before: '2026-10-03T00:00:00+00:00' });
    expect(page.alerts.map((x) => [x.kind, x.act, x.name])).toEqual([['quote', A, 'Bea']]);
    expect(page).toMatchObject({ seenAt: '2026-10-01T00:00:00+00:00', openedAt: '2026-09-01T00:00:00+00:00', people: [BEA], reading: { [T]: 2 }, boards: [{ id: A, name: 'Hobbies' }], threads: [{ id: T, title: 'Moved' }] });
    expect(page.acts).toEqual([ACT]);
    expect(page.openings[0]).toMatchObject({ id: C, seq: 1 });
    const first = once('alerts_page', { ...answer, seenAt: null, openedAt: null });
    expect(await first.api.alertsPage(null)).toMatchObject({ seenAt: null, openedAt: null, boards: [{ id: A, name: 'Hobbies' }] });
    expect(await once('alerts_page', { ...answer, boards: undefined, threads: undefined }).api.alertsPage(null)).toMatchObject({ boards: [], threads: [] });
    expect(only(first, 'alerts_page')).toEqual({ in_before: null });
  });

  it('updates_page: sends the Update, cursor and handover season by name, and maps the Updates, the open one\'s tallies and the queue', async () => {
    const update = { act: A, thread: T, character: B, name: 'Gabe', tagline: 'Dev', avatar: null, title: 'Patch', body: 'Fixed.', changes: [{ label: 'Fix', text: 'It works' }], at: '2026-10-02T10:00:00+00:00', seq: 4 };
    const answer = { updates: [update], tallies: [{ act: A, kind: 'fire', count: 2 }], mine: [{ act: A, kind: 'fire', character: B }], queue: { cap: 100, waiting: [], inForce: [], ended: [], staffCards: [], more: {}, roster: [], todos: [] } };
    const h = once('updates_page', answer);
    const page = await h.api.updatesPage(null, '2026-10-03T00:00:00+00:00', 3);
    expect(only(h, 'updates_page')).toEqual({ in_update: null, in_before: '2026-10-03T00:00:00+00:00', in_handover_season: 3 });
    expect(page.updates).toEqual([expect.objectContaining({ act: A, title: 'Patch', changes: [{ label: 'Fix', text: 'It works' }], seq: 4 })]);
    expect(page.tallies).toEqual({ [A]: { fire: 2 } });
    expect(page.mine).toEqual([{ act: A, kind: 'fire', character: B }]);
    expect(page.queue).toMatchObject({ cap: 100, waiting: [], roster: [] });
    const plain = once('updates_page', { updates: [], tallies: [], mine: [] });
    const bare = await plain.api.updatesPage(C, null, null);
    expect(only(plain, 'updates_page')).toEqual({ in_update: C, in_before: null, in_handover_season: null });
    expect(bare).toEqual({ updates: [], tallies: {}, mine: [] });
    expect('queue' in bare).toBe(false);
  });

  it('queue_page: sends no argument and maps the queue, the board names, the Bosses and the contact; a caller who is no admin gets null', async () => {
    const answer = {
      queue: { cap: 100, waiting: [], inForce: [], ended: [], staffCards: [], more: { waiting: true }, roster: [{ staff: 'the-clerk', name: 'The Clerk' }], todos: [] },
      boardNames: [{ id: C, slug: 'general', name: 'Toast', was: 'General' }], bosses: [{ staff: 'director', name: 'The Director' }, { staff: 7 }], contact: [{ label: 'Discord', href: 'https://d.example' }, { label: 4 }],
    };
    const h = once('queue_page', answer);
    const page = await h.api.queuePage();
    expect(only(h, 'queue_page') ?? {}).toEqual({});
    expect(page).toMatchObject({
      queue: { cap: 100, more: { waiting: true, inForce: false }, roster: [{ staff: 'the-clerk', name: 'The Clerk' }] },
      boardNames: [{ id: C, slug: 'general', name: 'Toast', was: 'General' }], bosses: [{ staff: 'director', name: 'The Director' }], contact: [{ label: 'Discord', href: 'https://d.example' }],
    });
    expect(await once('queue_page', null).api.queuePage()).toBeNull();
  });

  describe('log_page', () => {
    const SRC = (over: Record<string, unknown[]> = {}) => ({
      ledger: [], wallet: [], cards: [], playsOnMine: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], falls: [], groupMoves: [], reports: [], appeals: [], ...over,
    });
    const LEDGER_ROW = { settlement: 9, starts_at: '2026-10-29T08:17:00+00:00', ends_at: '2026-10-30T08:17:00+00:00', character: B, reason: 'heel.drewHeat', amount: 20, shares_kept: true, params: { n: 2 } };
    const doc = (sources: unknown, rest: Record<string, unknown> = {}) => ({
      sources, shares: [], acts: [], states: [], people: [], threads: [], boards: [], standings: [], turns: [], season: null, ...rest,
    });

    it('reads a play\'s ban with its duel and no infraction, a bar ban with no duel key, and the duels source; an older payload without either still reads', async () => {
      const bar = { ban: 'b1', character: B, at: '2026-10-29T20:31:00+00:00', days: 1, until: '2026-10-30T20:31:00+00:00', infraction: 'i1', rule: 'Rule 2', thread: T, ruling: null, own_until: '2026-10-30T20:31:00+00:00' };
      const played = { ...bar, ban: 'b2', infraction: null, rule: null, play: C, card: 'face-off', against: A, against_name: 'Birch', own_amount: -40, against_amount: 250 };
      const duel = { settlement: 9, starts_at: '2026-10-29T08:17:00+00:00', ends_at: '2026-10-30T08:17:00+00:00', play: C, card: 'face-off', character: B, against: A, against_name: 'Birch', amount: -40, against_amount: 250, ban: 'b2', ban_until: '2026-11-02T08:17:00+00:00', against_ban_until: null };
      const won = { ...duel, settlement: 8, amount: 250, against_amount: -40, ban: null, ban_until: null, against_ban_until: '2026-11-02T08:17:00+00:00' };
      const page = await once('log_page', doc(SRC({ bans: [{ ...bar, play: null, card: null, against: null, against_name: null, own_amount: null, against_amount: null }, played], duels: [duel, won] }))).api.logPage(null);
      expect(page.log.bans[0]).toMatchObject({ infraction: 'i1', rule: 'Rule 2' });
      expect(page.log.bans[0]).not.toHaveProperty('duel');
      expect(page.log.bans[1]).toMatchObject({ infraction: null, rule: null, duel: { play: C, card: 'face-off', against: A, againstName: 'Birch', own: -40, theirs: 250 } });
      expect(page.log.duels).toEqual([
        { settlement: 9, startsAt: duel.starts_at, endsAt: duel.ends_at, play: C, card: 'face-off', character: B, against: A, againstName: 'Birch', own: -40, theirs: 250, ban: 'b2', until: duel.ban_until, againstUntil: null },
        { settlement: 8, startsAt: duel.starts_at, endsAt: duel.ends_at, play: C, card: 'face-off', character: B, against: A, againstName: 'Birch', own: 250, theirs: -40, ban: null, until: null, againstUntil: won.against_ban_until },
      ]);
      const older = await once('log_page', doc(SRC({ ledger: [LEDGER_ROW], bans: [bar] }))).api.logPage(null);
      expect(older.log.duels).toBeUndefined();
      expect(older.log.bans[0]).not.toHaveProperty('duel');
    });

    it('maps log_page\'s top-level seen (its place without the kind), and an older payload without it has none', async () => {
      const row = { act: A, post: C, character: B, by: SET, byName: 'Mod Bot', at: '2026-10-30T09:00:00+00:00', place: { kind: 'post', thread: T, title: 'Best kart?', seq: 12 } };
      const page = await once('log_page', doc(SRC(), { seen: [row] })).api.logPage(null);
      expect(page.log.seen).toEqual([{ ...row, place: { thread: T, title: 'Best kart?', seq: 12 } }]);
      expect((await once('log_page', doc(SRC())).api.logPage(null)).log).not.toHaveProperty('seen');
    });

    it('maps log_page\'s heldSince, and an older payload without it has none', async () => {
      const page = await once('log_page', doc(SRC(), { heldSince: [{ character: B, at: '2026-10-30T09:00:00+00:00' }] })).api.logPage(null);
      expect(page.heldSince).toEqual([{ character: B, at: '2026-10-30T09:00:00+00:00' }]);
      expect(await once('log_page', doc(SRC())).api.logPage(null)).not.toHaveProperty('heldSince');
    });

    it('maps log_page\'s ballots and pollCloses (options, changed, place, a withdrawal\'s empty picks), and an older payload without them reads as none', async () => {
      const place = { kind: 'post', thread: T, title: 'Best kart?', seq: 12 };
      const ballot = { act: A, poll: C, character: B, picks: [1], at: '2026-10-30T09:00:00+00:00', question: 'Best part?', secret: true, options: ['Wheel', 'Pipe Frame'], changed: true, place };
      const close = { act: SET, poll: C, character: B, at: '2026-10-30T10:00:00+00:00', question: 'Best part?', place };
      const page = await once('log_page', doc(SRC({ ledger: [LEDGER_ROW], ballots: [ballot, { ...ballot, act: C, picks: [], changed: false, secret: false }], pollCloses: [close] }))).api.logPage(null);
      expect(page.log.ballots).toEqual([
        { act: A, poll: C, character: B, picks: [1], at: ballot.at, question: 'Best part?', secret: true, options: ['Wheel', 'Pipe Frame'], changed: true, place: { thread: T, title: 'Best kart?', seq: 12 } },
        expect.objectContaining({ act: C, picks: [], secret: false, changed: false }),
      ]);
      expect(page.log.pollCloses).toEqual([{ act: SET, poll: C, character: B, at: close.at, question: 'Best part?', place: { thread: T, title: 'Best kart?', seq: 12 } }]);
      const older = await once('log_page', doc(SRC({ ledger: [LEDGER_ROW] }))).api.logPage(null);
      expect(older.log.ballots ?? []).toEqual([]);
    });

    it('maps a pack received by trade as `traded` in the packs source and in a pulled row\'s pack source, never as a purchase or a gift (0486)', async () => {
      const packs = [{ id: PACK, pack: 'starter', price: null, repriced: null, contents: ['dud'], bought_at: '2026-03-01T00:00:00+00:00', opened_at: '2026-11-02T10:00:00+00:00', source: 'traded' }];
      const cards = [{ card: 'dud', kind: 'pulled', act: null, price: 0, at: '2026-11-02T10:00:00+00:00', springs: null, pack: PACK, repriced: false, pack_kind: 'starter', pack_source: 'traded' }];
      const page = await once('log_page', doc(SRC({ packs, cards }))).api.logPage(null);
      expect(page.log.packs).toEqual([{ pack: PACK, kind: 'starter', price: 0, repriced: false, contents: ['dud'], at: '2026-03-01T00:00:00+00:00', source: 'traded', openedAt: '2026-11-02T10:00:00+00:00' }]);
      expect(page.log.cards).toEqual([expect.objectContaining({ card: 'dud', kind: 'pulled', pack: PACK, packKind: 'starter', packSource: 'traded' })]);
    });

    it('maps log_page\'s moved threads (from_board and to_board to from and to, with the names), and an older payload without them reads as none', async () => {
      const moved = { move: A, at: '2026-10-30T11:00:00+00:00', thread: T, character: B, from_board: C, to_board: SET, title: 'Kart talk', from_name: 'General', to_name: 'Karts' };
      const page = await once('log_page', doc(SRC({ ledger: [LEDGER_ROW], moved: [moved] }))).api.logPage(null);
      expect(page.log.moved).toEqual([{ move: A, at: moved.at, thread: T, character: B, from: C, to: SET, title: 'Kart talk', fromName: 'General', toName: 'Karts' }]);
      const older = await once('log_page', doc(SRC({ ledger: [LEDGER_ROW] }))).api.logPage(null);
      expect(older.log.moved ?? []).toEqual([]);
    });

    it('maps the top-level scoredAs rows (named_class to classKey), and an older payload without them reads as none', async () => {
      const row = { settlement: 9, character: B, named_class: 'heel', play: C, card: 'offday', starts_at: '2026-10-29T08:17:00+00:00', ends_at: '2026-10-30T08:17:00+00:00' };
      const page = await once('log_page', doc(SRC({ ledger: [LEDGER_ROW] }), { scoredAs: [row] })).api.logPage(null);
      expect(page.log.scoredAs).toEqual([{ settlement: 9, character: B, classKey: 'heel', play: C, card: 'offday', startsAt: row.starts_at, endsAt: row.ends_at }]);
      const older = await once('log_page', doc(SRC({ ledger: [LEDGER_ROW] }))).api.logPage(null);
      expect(older.log).not.toHaveProperty('scoredAs');
    });

    it('maps the crowd source (0385) to the Acts paid with their window, and a crowd-only settlement is a settlement with no lines', async () => {
      const wallet = { settlement: 12, kind: 'crowd', change: 4, overflow: 0, floored: 0, balance_after: 500, ref: null, at: '2026-10-31T08:17:02+00:00' };
      const row = { settlement: 12, act: A, most: 10, starts_at: '2026-10-30T08:17:00+00:00', ends_at: '2026-10-31T08:17:00+00:00' };
      const page = await once('log_page', doc(SRC({ ledger: [LEDGER_ROW], wallet: [wallet], crowd: [row] }))).api.logPage(null);
      expect(page.log.crowd).toEqual([{ settlement: 12, act: A, most: 10, startsAt: row.starts_at, endsAt: row.ends_at }]);
      expect(page.log.settlements.map((s) => [s.id, s.lines.length])).toEqual([[12, 0], [9, 1]]);
      const older = await once('log_page', doc(SRC({ ledger: [LEDGER_ROW] }))).api.logPage(null);
      expect(older.log.crowd).toEqual([]);
    });

    it('files each card\'s shares under its own line, where two lines of one character and reason name two cards', async () => {
      const ride = (card: string, amount: number) => ({ ...LEDGER_ROW, reason: 'card.ride', amount, params: { card } });
      const share = (card: string | null, amount: number) => ({ settlement: 9, character: B, reason: 'card.ride', card, act: A, quadrant: 'excitedPositive', amount });
      const page = await once('log_page', doc(SRC({ ledger: [ride('x', 3), ride('y', 7)] }), { shares: [share('x', 3), share('y', 7)] })).api.logPage(null);
      expect(page.log.settlements[0]!.lines.map((l) => [l.params?.['card'], l.shares.map((s) => s.amount)])).toEqual([['x', [3]], ['y', [7]]]);
    });

    it('sends the cursor by name and maps the sources through the log\'s own mappers, and what the lines name', async () => {
      const answer = doc(SRC({
        ledger: [LEDGER_ROW], wallet: [{ settlement: 9, kind: 'settlement', change: 15, overflow: 0, floored: 0, balance_after: 472, ref: null, at: '2026-10-30T08:17:02+00:00' }],
        saves: [{ play: C, post: A, saved_at: '2026-10-29T23:00:00+00:00' }],
        writes: [{ play: C, post: A, version: A, failed: true, opening: true, over: true, at: '2026-10-29T22:30:00+00:00' }],
        falls: [FALL_ROW],
        groupMoves: [{ move: 'g1', character: B, at: '2026-10-29T20:32:00+00:00', thread: T, seq: 7, group: 'trialMembers', board: A, board_name: 'General', expires_at: '2026-11-05T20:32:00+00:00', landed_until: '2026-11-04T20:32:00+00:00', check_at: null, demand: 'apologyAccepted', office: 'boss', ended_why: 'met', ended_by: 'demand', ended_at: '2026-10-30T10:00:00+00:00', ruling: 'reduced', ruled_at: '2026-10-29T22:00:00+00:00', ruled_until: '2026-11-05T20:32:00+00:00', ruled_office: 'boss' }],
        draws: [{ act: SET, kind: 'cut', play: C, post: A, character: B, mine: A, at: '2026-10-29T22:40:00+00:00', cells: 300 }],
        wallsDrawn: [{ act: SPRING, kind: 'wash', play: C, post: A, character: B, mine: B, at: '2026-10-29T22:50:00+00:00', cells: 450 }],
      }), {
        shares: [{ settlement: 9, character: B, reason: 'heel.drewHeat', act: A, quadrant: 'excitedNegative', amount: 20 }], acts: [ACT_ROW], states: [{ play: C, state: { n: 1 }, saved_at: '2026-10-29T23:00:00+00:00' }],
        people: [{ ...CHAR, profile: PROFILE }], threads: [THREAD_ROW], boards: [BOARD_ROW], standings: [{ character: B, standing: 340 }], turns: [{ ...TURN_ROW, act: A, at: '2026-09-02T10:00:00+00:00', was: 'heel' }, TURN_ROW], season: SEASON_ROW,
      });
      const h = once('log_page', answer);
      const page = await h.api.logPage('2026-10-31T00:00:00+00:00');
      expect(only(h, 'log_page')).toEqual({ in_before: '2026-10-31T00:00:00+00:00', in_most: 200 });
      expect(page.log.settlements).toEqual([{
        id: 9, startsAt: LEDGER_ROW.starts_at, endsAt: LEDGER_ROW.ends_at, sharesKept: true,
        lines: [{ character: B, reason: 'heel.drewHeat', amount: 20, params: { n: 2 }, shares: [{ act: A, quadrant: 'excitedNegative', amount: 20 }] }],
      }]);
      expect(page.log.wallet).toEqual([{ settlement: 9, kind: 'settlement', change: 15, overflow: 0, floored: 0, balanceAfter: 472, ref: null, at: '2026-10-30T08:17:02+00:00' }]);
      expect(page.log.saves).toEqual([{ play: C, post: A, savedAt: '2026-10-29T23:00:00+00:00' }]);
      /* The texts cards wrote on the player's posts (log_page, 0149), mapped as log() maps my_posts_written_on. */
      expect(page.log.writes).toEqual([{ play: C, post: A, version: A, failed: true, opening: true, over: true, at: '2026-10-29T22:30:00+00:00' }]);
      /* The surface's two sources (log_page, 0317), mapped as log() maps my_draws and my_walls_drawn_on. */
      expect(page.log.draws).toEqual([{ act: SET, kind: 'cut', play: C, post: A, character: B, mine: A, at: '2026-10-29T22:40:00+00:00', cells: 300 }]);
      expect(page.log.wallsDrawn).toEqual([{ act: SPRING, kind: 'wash', play: C, post: A, character: B, mine: B, at: '2026-10-29T22:50:00+00:00', cells: 450 }]);
      /* The falls (log_page, 0361), mapped as log() maps my_falls_taken; a payload without them reads none. */
      expect(page.log.falls).toEqual([FALL]);
      expect((await once('log_page', doc(SRC({ ledger: [LEDGER_ROW] }))).api.logPage(null)).log.falls).toEqual([]);
      /* The group moves (log_page, 0134), mapped as log() maps my_group_moves. */
      expect(page.log.groupMoves).toEqual([{ move: 'g1', character: B, at: '2026-10-29T20:32:00+00:00', thread: T, seq: 7, group: 'trialMembers', board: A, boardName: 'General', expiresAt: '2026-11-05T20:32:00+00:00', landedUntil: '2026-11-04T20:32:00+00:00', checkAt: null, demand: 'apologyAccepted', office: 'boss', endedWhy: 'met', endedBy: 'demand', endedAt: '2026-10-30T10:00:00+00:00', ruling: 'reduced', ruledAt: '2026-10-29T22:00:00+00:00', ruledUntil: '2026-11-05T20:32:00+00:00', ruledOffice: 'boss' }]);
      expect(page.log.before).toBeNull();
      expect(page.acts).toEqual([ACT]);
      expect(page.states).toEqual({ [C]: { state: { n: 1 }, savedAt: '2026-10-29T23:00:00+00:00' } });
      expect(page.people).toEqual([BEA]);
      expect(page.threads[0]).toMatchObject({ id: T });
      expect(page.boards).toEqual([BOARD]);
      expect(page.standings).toEqual({ [B]: 340 });
      /* Every announced Turn of the character, in the order sent: the screen picks the latest with the characters it holds. */
      expect(page.turns).toEqual([{ act: A, character: B, at: '2026-09-02T10:00:00+00:00', was: 'heel' }, { act: C, character: B, at: '2026-10-02T10:00:00+00:00', was: null }]);
      expect(page.season).toMatchObject({ number: 2 });
    });

  });

  it('finished_seasons, results_page and result_place: send their names and keys, and map what they answer', async () => {
    const seasons = once('finished_seasons', [
      { number: 2, starts_at: '2026-10-01T00:00:00+00:00', ends_at: '2026-10-28T12:00:00+00:00', results_at: '2026-10-28T12:00:05+00:00', characters: 51 },
      { number: 1, starts_at: '2026-09-01T00:00:00+00:00', ends_at: '2026-09-28T12:00:00+00:00', results_at: '2026-09-28T12:00:05+00:00', characters: 3 },
      { starts_at: '2026-08-01T00:00:00+00:00', characters: 9 },
    ]);
    expect(await seasons.api.finishedSeasons()).toEqual([
      { number: 2, startsAt: '2026-10-01T00:00:00+00:00', endsAt: '2026-10-28T12:00:00+00:00', resultsAt: '2026-10-28T12:00:05+00:00', characters: 51 },
      { number: 1, startsAt: '2026-09-01T00:00:00+00:00', endsAt: '2026-09-28T12:00:00+00:00', resultsAt: '2026-09-28T12:00:05+00:00', characters: 3 },
    ]);
    expect(only(seasons, 'finished_seasons')).toEqual({});
    expect(await once('finished_seasons', null).api.finishedSeasons()).toEqual([]);
    const page = once('results_page', [
      { character: A, name: 'Spritey', place: 1, standing: 985, shown: [{ kind: 'reveal', act: B, at: '2026-10-03T13:00:00Z', class: 'face' }, { kind: 'odd', act: B, at: 'x' }] },
      { name: 'no id' },
      { character: B, name: 'Pipewrench', place: 2, standing: 40, shown: null },
    ]);
    expect(await page.api.resultsPage(2, 3)).toEqual([
      { character: A, name: 'Spritey', place: 1, standing: 985, face: null, shown: [{ kind: 'reveal', act: B, at: '2026-10-03T13:00:00Z', class: 'face', was: null }] },
      { character: B, name: 'Pipewrench', place: 2, standing: 40, face: null, shown: [] },
    ]);
    expect(only(page, 'results_page')).toEqual({ in_season: 2, page: 3 });
    /* An unplaced row (a standing of 0 or below, #492) keeps its null place. */
    expect(await once('results_page', [{ character: A, name: 'Idle', place: null, standing: 0, shown: [] }]).api.resultsPage(2, 1)).toEqual([{ character: A, name: 'Idle', place: null, standing: 0, face: null, shown: [] }]);
    expect(await once('results_page', null).api.resultsPage(2, 1)).toEqual([]);
    const place = once('result_place', 51);
    expect(await place.api.resultPlace(2, B)).toBe(51);
    expect(only(place, 'result_place')).toEqual({ in_season: 2, in_character: B });
    expect(await once('result_place', 0).api.resultPlace(2, B)).toBe(0);
    expect(await once('result_place', null).api.resultPlace(2, B)).toBeNull();
    /* An address that is no id is no character, and no request. */
    const none = harness(() => json(5));
    expect(await none.api.resultPlace(2, 'not-an-id')).toBeNull();
    expect(none.to('rpc/result_place')).toEqual([]);
  });

  it('presence_box: sends the place by name, reads nothing else, and answers as here does', async () => {
    const h = once('presence_box', PRESENCE);
    expect(await h.api.presenceBox({ kind: 'thread', thread: T })).toEqual(PRESENCE);
    expect(only(h, 'presence_box')).toEqual({ in_kind: 'thread', in_place: T });
    const index = once('presence_box', { names: [{ id: B }], others: 0 });
    expect(await index.api.presenceBox({ kind: 'index' })).toEqual({ names: [], others: 0 });
    expect(only(index, 'presence_box')).toEqual({ in_kind: 'index', in_place: null });
  });
});

describe('a visit\'s story', () => {
  const VISIT = '77777777-7777-4777-8777-777777777777';
  const POST = '88888888-8888-4888-8888-888888888888';
  const REPORT = '99999999-9999-4999-8999-999999999999';
  const row = (id: string, kind: string, extra: Record<string, unknown> = {}) => ({
    id, character: B, kind, thread: T, target_act_id: POST, seq: null, created_at: '2026-10-01T10:00:00+00:00', payload: {}, current_payload: {}, edited_at: null, shown_edited_at: null, ...extra,
  });
  /** A table that answers as PostgREST does for the equality filters the adapter sends, and honors a limit: the server filters, never the client. */
  function table(all: ReturnType<typeof row>[]): Router {
    return (r) => {
      if (r.url.pathname.endsWith('/characters_public')) return rows([{ warn_points: 6 }]);
      if (!r.url.pathname.endsWith('/acts_public')) return undefined;
      let out = all;
      for (const [k, v] of r.url.searchParams) {
        if (!v.startsWith('eq.')) continue;
        const want = v.slice(3);
        out = out.filter((a) => (k.startsWith('payload->>') ? String((a.payload as Record<string, unknown>)[k.slice(10)]) : String((a as unknown as Record<string, unknown>)[k])) === want);
      }
      const limit = Number(r.url.searchParams.get('limit') ?? out.length);
      return rows(out.slice(0, limit));
    };
  }

  it('finds this visit\'s report, attempts, verdict and infraction among far more rows than any read\'s bound, by asking the server for them', async () => {
    const noise = Array.from({ length: 450 }, (_, i) => [
      row(`a${i}`.padEnd(36, '0'), 'report', { id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, payload: { reason: 'other' } }),
      row(`b${i}`.padEnd(36, '0'), 'intercept', { id: `10000000-0000-4000-8000-${String(i).padStart(12, '0')}`, payload: { visit_act: 'another', kind: 'quiz', succeeded: false } }),
    ]).flat();
    const mine = [
      row(REPORT, 'report', { payload: { reason: 'Third time.' } }),
      row('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'report_verdict', { target_act_id: REPORT, payload: { report_act: REPORT, verdict: 'visit', visit_act: VISIT } }),
      row('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'intercept', { payload: { visit_act: VISIT, kind: 'quiz', succeeded: false, answer: 'Form 1-A' } }),
      row('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'visit_end', { target_act_id: VISIT, payload: { visit_act: VISIT, outcome: 'filed', line: 'Filed.' } }),
      row('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'infraction', { target_act_id: null, payload: { character: B, band: 'minor', points: 2, rule_number: 2, visit_act: VISIT, expires_at: '2026-11-01T00:00:00+00:00' } }),
    ];
    const h = harness(table([...noise, ...mine]));
    const story = await h.api.visitStory(T, VISIT, POST);
    expect(story.report?.id).toBe(REPORT);
    expect(story.verdict?.id).toBe('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    expect(story.attempts.map((a) => a.id)).toEqual(['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb']);
    expect(story.end?.outcome).toBe('filed');
    expect(story.infraction).toMatchObject({ character: B, points: 2 });
    expect(story.warnPoints).toBe(6);
    /* Every read of an Act of this visit is narrowed on the server to it, and none asks for the post's reports by a bound. */
    for (const r of h.to('acts_public')) expect(r.url.searchParams.get('limit'), r.url.search).not.toBeNull();
    const intercepts = h.to('acts_public').filter((r) => r.url.searchParams.get('kind') === 'eq.intercept');
    expect(intercepts).toHaveLength(1);
    expect(intercepts[0]!.url.searchParams.get('payload->>visit_act')).toBe(`eq.${VISIT}`);
  });
});

describe('a visit\'s outcome posts', () => {
  const VISIT = '77777777-7777-4777-8777-777777777777';
  const POST = '88888888-8888-4888-8888-888888888888';
  const OUTCOME = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const row = (id: string, kind: string, extra: Record<string, unknown> = {}) => ({
    id, character: B, kind, thread: T, target_act_id: POST, seq: 7, created_at: '2026-10-01T10:00:00+00:00', payload: {}, current_payload: {}, edited_at: null, shown_edited_at: null, ...extra,
  });
  const end = (outcome: string) => row('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'visit_end', { target_act_id: VISIT, payload: { visit_act: VISIT, outcome, line: 'Done.' } });
  const router = (all: ReturnType<typeof row>[], posts: unknown): Router => (r) => {
    if (r.url.pathname === `${REST}/rpc/visit_outcome_posts`) return json(posts);
    if (r.url.pathname.endsWith('/characters_public')) return rows([]);
    if (!r.url.pathname.endsWith('/acts_public')) return undefined;
    let out = all;
    for (const [k, v] of r.url.searchParams) {
      if (v.startsWith('in.(')) { const ids = v.slice(4, -1).split(',').map((x) => x.replace(/^"|"$/gu, '')); out = out.filter((a) => ids.includes(String((a as unknown as Record<string, unknown>)[k]))); continue; }
      if (!v.startsWith('eq.')) continue;
      const want = v.slice(3);
      out = out.filter((a) => (k.startsWith('payload->>') ? String((a.payload as Record<string, unknown>)[k.slice(10)]) : String((a as unknown as Record<string, unknown>)[k])) === want);
    }
    return rows(out);
  };

  it('a filed visit\'s story carries the posts the RPC names, read as Acts, with what each is about', async () => {
    const h = harness(router([end('filed'), row(OUTCOME, 'post', { payload: { body: 'Filed.' } })], [{ kind: 'filed', about: VISIT, post: OUTCOME }]));
    const story = await h.api.visitStory(T, VISIT, POST);
    expect(story.outcomePosts).toHaveLength(1);
    expect(story.outcomePosts[0]).toMatchObject({ kind: 'filed', about: VISIT, post: { id: OUTCOME, seq: 7, thread: T } });
    const call = h.rest().find((r) => r.url.pathname.endsWith('/rpc/visit_outcome_posts'))!;
    expect(call.body).toEqual({ visit: VISIT });
  });

  it('reads the outcome posts of a visit in one acts_public read, however many the RPC names', async () => {
    const OTHER = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const h = harness(router([end('filed'), row(OUTCOME, 'post'), row(OTHER, 'post')], [{ kind: 'filed', about: VISIT, post: OUTCOME }, { kind: 'ruling', about: VISIT, post: OTHER }]));
    const story = await h.api.visitStory(T, VISIT, POST);
    expect(story.outcomePosts.map((o) => [o.kind, o.post.id])).toEqual([['filed', OUTCOME], ['ruling', OTHER]]);
    const byId = h.to('acts_public').filter((r) => (r.url.searchParams.get('id') ?? '').startsWith('in.'));
    expect(byId).toHaveLength(1);
    expect(h.to('acts_public').filter((r) => (r.url.searchParams.get('id') ?? '').startsWith('eq.'))).toHaveLength(0);
  });

  it('is asked for every ended visit, a talked-down one too, and not for one still open', async () => {
    const down = harness(router([end('intercepted'), row(OUTCOME, 'post')], [{ kind: 'intercepted', about: VISIT, post: OUTCOME }]));
    expect((await down.api.visitStory(T, VISIT, POST)).outcomePosts.map((o) => o.kind)).toEqual(['intercepted']);
    const open = harness(router([], [{ kind: 'filed', about: VISIT, post: OUTCOME }]));
    expect((await open.api.visitStory(T, VISIT, POST)).outcomePosts).toEqual([]);
    expect(open.rest().some((r) => r.url.pathname.endsWith('/rpc/visit_outcome_posts'))).toBe(false);
  });

  it('a post that cannot be read after the RPC named it leaves the story whole, with no post', async () => {
    const good = router([end('filed')], [{ kind: 'filed', about: VISIT, post: OUTCOME }]);
    const h = harness((r, n) => (r.url.pathname.endsWith('/acts_public') && (r.url.searchParams.get('id') ?? '').includes(OUTCOME) ? json({ message: 'boom' }, 500) : good(r, n)));
    const story = await h.api.visitStory(T, VISIT, POST);
    expect(story.outcomePosts).toEqual([]);
    expect(story.end?.outcome).toBe('filed');
  });

  it('a failed RPC, or one that answers nothing, is no post', async () => {
    const failing = harness((r, n) => (r.url.pathname === `${REST}/rpc/visit_outcome_posts` ? json({ message: 'boom' }, 500) : router([end('filed')], [])(r, n)));
    expect((await failing.api.visitStory(T, VISIT, POST)).outcomePosts).toEqual([]);
    const none = harness(router([end('filed')], null));
    expect((await none.api.visitStory(T, VISIT, POST)).outcomePosts).toEqual([]);
  });
});

/* The exchange a spun report or appeal draws (Task 2 of the spin-mod-answers plan): the ask, its answer and the punishment, each read from acts_public. */
describe('an exchange', () => {
  const ASK = '11111111-1111-4111-8111-111111111111';
  const ANSWER = '22222222-2222-4222-8222-222222222222';
  const PUNISHMENT = '33333333-3333-4333-8333-333333333333';
  const POST = '44444444-4444-4444-8444-444444444444';
  const row = (id: string, kind: string, extra: Record<string, unknown> = {}) => ({
    id, character: B, kind, thread: T, target_act_id: null, seq: null, created_at: '2026-10-01T10:00:00+00:00', payload: {}, current_payload: {}, edited_at: null, shown_edited_at: null, ...extra,
  });
  /** A table that answers the equality filters the adapter sends, as PostgREST does. */
  const table = (all: ReturnType<typeof row>[]): Router => (r) => {
    if (!r.url.pathname.endsWith('/acts_public')) return undefined;
    let out = all;
    for (const [k, v] of r.url.searchParams) if (v.startsWith('eq.')) out = out.filter((a) => String((a as unknown as Record<string, unknown>)[k]) === v.slice(3));
    return rows(out.slice(0, Number(r.url.searchParams.get('limit') ?? out.length)));
  };
  const all = [
    row(POST, 'post', { seq: 1 }), row(ASK, 'report', { target_act_id: POST, payload: { reason: 'Rude.' } }), row(ANSWER, 'report_verdict', { character: A, target_act_id: ASK, payload: { verdict: 'dismissed' } }),
    row('55555555-5555-4555-8555-555555555555', 'report', { target_act_id: POST }),
    row(PUNISHMENT, 'infraction', { payload: { about_act: POST } }), row('66666666-6666-4666-8666-666666666666', 'appeal', { target_act_id: PUNISHMENT }),
    row('77777777-7777-4777-8777-777777777777', 'appeal_ruling', { character: A, target_act_id: '66666666-6666-4666-8666-666666666666' }),
  ];

  it('reads a report from its ask and from its answer: the same ask, answer and no punishment', async () => {
    const h = harness(table(all));
    for (const origin of [ASK, ANSWER]) {
      const x = await h.api.exchange(origin);
      expect([x.ask.id, x.answer?.id, x.punishment], origin).toEqual([ASK, ANSWER, null]);
    }
  });

  it('reads an ask nobody has answered with no answer, and an appeal with the punishment it is of', async () => {
    const h = harness(table(all));
    const open = await h.api.exchange('55555555-5555-4555-8555-555555555555');
    expect([open.ask.kind, open.answer, open.punishment]).toEqual(['report', null, null]);
    for (const origin of ['66666666-6666-4666-8666-666666666666', '77777777-7777-4777-8777-777777777777']) {
      const x = await h.api.exchange(origin);
      expect([x.ask.kind, x.answer?.kind, x.punishment?.id], origin).toEqual(['appeal', 'appeal_ruling', PUNISHMENT]);
    }
  });

  it('refuses an Act that is none of the four kinds, and one that is not there, by throwing', async () => {
    const h = harness(table(all));
    await expect(h.api.exchange(POST)).rejects.toThrow();
    await expect(h.api.exchange('99999999-9999-4999-8999-999999999999')).rejects.toThrow();
    await expect(h.api.exchange('not an id')).rejects.toThrow();
    /* An answer whose ask cannot be found. */
    const orphan = harness(table([row(ANSWER, 'report_verdict', { character: A, target_act_id: ASK })]));
    await expect(orphan.api.exchange(ANSWER)).rejects.toThrow('could not be found');
  });
});

/* The report and appeal doors, the quota read and what the pages say of a ban and a visit (the Mod Bots design, section 9; 0111). */
describe('reports, appeals and what a page says of a ban', () => {
  const POST = 'aaaaaaaa-0000-4000-8000-000000000001';
  const PUNISHMENT = 'aaaaaaaa-0000-4000-8000-000000000002';

  it('reports through the staff function with the player\'s session, once, and maps the verdict and the visit', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/staff' ? json({ report: 'r1', verdict: 'visit', line: 'Noted.', visit: 'v1', answer: 'v9' }) : undefined));
    const a = await h.api.fileReport(B, POST, 'a repeat');
    expect(a).toEqual({ ok: true, value: { report: 'r1', verdict: 'visit', line: 'Noted.', visit: 'v1', refund: null, answer: 'v9' } });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/staff').map((r) => r.body)).toEqual([{ through: B, post: POST, reason: 'a repeat' }]);
  });

  it('maps the refund a visit verdict that opened no visit carries, and nothing for an unknown reason', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/staff' ? json({ report: 'r1', verdict: 'visit', line: 'Noted.', visit: null, refund: { why: 'veiled', amount: 25 } }) : undefined));
    expect(await h.api.fileReport(B, POST, 'x')).toEqual({ ok: true, value: { report: 'r1', verdict: 'visit', line: 'Noted.', visit: null, refund: { why: 'veiled', amount: 25 }, answer: null } });
    const odd = harness((r) => (r.url.pathname === '/functions/v1/staff' ? json({ report: 'r1', verdict: 'visit', line: 'Noted.', visit: null, refund: { why: 'bored', amount: 25 } }) : undefined));
    expect(await odd.api.fileReport(B, POST, 'x')).toMatchObject({ ok: true, value: { refund: null } });
  });

  it('says the server\'s words for a refusal, and that a lost answer may have gone through, without sending it again', async () => {
    const refused = harness((r) => (r.url.pathname === '/functions/v1/staff' ? json({ error: 'this character has made its 3 reports for today' }, 400) : undefined));
    expect(await refused.api.fileReport(B, POST, 'x')).toEqual({ ok: false, error: 'this character has made its 3 reports for today' });
    const lost = harness((r) => (r.url.pathname === '/functions/v1/staff' ? new Error('offline') : undefined));
    const answer = await lost.api.fileReport(B, POST, 'x');
    expect(answer.ok).toBe(false);
    expect(!answer.ok && answer.uncertain).toBe(true);
    expect(lost.log.filter((r) => r.url.pathname === '/functions/v1/staff')).toHaveLength(1);
  });

  it('appeals through the appeal path of the same function', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/staff/appeal' ? json({ appeal: 'a1', verdict: 'reduced', line: 'Half.', points_delta: -1, answer: 'u9' }) : undefined));
    const a = await h.api.fileAppeal(B, PUNISHMENT, 'please');
    expect(a).toEqual({ ok: true, value: { appeal: 'a1', verdict: 'reduced', line: 'Half.', pointsDelta: -1, refunded: 0, answer: 'u9' } });
    expect(h.log.filter((r) => r.url.pathname === '/functions/v1/staff/appeal').map((r) => r.body)).toEqual([{ through: B, punishment: PUNISHMENT, plea: 'please' }]);
  });

  it('reads the reports a character has left today from my_reports_left, and null where it has no row or cannot be read', async () => {
    const h = harness((r) => (r.url.pathname === `${REST}/my_reports_left` ? rows([{ left: 2 }]) : undefined));
    expect(await h.api.reportsLeft(B)).toBe(2);
    expect(h.to('my_reports_left')[0]?.url.searchParams.get('character')).toBe(`eq.${B}`);
    expect(await harness((r) => (r.url.pathname === `${REST}/my_reports_left` ? rows([]) : undefined)).api.reportsLeft(B)).toBeNull();
    expect(await harness(() => json({ message: 'no' }, 500)).api.reportsLeft(B)).toBeNull();
  });

  it('names who judges a board\'s reports through beat_mod_name', async () => {
    const h = harness((r) => (r.url.pathname === `${REST}/rpc/beat_mod_name` ? json({ mod: 'The Clerk', pronouns: PRONOUN_PRESETS.he, board: 'General' }) : undefined));
    expect(await h.api.beatMod(C)).toEqual({ mod: 'The Clerk', pronouns: PRONOUN_PRESETS.he, board: 'General' });
    expect(h.log.find((r) => r.url.pathname.endsWith('/rpc/beat_mod_name'))?.body).toEqual({ in_board: C });
    expect(await harness(() => json(null)).api.beatMod(C)).toBeNull();
  });

  it('sends a move\'s appeal as any other', async () => {
    const h = harness((r) => (r.url.pathname === '/functions/v1/staff/appeal' ? json({ appeal: 'a1', verdict: 'overturned', line: 'Gone.', points_delta: 0, refunded: 50 }) : undefined));
    expect(await h.api.fileAppeal(B, PUNISHMENT, 'please')).toMatchObject({ ok: true, value: { verdict: 'overturned', refunded: 50 } });
  });

  it('carries the ruling of an appeal heard on a visit\'s infraction, and none where the page says none or says nonsense', async () => {
    const doc = (ruling: unknown) => ({ summary: THREAD_ROW, page: 1, acts: [], plays: [], above: [], visits: [{ visit: 'v1', post: A, mod: B, at: '2026-10-01T10:00:00+00:00', ends_at: '2026-10-01T12:00:00+00:00', line: 'x', charges: [], challenge: { kind: 'distraction' }, end: null, ...(ruling === undefined ? {} : { ruling }) }] });
    const run = async (ruling: unknown) => (await harness((r) => (r.url.pathname === `${REST}/rpc/thread_page` ? json(doc(ruling)) : undefined)).api.threadPage(T, { page: 1 }, 20, []))?.visits[0];
    expect((await run('overturned'))?.ruling).toBe('overturned');
    expect((await run('upheld'))?.ruling).toBe('upheld');
    expect((await run(null))?.ruling).toBeUndefined();
    expect((await run('nonsense'))?.ruling).toBeUndefined();
    expect((await run(undefined))?.ruling).toBeUndefined();
  });

  it('carries the outcome posts a visit is answered by on the page, and none from a page that has none or sends nonsense', async () => {
    const doc = (answers: unknown) => ({ summary: THREAD_ROW, page: 1, acts: [], plays: [], above: [], visits: [{ visit: 'v1', post: A, mod: B, at: '2026-10-01T10:00:00+00:00', ends_at: '2026-10-01T12:00:00+00:00', line: 'x', charges: [], challenge: { kind: 'distraction' }, end: null, ...(answers === undefined ? {} : { answers }) }] });
    const run = async (answers: unknown) => (await harness((r) => (r.url.pathname === `${REST}/rpc/thread_page` ? json(doc(answers)) : undefined)).api.threadPage(T, { page: 1 }, 20, []))?.visits[0]?.answers;
    expect(await run(['p1', 'p2'])).toEqual(['p1', 'p2']);
    expect(await run([])).toEqual([]);
    expect(await run(undefined)).toEqual([]);
    expect(await run('p1')).toEqual([]);
    expect(await run(['p1', 4, null])).toEqual(['p1']);
  });

  it('maps a written quiz and a pending one, and carries no answer from either', async () => {
    const doc = (challenge: unknown) => ({ summary: THREAD_ROW, page: 1, acts: [], plays: [], above: [], visits: [{ visit: 'v1', post: A, mod: B, at: '2026-10-01T10:00:00+00:00', ends_at: '2026-10-01T12:00:00+00:00', line: 'x', charges: [], challenge, end: null }] });
    const run = async (challenge: unknown) => (await harness((r) => (r.url.pathname === `${REST}/rpc/thread_page` ? json(doc(challenge)) : undefined)).api.threadPage(T, { page: 1 }, 20, []))?.visits[0]?.challenge;
    expect(await run({ kind: 'quiz', question_index: 0, question: 'Which?', choices: ['a', 'b'], answer: 'a' })).toEqual({ kind: 'quiz', question: 'Which?', choices: ['a', 'b'] });
    expect(await run({ kind: 'quiz', question_index: 0, pending: true })).toEqual({ kind: 'quiz', pending: true });
    expect(await run({ kind: 'quiz', question_index: 0, pending: true, answer: 'a' })).toEqual({ kind: 'quiz', pending: true });
  });

  it('reads a reversed end with no by_act as dropped, and one with a by_act as reversed', async () => {
    const doc = (end: unknown) => ({ summary: THREAD_ROW, page: 1, acts: [], plays: [], above: [], visits: [{ visit: 'v1', post: A, mod: B, at: '2026-10-01T10:00:00+00:00', ends_at: '2026-10-01T12:00:00+00:00', line: 'x', charges: [], challenge: { kind: 'distraction' }, end }] });
    const run = async (end: unknown) => (await harness((r) => (r.url.pathname === `${REST}/rpc/thread_page` ? json(doc(end)) : undefined)).api.threadPage(T, { page: 1 }, 20, []))?.visits[0]?.end;
    const at = '2026-10-01T13:00:00+00:00';
    expect((await run({ act: 'e1', at, outcome: 'reversed', by_act: null, line: 'This visit could not be filed and was dropped.' }))?.outcome).toBe('dropped');
    expect((await run({ act: 'e1', at, outcome: 'reversed', line: 'x' }))?.outcome).toBe('dropped');
    expect((await run({ act: 'e1', at, outcome: 'reversed', by_act: 'a1', line: 'x' }))?.outcome).toBe('reversed');
    expect((await run({ act: 'e1', at, outcome: 'dropped', line: 'x' }))?.outcome).toBe('dropped');
  });

  it('says a failed, refunded judgment in the server\'s words, and that it may be made again', async () => {
    const words = 'The Mod could not hear this report. Your Aura has been refunded, and you can make it again.';
    const h = harness((r) => (r.url.pathname === '/functions/v1/staff' ? json({ report: 'r1', error: words }, 502) : undefined));
    const a = await h.api.fileReport(B, POST, 'x');
    expect(a).toMatchObject({ ok: false, error: words });
  });

  it('carries a character\'s ban only while it holds, a presence name\'s visit post, and a Mod\'s visits and judgments in its log', async () => {
    const future = new Date(Date.now() + 3_600_000).toISOString();
    const past = new Date(Date.now() - 3_600_000).toISOString();
    const h = harness((r) => {
      const name = r.url.pathname.replace(`${REST}/`, '');
      if (name === 'rpc/presence_box') return json({ names: [{ id: B, name: 'The Clerk', staff: true, visit_post: 41 }, { id: C, name: 'Spritey', staff: false }], others: 0 });
      if (name === 'my_characters') return rows([{ id: B, name: 'Pipewrench', class: 'heel', class_since: past, class_shown_at: past, banned_until: future, lockouts: [{ thread: T, until: future }, { thread: C, until: past }, { thread: 7 }] }, { id: C, name: 'Second', class: 'face', class_since: past, banned_until: past }]);
      if (name === 'moves_log') return rows([
        { id: A, kind: 'visit', params: { post: 41, rule: 'Rule 2: No double posting', band: 'minor', cause: 'rule' }, demand: null, expires_at: past, thread: T, at: past, ended_why: 'filed', ended_by: null, ended_at: past, kept_by: null },
        { id: C, kind: 'renameBoard', params: {}, demand: null, expires_at: null, thread: T, at: past, ended_why: null, ended_by: null, ended_at: null, kept_by: null },
        { id: B, kind: 'request', params: { thread: T, title: 'Req', post: 3, ruling: 'confer', by: 'mod', move_kind: null, ruled: 'lapsed', lapses_at: null }, demand: null, expires_at: null, thread: T, at: past, ended_why: 'lapsed', ended_by: null, ended_at: past, kept_by: null },
      ]);
      return undefined;
    });
    const presence = await h.api.presenceBox({ kind: 'thread', thread: T });
    expect(presence.names).toEqual([{ id: B, name: 'The Clerk', staff: true, visitPost: 41 }, { id: C, name: 'Spritey', staff: false }]);
    const mine = await h.api.myCharacters();
    expect(mine[0]?.bannedUntil).toBe(future);
    expect(mine[0]?.classShownAt).toBe(past);
    expect(mine[1]?.classShownAt).toBeNull();
    expect(mine[1]?.bannedUntil).toBeUndefined();
    /* A lockout carries only while it holds: the live one is kept, a passed or malformed one is left out, and a character with none has no field. */
    expect(mine[0]?.lockouts).toEqual([{ thread: T, until: future }]);
    expect(mine[1]?.lockouts).toBeUndefined();
    /* A page's character carries its warn points and its ban while it holds (characters_public, 0104); a ban that has run out is none. */
    const page = (until: string) => harness((r) => (r.url.pathname === `${REST}/rpc/profile_page` ? json({ character: { id: B, name: 'Pipewrench', joined: '2026-10-01', warn_points: 6, banned_until: until }, profile: null }) : undefined));
    expect((await page(future).api.profilePage(B))?.character).toMatchObject({ warnPoints: 6, bannedUntil: future });
    expect((await page(past).api.profilePage(B))?.character.bannedUntil).toBeUndefined();
    const locked = (until: string) => harness((r) => (r.url.pathname === `${REST}/rpc/profile_page` ? json({ character: { id: B, name: 'Pipewrench', joined: '2026-10-01', locked_until: until }, profile: null }) : undefined));
    expect((await locked(future).api.profilePage(B))?.character.lockedUntil).toBe(future);
    expect((await locked(past).api.profilePage(B))?.character.lockedUntil).toBeUndefined();
    const log = await h.api.movesLog('clerk');
    expect(log.rows[0]).toMatchObject({ kind: 'visit', outcome: 'filed', params: { post: 41 } });
    expect(log.rows[1]?.outcome).toBeUndefined();
    /* A request row (0424) carries what ended it as its outcome, and its params as the database words them. */
    expect(log.rows[2]).toMatchObject({ kind: 'request', outcome: 'lapsed', params: { thread: T, title: 'Req', post: 3, ruling: 'confer', by: 'mod', ruled: 'lapsed' } });
  });
});

describe('a refresh Auth refuses as banned (a barred player whose stored session is stale)', () => {
  const EXPIRED = `${B64({ alg: 'HS256', typ: 'JWT' })}.${B64({ sub: 'u-1', aud: 'authenticated', role: 'authenticated', exp: 1000 })}.sig`;
  const BAR = { signedIn: false, account: null, bar: { until: null, unknown: true }, conductAccepted: true };
  /** A harness whose sign-in installs an expired token, so Auth is asked to refresh it and answers as banned. */
  const banned = () => harness((r) => {
    if (r.url.pathname === '/functions/v1/account') return json({ session: { ...SESSION, access_token: EXPIRED }, account: true });
    if (r.url.pathname === '/auth/v1/token') return json({ code: 400, error_code: 'user_banned', msg: 'User is banned' }, 400);
    if (r.url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
    return undefined;
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

  it('is signed out with a bar of unknown end, read from the refusal, and the listeners are told', async () => {
    const h = banned();
    const heard = vi.fn();
    h.api.onSession(heard);
    await h.api.verifyCode('a@b.c', '123456');
    await settle();
    expect(h.log.some((r) => r.url.pathname === '/auth/v1/token')).toBe(true);
    expect(await h.api.session()).toEqual(BAR);
    expect(heard).toHaveBeenCalledWith(BAR);
  });

  it('a refusal on another auth path, or another answer on the refresh, sets no bar', async () => {
    const h = harness((r) => {
      if (r.url.pathname === '/functions/v1/account') return json({ session: { ...SESSION, access_token: EXPIRED }, account: true });
      if (r.url.pathname === '/auth/v1/token') return json({ code: 400, error_code: 'refresh_token_not_found' }, 400);
      return undefined;
    });
    await h.api.verifyCode('a@b.c', '123456');
    await settle();
    expect((await h.api.session()).bar).toBeNull();
  });

  it('signing out clears the bar, so Use another address leaves the barred screen', async () => {
    const h = banned();
    await h.api.verifyCode('a@b.c', '123456');
    await settle();
    expect((await h.api.session()).bar).toEqual({ until: null, unknown: true });
    await h.api.signOut();
    expect(await h.api.session()).toEqual({ signedIn: false, account: null, bar: null, conductAccepted: true });
  });
});

describe('signing out ends this device\'s session alone, and says when it could not (the account menu plan, Task 1)', () => {
  const HOUR = 3600;
  /* Each case its own address, so its own storage key: the clients earlier cases made are still alive, and one that shares the key refreshes the session this case is holding back. */
  let project = 0;
  /** A sign-in whose access token lasts `seconds` from now, over a network the case can take down and a refresh it can answer. */
  const signedIn = async (o: { readonly seconds?: number; readonly logout?: () => Response; readonly refresh?: () => Response } = {}) => {
    const net = { down: false };
    const exp = Math.floor(Date.now() / 1000) + (o.seconds ?? HOUR);
    const access_token = `${B64({ alg: 'HS256', typ: 'JWT' })}.${B64({ sub: 'u-1', aud: 'authenticated', role: 'authenticated', exp })}.sig`;
    const fresh = (): Response => json({ ...SESSION, access_token: `${B64({ alg: 'HS256', typ: 'JWT' })}.${B64({ sub: 'u-1', aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + HOUR })}.sig`, refresh_token: 'refresh-2' });
    const h = harness((r) => {
      if (net.down) return new TypeError('Failed to fetch');
      if (r.url.pathname === '/functions/v1/account') return json({ session: { ...SESSION, access_token }, account: true });
      if (r.url.pathname === '/auth/v1/user') return json(SESSION.user);
      if (r.url.pathname === '/auth/v1/token') return (o.refresh ?? fresh)();
      if (r.url.pathname === '/auth/v1/logout') return (o.logout ?? (() => new Response(null, { status: 204 })))();
      if (r.url.pathname === `${REST}/rpc/whoami`) return json(A);
      return json(null);
    }, `https://signout${(project += 1)}.supabase.co`);
    await h.api.verifyCode('a@b.c', '123456');
    return { ...h, net, logouts: () => h.log.filter((r) => r.url.pathname === '/auth/v1/logout') };
  };
  /** What `signOut` came to, with the clock run past the auth client's own retries. */
  const signOutNow = async (api: KayfaApi): Promise<'resolved' | 'rejected'> => {
    const came = api.signOut().then(() => 'resolved' as const, () => 'rejected' as const);
    await vi.advanceTimersByTimeAsync(180_000);
    return came;
  };
  afterEach(() => { vi.useRealTimers(); });

  it('asks Auth to end this session and no other', async () => {
    const h = await signedIn();
    await h.api.signOut();
    expect(h.logouts().map((r) => r.url.searchParams.get('scope'))).toEqual(['local']);
  });

  it('one that Auth answered resolves, though another tab has signed in by the time it returns', async () => {
    const h = await signedIn();
    const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))!;
    const theirs = localStorage.getItem(key)!;
    const real = Storage.prototype.removeItem;
    let written = false;
    const spy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, k: string) {
      real.call(this, k);
      if (!written && k === key) { written = true; this.setItem(k, theirs); }
    });
    try {
      await expect(h.api.signOut()).resolves.toBeUndefined();
    } finally {
      spy.mockRestore();
    }
    expect(written).toBe(true);
  });

  it('a 500 from logout is signed out here all the same', async () => {
    const h = await signedIn({ logout: () => json({ msg: 'boom' }, 500) });
    await expect(h.api.signOut()).resolves.toBeUndefined();
    expect((await h.api.session()).signedIn).toBe(false);
  });

  it('a refresh with no answer keeps the session, so it rejects, and a later press signs out once the network is back', async () => {
    vi.useFakeTimers();
    const h = await signedIn();
    h.net.down = true;
    vi.setSystemTime(Date.now() + 2 * HOUR * 1000);
    expect(await signOutNow(h.api)).toBe('rejected');
    h.net.down = false;
    /* Past the auth client's cooldown on a refresh that just failed. */
    await vi.advanceTimersByTimeAsync(180_000);
    expect(await signOutNow(h.api)).toBe('resolved');
    expect((await h.api.session()).signedIn).toBe(false);
  });

  it('a refresh the server refuses takes the session off the device, so it resolves', async () => {
    vi.useFakeTimers();
    const h = await signedIn({ refresh: () => json({ code: 400, error_code: 'refresh_token_not_found', msg: 'gone' }, 400) });
    vi.setSystemTime(Date.now() + 2 * HOUR * 1000);
    expect(await signOutNow(h.api)).toBe('resolved');
    expect((await h.api.session()).signedIn).toBe(false);
  });

  it('rejects where the session reads as stored again by the time it asks: another tab refreshed it as this one gave up', async () => {
    vi.useFakeTimers();
    const h = await signedIn();
    const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))!;
    const fresh = JSON.stringify({ ...(JSON.parse(localStorage.getItem(key)!) as object), refresh_token: 'refresh-other-tab', expires_at: Math.floor(Date.now() / 1000) + 10 * HOUR });
    h.net.down = true;
    vi.setSystemTime(Date.now() + 2 * HOUR * 1000);
    /* The other tab writes just after this client's last look at storage in the failing sign-out: the look that follows the eighth and last try of the refresh
     * (waits of 200ms doubling, inside the client's 30s). Any later read, so the one that asks whether the session is still held, sees the new session. */
    const real = Storage.prototype.getItem;
    let written = false;
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, k: string) {
      const held = real.call(this, k);
      if (!written && k === key && h.log.filter((r) => r.url.pathname === '/auth/v1/token').length === 8) { written = true; this.setItem(k, fresh); }
      return held;
    });
    try {
      expect(await signOutNow(h.api)).toBe('rejected');
    } finally {
      spy.mockRestore();
    }
    expect(written).toBe(true);
    expect(h.logouts()).toHaveLength(0);
    expect(localStorage.getItem(key)).toBe(fresh);
  });

  it('keeps the bar where it could not sign out: the session is still on the device', async () => {
    vi.useFakeTimers();
    /* A token inside the client's refresh margin and not yet expired: the refused refresh sets the bar and leaves the session stored. */
    const h = await signedIn({ seconds: 60, refresh: () => json({ code: 400, error_code: 'user_banned', msg: 'User is banned' }, 400) });
    await h.api.session();
    await vi.advanceTimersByTimeAsync(0);
    h.net.down = true;
    await vi.advanceTimersByTimeAsync(180_000);
    expect(await signOutNow(h.api)).toBe('rejected');
    expect((await h.api.session()).bar).toEqual({ until: null, unknown: true });
  });
});

describe('the session carries the bar and the code (the conduct plan, Task 4)', () => {
  const signedIn = (extra: (r: Rec) => Response | undefined) => harness((r) => {
    if (r.url.pathname === '/functions/v1/account') return json({ session: SESSION, account: true });
    if (r.url.pathname === '/auth/v1/user') return json(SESSION.user);
    if (r.url.pathname === '/rest/v1/rpc/whoami') return json(A);
    return extra(r);
  });

  it('reads my_conduct_log for the caller: each outcome a row, an outcome it does not know none, and no admin, note or reporter anywhere', async () => {
    const h = signedIn((r) => (r.url.pathname.endsWith('/rpc/my_conduct_log') ? json([
      { decision: 7, outcome: 'hide', version_act: 'v1', post: 'p1', thread: 't1', at: '2026-11-01T00:00:00+00:00' },
      { decision: 6, outcome: 'nudge', version_act: 'v1', post: 'p1', thread: 't1', at: '2026-11-01T00:00:00+00:00' },
      { decision: 5, outcome: 'approve', version_act: 'v2', post: 'p2', thread: 't2', at: '2026-10-31T00:00:00+00:00' },
    ]) : undefined));
    await h.api.verifyCode('a@b.c', '123456');
    expect(await h.api.conductLog()).toEqual([
      { decision: 7, outcome: 'hide', versionAct: 'v1', post: 'p1', thread: 't1', at: '2026-11-01T00:00:00+00:00' },
      { decision: 5, outcome: 'approve', versionAct: 'v2', post: 'p2', thread: 't2', at: '2026-10-31T00:00:00+00:00' },
    ]);
  });

  it('reads my_bar and conduct_accepted for a signed-in account, beside whoami', async () => {
    const h = signedIn((r) => (r.url.pathname.endsWith('/rpc/my_bar') ? json({ kind: 'suspended', until: '2026-12-01T00:00:00+00:00' }) : r.url.pathname.endsWith('/rpc/conduct_accepted') ? json(false) : undefined));
    await h.api.verifyCode('a@b.c', '123456');
    expect(await h.api.session()).toEqual({ signedIn: true, account: A, bar: { until: '2026-12-01T00:00:00+00:00' }, conductAccepted: false });
    const ban = signedIn((r) => (r.url.pathname.endsWith('/rpc/my_bar') ? json({ kind: 'banned', until: null }) : r.url.pathname.endsWith('/rpc/conduct_accepted') ? json(true) : undefined));
    await ban.api.verifyCode('a@b.c', '123456');
    expect(await ban.api.session()).toEqual({ signedIn: true, account: A, bar: { until: null }, conductAccepted: true });
  });

  it('a failed conduct_accepted read counts as NOT accepted, so the code is shown again (agreeing is harmless)', async () => {
    const h = signedIn((r) => (r.url.pathname.endsWith('/rpc/my_bar') ? json(null) : r.url.pathname.endsWith('/rpc/conduct_accepted') ? json({ message: 'boom' }, 500) : undefined));
    await h.api.verifyCode('a@b.c', '123456');
    expect(await h.api.session()).toEqual({ signedIn: true, account: A, bar: null, conductAccepted: false });
  });

  it('a failed my_bar read stays no bar: the server refuses a barred account\'s writes and the hint reloads', async () => {
    const h = signedIn((r) => (r.url.pathname.endsWith('/rpc/my_bar') ? json({ message: 'boom' }, 500) : r.url.pathname.endsWith('/rpc/conduct_accepted') ? json(true) : undefined));
    await h.api.verifyCode('a@b.c', '123456');
    expect(await h.api.session()).toEqual({ signedIn: true, account: A, bar: null, conductAccepted: true });
  });

  it('accepting while a reload is in flight still ends with the code accepted: the read after the accept is a fresh one', async () => {
    let accepted = false;
    const h = signedIn((r) => {
      if (r.url.pathname.endsWith('/rpc/my_bar')) return json(null);
      if (r.url.pathname.endsWith('/rpc/conduct_accepted')) { const was = accepted; return new Promise<Response>((res) => setTimeout(() => res(json(was)), 60)) as unknown as Response; }
      if (r.url.pathname.endsWith('/rpc/accept_conduct')) { accepted = true; return json(null); }
      if (r.url.pathname.endsWith('/rpc/mark_read')) return json({ code: '28000', message: 'this account is banned', hint: 'kayfabb.barred' }, 401);
      return undefined;
    });
    await h.api.verifyCode('a@b.c', '123456');
    const heard = vi.fn();
    h.api.onSession(heard);
    await new Promise((r) => setTimeout(r, 200));
    heard.mockClear();
    await h.api.markRead(T, 3, null); // starts a reload that reads accepted = false, slowly
    await new Promise((r) => setTimeout(r, 10));
    expect(await h.api.acceptConduct(2)).toEqual({ ok: true, value: {} });
    await vi.waitFor(() => expect(heard).toHaveBeenLastCalledWith({ signedIn: true, account: A, bar: null, conductAccepted: true }));
  });

  it('keeps the signed-out path unchanged: no my_bar and no conduct_accepted without a session', async () => {
    const h = harness(() => undefined);
    await h.api.session();
    expect(h.to('rpc/my_bar')).toEqual([]);
    expect(h.to('rpc/conduct_accepted')).toEqual([]);
  });

  it('accepts the code through accept_conduct with the version', async () => {
    const h = signedIn((r) => (r.url.pathname.endsWith('/rpc/accept_conduct') ? json(null) : undefined));
    await h.api.verifyCode('a@b.c', '123456');
    expect(await h.api.acceptConduct(2)).toEqual({ ok: true, value: {} });
    expect(h.to('rpc/accept_conduct')[0]?.body).toEqual({ version: 2 });
  });

  it('a refusal with the hint kayfabb.barred from any action reloads the session and tells its listeners', async () => {
    let barred = false;
    const h = signedIn((r) => {
      if (r.url.pathname.endsWith('/rpc/my_bar')) return json(barred ? { kind: 'banned', until: null } : null);
      if (r.url.pathname.endsWith('/rpc/conduct_accepted')) return json(true);
      if (r.url.pathname.endsWith('/rpc/mark_read')) { barred = true; return json({ code: '28000', message: 'this account is banned', hint: 'kayfabb.barred' }, 401); }
      return undefined;
    });
    await h.api.verifyCode('a@b.c', '123456');
    const heard = vi.fn();
    h.api.onSession(heard);
    await new Promise((r) => setTimeout(r, 30));
    heard.mockClear();
    await h.api.markRead(T, 3, null);
    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith({ signedIn: true, account: A, bar: { until: null }, conductAccepted: true }));
  });

  it('an edge function answer carrying the hint kayfabb.barred reloads the session the same way', async () => {
    let barred = false;
    const h = signedIn((r) => {
      if (r.url.pathname.endsWith('/rpc/my_bar')) return json(barred ? { kind: 'suspended', until: '2099-01-01T00:00:00+00:00' } : null);
      if (r.url.pathname.endsWith('/rpc/conduct_accepted')) return json(true);
      if (r.url.pathname === '/functions/v1/act') { barred = true; return json({ error: 'this account is suspended until 2099-01-01', hint: 'kayfabb.barred' }, 403); }
      return undefined;
    });
    await h.api.verifyCode('a@b.c', '123456');
    const heard = vi.fn();
    h.api.onSession(heard);
    await new Promise((r) => setTimeout(r, 30));
    heard.mockClear();
    const out = await h.api.post(T, B, 'hi', null);
    expect(out.ok).toBe(false);
    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith({ signedIn: true, account: A, bar: { until: '2099-01-01T00:00:00+00:00' }, conductAccepted: true }));
  });
});

describe('the face a list row carries: the square avatar as a URL, null where there is none or the column is missing', () => {
  const KEY = 'a1b2/square.webp';
  const AVATAR = `${URL_}/storage/v1/object/public/avatars/${KEY}`;
  /** A row with its avatar, with the column null, and with no column at all (a client that lands before the migration). */
  const THREE = (base: Record<string, unknown>) => [{ ...base, avatar_square: KEY }, { ...base, avatar_square: null }, base];
  const ANSWERS = [AVATAR, null, null];
  const AWARD = { award: A, trophy: 'pet', name: 'Pet', art: null, sprite: null, belt: false, character: B, to: 'Bea', by: 'an admin', at: '2026-10-01T00:00:00+00:00', line: null, reversed: false };
  const HIT = { act: A, thread: T, title: 'Mario Kart', board: C, board_slug: 'general', board_name: 'General', seq: 3, page: 2, character: B, name: 'Bea', created_at: '2026-10-01T10:00:00+00:00', snippet: 'a <<banana>> day', cards: [] };
  const QUERY = { q: 'banana', author: null, board: null, fromAt: null, toAt: null, titlesOnly: false, sort: null, perPage: null } as const;

  it('standingsPage and resultsPage: each row carries its face', async () => {
    const standing = THREE({ character: B, name: 'Bea', standing: 300, place: 1 });
    const result = THREE({ character: B, name: 'Bea', place: 1, standing: 300, shown: [] });
    expect(await Promise.all(standing.map(async (row) => (await harness(() => json([row])).api.standingsPage(0, 50))[0]?.face))).toEqual(ANSWERS);
    expect(await Promise.all(result.map(async (row) => (await harness(() => json([row])).api.resultsPage(1, 1))[0]?.face))).toEqual(ANSWERS);
  });

  it('seasonPage: the standings tab and the results tab carry their faces', async () => {
    const [withKey, nullKey, missing] = THREE({ character: B, name: 'Bea', standing: 300, place: 1 });
    const live = await Promise.all([withKey, nullKey, missing].map(async (row) => {
      const page = await harness(() => json({ season: null, finished: [], page: 1, standings: [row], size: 1, reveals: [], turns: [] })).api.seasonPage(null, null, null, 1);
      return page?.tab === 'standings' ? page.standings[0]?.face : 'not the standings';
    }));
    expect(live).toEqual(ANSWERS);
    const [rWith, rNull, rMissing] = THREE({ character: B, name: 'Bea', place: 1, standing: 300, shown: [] });
    const done = await Promise.all([rWith, rNull, rMissing].map(async (row) => {
      const page = await harness(() => json({ season: null, finished: [], page: 1, place: null, results: [row] })).api.seasonPage('results', 1, null, 1);
      return page?.tab === 'results' ? page.results[0]?.face : 'not the results';
    }));
    expect(done).toEqual(ANSWERS);
  });

  it('season news: the podium, the debuts, the Turns of a tally and the Turns of a roster entry each carry their faces', async () => {
    const [podiumWith, podiumNull, podiumMissing] = THREE({ character: B, name: 'Bea', place: 1, standing: 300, shown: [] });
    const [debutWith, debutNull, debutMissing] = THREE({ character: B, name: 'Bea', class: 'face', was: null });
    const [turnWith, turnNull, turnMissing] = THREE({ character: B, name: 'Bea', class: 'heel', was: 'face' });
    const tally = (detail: Record<string, unknown>) => ({ kind: 'tally', act: A, thread: T, seq: 3, at: '2026-10-26T08:00:00Z', season: 2, name: null, quote: null, count: 3, detail });
    const h = harness(() => rows([
      { kind: 'results', act: null, thread: null, seq: null, at: '2026-10-28T12:00:00Z', season: 1, name: null, quote: null, count: 3, detail: { top: [podiumWith, podiumNull, podiumMissing] } },
      tally({ debuts: [debutWith, debutNull, debutMissing], turns: [turnWith, turnNull, turnMissing] }),
      { kind: 'roster', act: A, thread: T, seq: 4, at: '2026-10-27T08:00:00Z', season: 2, name: null, quote: null, count: 3, detail: { turns: [turnWith, turnNull, turnMissing] } },
    ]));
    const news = await h.api.seasonNews();
    expect(news[0]?.top.map((t) => t.face)).toEqual(ANSWERS);
    expect(news[1]?.debuts.map((t) => t.face)).toEqual(ANSWERS);
    expect(news[1]?.turns.map((t) => t.face)).toEqual(ANSWERS);
    expect(news[2]?.turns.map((t) => t.face)).toEqual(ANSWERS);
    const tab = await harness(() => json({ season: null, news: [tally({ debuts: [debutWith], turns: [] })] })).api.seasonPage('news', null, null, null);
    expect(tab?.tab === 'news' ? tab.news[0]?.debuts[0]?.face : 'not the news').toBe(AVATAR);
  });

  it('adminAwards: beside the face, every other field is as the read gave it', async () => {
    const got = await harness((r) => (r.url.pathname.endsWith('/rpc/admin_awards') ? json({ awards: [{ ...AWARD, line: 'For the banana.', avatar_square: KEY }], kinds: [], more: false }) : undefined)).api.adminAwards();
    expect(got.ok && got.value.awards).toEqual([{ ...AWARD, line: 'For the banana.', face: AVATAR }]);
  });

  it('a season news answer that is no list is no news', async () => {
    expect(await harness(() => json({})).api.seasonNews()).toEqual([]);
  });

  it('searchThreads: a count that ends in + says there were more, and one that does not says there were not', async () => {
    const more = await Promise.all(['100+', '7'].map(async (matches) => {
      const page = await harness((r) => (r.url.pathname.endsWith('/rpc/search_threads') ? json({ count: 1, more: false, pooled: false, results: [{ ...HIT, matches }], next: null }) : json({}, 404))).api.searchThreads(QUERY);
      return [page.results[0]?.matches, page.results[0]?.matchesMore];
    }));
    expect(more).toEqual([[100, true], [7, false]]);
  });

  it('adminAwards: each award carries the face of the character it went to', async () => {
    const got = await Promise.all(THREE(AWARD).map((row) => harness((r) => (r.url.pathname.endsWith('/rpc/admin_awards') ? json({ awards: [row], kinds: [], more: false }) : undefined)).api.adminAwards()));
    expect(got.map((g) => (g.ok ? g.value.awards[0]?.face : 'refused'))).toEqual(ANSWERS);
  });

  it('searchPosts and searchThreads: each hit carries the face of its character', async () => {
    const posts = await Promise.all(THREE(HIT).map((row) => harness((r) => (r.url.pathname.endsWith('/rpc/search_posts') ? json({ count: 1, more: false, pooled: false, results: [row], next: null }) : json({}, 404))).api.searchPosts(QUERY)));
    expect(posts.map((p) => p.results[0]?.face)).toEqual(ANSWERS);
    const threads = await Promise.all(THREE({ ...HIT, matches: 1, matches_more: false }).map((row) => harness((r) => (r.url.pathname.endsWith('/rpc/search_threads') ? json({ count: 1, more: false, pooled: false, results: [row], next: null }) : json({}, 404))).api.searchThreads(QUERY)));
    expect(threads.map((p) => p.results[0]?.face)).toEqual(ANSWERS);
  });
});

describe('the Pound', () => {
  const AT = '2026-12-01T10:00:00+00:00';
  const PLACED = { character: B, at: AT, act: C };
  const LETTER = { letter: A, character: B, name: 'Ann', class: 'heel', price: 50, at: AT, closes_at: '2026-12-02T10:00:00+00:00', ruled_at: null, outcome: 'waiting', refunded: false };
  const POUND = { act: null, kind: 'reclaimWaits', character: B, name: 'Ann', at: AT, why: null };
  const LETTER_ROW = { letter: A, character: B, name: 'Ann', class: 'heel', price: 50, at: AT, closesAt: '2026-12-02T10:00:00+00:00', ruledAt: null, outcome: 'waiting', refunded: false };
  const POUND_ROW = { act: null, kind: 'reclaimWaits', character: B, name: 'Ann', at: AT, why: null };
  const empty = (r: Rec) => (r.url.pathname.startsWith(`${REST}/rpc/`) ? json(null) : rows([]));

  it('gives up, reclaims and writes a letter through act, and reads the thread from the give-up\'s Act', async () => {
    const h = harness((r) => {
      if (r.url.pathname !== '/functions/v1/act') return undefined;
      const action = (r.body as { action: string }).action;
      if (action === 'giveUp') return json({ act: { ...ACT_ROW, kind: 'give_up' }, thread: null });
      if (action === 'reclaim') return json({ waits: true, closes_at: AT });
      return json({ letter: A, closes_at: AT, balance: 120 });
    });
    expect(await h.api.giveUp(B)).toEqual({ ok: true, value: { thread: T } });
    expect(await h.api.reclaim(B)).toEqual({ ok: true, value: { waits: true } });
    expect(await h.api.writeLetter(B, 'heel', 'Please.')).toEqual({ ok: true, value: { closesAt: AT, balance: 120 } });
    expect(h.log.map((r) => asked(r.body))).toEqual([{ action: 'giveUp', character: B }, { action: 'reclaim', character: B }, { action: 'writeLetter', character: B, class: 'heel', text: 'Please.' }]);
  });

  it('says a reclaim that landed does not wait', async () => {
    const h = harness(() => json({ waits: false, act: ACT_ROW, thread: null }));
    expect(await h.api.reclaim(B)).toEqual({ ok: true, value: { waits: false } });
  });

  it('reads placements from placements_public for the characters asked, oldest first, and nothing for none', async () => {
    const h = harness((r) => (r.url.pathname === `${REST}/placements_public` ? rows([PLACED]) : empty(r)));
    expect(await h.api.placements([B])).toEqual([{ act: C, character: B, at: AT }]);
    const q = h.to('placements_public')[0]!.url.searchParams;
    expect([q.get('select'), q.get('character'), q.get('order')]).toEqual(['act,character,at', `in.(${B})`, 'at.asc']);
    expect(await h.api.placements([])).toEqual([]);
    expect(h.to('placements_public')).toHaveLength(1);
  });

  it('answers two placements that landed at once by their Acts, whichever the server sent first', async () => {
    const h = harness((r) => (r.url.pathname === `${REST}/placements_public` ? rows([{ ...PLACED, act: D }, PLACED]) : empty(r)));
    expect((await h.api.placements([B])).map((p) => p.act)).toEqual([C, D]);
  });

  it('reads a page of the Pound from pound_page by its cursor', async () => {
    const mask = { id: B, name: 'Ann', pronouns: null, tagline: 'Woof', standing: 12, since: AT, file: { closes_at: '2026-12-02T10:00:00+00:00', full: true } };
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/pound_page') ? json({ masks: [mask, { ...mask, id: C, file: null }, { ...mask, id: A, file: { ...mask.file, full: false } }], next: { at: AT, id: C } }) : undefined));
    const page = await h.api.poundPage({ at: AT, id: D });
    expect(h.to('rpc/pound_page')[0]?.body).toEqual({ before_at: AT, before_id: D });
    const shown = { id: B, name: 'Ann', pronouns: ENGINE_DEFAULT_PRONOUNS, tagline: 'Woof', standing: 12, since: AT, file: { closesAt: '2026-12-02T10:00:00+00:00', full: true } };
    expect(page).toEqual({ masks: [shown, { ...shown, id: C, file: null }, { ...shown, id: A, file: { ...shown.file, full: false } }], next: { at: AT, id: C } });
    await h.api.poundPage(null);
    expect(h.to('rpc/pound_page')[1]?.body).toEqual({ before_at: null, before_id: null });
    expect((await harness(() => json({ masks: [], next: null })).api.poundPage(null)).next).toBeNull();
  });

  it('carries my_characters\' Pound columns, each absent while null or false', async () => {
    const row = { id: B, name: 'Ann', class: 'heel', class_since: AT };
    const held = { in_pound_since: AT, file_closes_at: '2026-12-02T10:00:00+00:00', reclaim_waits: true, take_back_opens_at: '2026-12-04T10:00:00+00:00', give_up_opens_at: '2026-12-08T10:00:00+00:00' };
    const h = harness((r) => (r.url.pathname === `${REST}/my_characters` ? rows([{ ...row, ...held }, { ...row, id: C, in_pound_since: null, file_closes_at: null, reclaim_waits: false, take_back_opens_at: null, give_up_opens_at: null }]) : undefined));
    const [waiting, free] = await h.api.myCharacters();
    expect(waiting).toMatchObject({ inPoundSince: AT, fileClosesAt: held.file_closes_at, reclaimWaits: true, takeBackOpensAt: held.take_back_opens_at, giveUpOpensAt: held.give_up_opens_at });
    for (const key of ['inPoundSince', 'fileClosesAt', 'reclaimWaits', 'takeBackOpensAt', 'giveUpOpensAt']) expect(free, key).not.toHaveProperty(key);
  });

  it('passes the settings\' poundWaits, and has none where the view holds none', async () => {
    const waits = { takeBack: { unit: 'day', count: 3 } };
    expect((await harness(() => rows([{ settings: { poundWaits: waits } }])).api.settings()).poundWaits).toEqual(waits);
    expect(await harness(() => rows([{ settings: {} }])).api.settings()).not.toHaveProperty('poundWaits');
  });

  it('reads placements from each page that carries them, and none from a payload without', async () => {
    const person = { character: { id: B, name: 'Ann' }, profile: null, posts: 1, standing: 0, reveals: [], turns: [] };
    const thread = { summary: THREAD_ROW, page: 1, acts: [], plays: [], above: [] };
    const run = async (placements: unknown[] | undefined) => {
      const extra = placements === undefined ? {} : { placements };
      const h = harness((r) => {
        const fn = r.url.pathname.replace(`${REST}/rpc/`, '');
        if (fn === 'thread_page') return json({ ...thread, people: [{ ...person, ...extra }] });
        if (fn === 'profile_page' || fn === 'record_page') return json({ character: { id: B, name: 'Ann' }, ...extra });
        if (fn === 'my_characters_page') return json({ characters: [{ id: B, name: 'Ann', ...extra }] });
        if (fn === 'season_page') return json({ standings: [], ...extra });
        return undefined;
      });
      return [
        (await h.api.threadPage(T, { page: 1 }, 20, []))!.people[0]!.placements, (await h.api.profilePage(B))!.placements, (await h.api.recordPage(B, 'all', 1))!.placements,
        (await h.api.myCharactersPage()).placements, ((await h.api.seasonPage('standings', null, null, 1)) as unknown as { placements: unknown }).placements,
      ];
    };
    for (const got of await run([PLACED])) expect(got).toEqual([{ act: C, character: B, at: AT }]);
    for (const got of await run(undefined)) expect(got).toEqual([]);
  });

  it('merges the placements of the player\'s characters by when each landed, and by Act where two landed at once', async () => {
    const at = (day: number) => `2026-12-0${day}T10:00:00+00:00`;
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/my_characters_page') ? json({ characters: [
      { id: B, name: 'Ann', placements: [{ act: D, character: B, at: at(2) }, { act: A, character: B, at: at(3) }] },
      { id: C, name: 'Bob', placements: [{ act: B, character: C, at: at(1) }, { act: C, character: C, at: at(2) }] },
    ] }) : undefined));
    expect((await h.api.myCharactersPage()).placements.map((p) => p.act)).toEqual([B, C, D, A]);
  });

  it('says on the season\'s standings which characters wait in the Pound', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/season_page') ? json({ standings: [{ character: B, name: 'Ann', standing: 1, place: 1, in_pound: true }, { character: C, name: 'Al', standing: 0, place: 2, in_pound: false }] }) : undefined));
    const page = (await h.api.seasonPage('standings', null, null, 1)) as unknown as { standings: object[] };
    expect(page.standings[0]).toMatchObject({ inPound: true });
    expect(page.standings[1]).not.toHaveProperty('inPound');
  });

  it('carries log_page\'s letters and pound, without a letter\'s words, and an older payload without them has neither', async () => {
    const doc = (sources: object) => harness((r) => (r.url.pathname.endsWith('/rpc/log_page')
      ? json({ sources: { ledger: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], draws: [], wallsDrawn: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], duels: [], falls: [], groupMoves: [], reports: [], appeals: [], cosmetics: [], ...sources }, shares: [] })
      : empty(r))).api.logPage(null);
    const page = await doc({ letters: [{ ...LETTER, body: 'My words.' }], pound: [POUND, { ...POUND, kind: 'reclaimDropped', act: C, why: 'full' }, { ...POUND, why: 'nonsense' }] });
    expect(page.log.letters).toEqual([LETTER_ROW]);
    expect(page.log.pound).toEqual([POUND_ROW, { ...POUND_ROW, kind: 'reclaimDropped', act: C, why: 'full' }, POUND_ROW]);
    const older = await doc({});
    expect(older.log).not.toHaveProperty('letters');
    expect(older.log).not.toHaveProperty('pound');
  });

  describe('a ban and a bar, for whoever holds the character now', () => {
    const BAN = { ban: 'b1', at: AT, until: '2099-01-01T00:00:00+00:00', days: 3, rule: 'Rule 2', appealed: true };
    const apology = (state: string, at: string) => ({ state, at, next_at: '2099-01-02T00:00:00+00:00' });
    const punished = (bans: object[], bars: object[], own: object[] = []) => harness((r) => {
      if (r.url.pathname.endsWith('/rpc/punishments_now')) return json({ bans, bars });
      if (r.url.pathname.endsWith('/rpc/my_apologies')) return json(own);
      return undefined;
    });

    it('takes the ban that ends last, with whether it was appealed', async () => {
      const h = punished([BAN, { ...BAN, ban: 'b2', until: '2098-01-01T00:00:00+00:00' }], []);
      expect(await h.api.myBan(B)).toEqual({ ban: 'b1', character: B, until: BAN.until, days: 3, rule: 'Rule 2', appealed: true });
      expect(h.to('rpc/punishments_now')[0]?.body).toEqual({ in_character: B });
      expect(await punished([{ ...BAN, appealed: false, rule: null }], []).api.myBan(B)).toMatchObject({ appealed: false, rule: null });
      expect(await punished([], []).api.myBan(B)).toBeNull();
    });

    it('takes the move\'s bar, its apologies and the caller\'s own that could not be judged, newest first', async () => {
      const bars = [{ move: C, appealed: false, apologies: [] }, { move: A, appealed: true, apologies: [apology('pending', '2026-12-03T00:00:00+00:00'), apology('rejected', '2026-12-01T00:00:00+00:00')] }];
      const h = punished([], bars, [
        { move_act: A, state: 'returned', created_at: '2026-12-02T00:00:00+00:00', next_at: null },
        { move_act: C, state: 'returned', created_at: '2026-12-04T00:00:00+00:00', next_at: null },
        { move_act: A, state: 'pending', created_at: '2026-12-03T00:00:00+00:00', next_at: null },
      ]);
      expect(await h.api.barState(B, A)).toEqual({
        appealed: true,
        apologies: [
          { move: A, state: 'pending', at: '2026-12-03T00:00:00+00:00', nextAt: '2099-01-02T00:00:00+00:00' },
          { move: A, state: 'returned', at: '2026-12-02T00:00:00+00:00', nextAt: null },
          { move: A, state: 'rejected', at: '2026-12-01T00:00:00+00:00', nextAt: '2099-01-02T00:00:00+00:00' },
        ],
      });
      expect(h.to('rpc/punishments_now')[0]?.body).toEqual({ in_character: B });
      expect(h.to('rpc/my_apologies')[0]?.body).toEqual({ in_character: B });
      expect(await h.api.barState(B, D)).toEqual({ apologies: [], appealed: false });
      expect(await h.api.barState('not an id', A)).toEqual({ apologies: [], appealed: false });
    });

    it('shows an adopter nothing of the last player\'s apology that could not be judged', async () => {
      /* punishments_now leaves `returned` out, and my_apologies answers the caller their own rows alone: the adopter has none. */
      const h = punished([], [{ move: A, appealed: false, apologies: [] }], []);
      expect(await h.api.barState(B, A)).toEqual({ apologies: [], appealed: false });
    });
  });

  it('knows the agency as an office of its own, which a move by no other office reads as', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/characters_public') ? rows([{ id: B, name: 'Pound', joined: '2026-10-01', staff: 'the-agency', office: 'agency' }, { id: C, name: 'X', joined: '2026-10-01', staff: 'x', office: 'chief' }]) : rows([])));
    const [a, x] = await h.api.characters([B, C]);
    expect(a?.office).toBe('agency');
    expect(x?.office).toBeUndefined();
  });
});

describe('one press is sent again, quietly', () => {
  const PRESS = '77777777-7777-4777-8777-777777777777';
  type Who = { readonly id: string; readonly token: string } | null;
  const ME: Who = { id: 'u-1', token: 'token-1' };

  /** A session that is `held.who` whenever it is asked, as another tab's sign-in would change it between tries. */
  function pressing(replies: readonly (Response | Error)[], onWait: (n: number, held: { who: Who }) => void = () => {}, answering?: () => Promise<Response>) {
    const held: { who: Who } = { who: ME };
    let stalled = false;
    const sent: { readonly body: Record<string, unknown>; readonly bearer: string | null; readonly keepalive: boolean }[] = [];
    const waits: number[] = [];
    const heard = new Map<string, (m: { payload: unknown }) => void>();
    const client = {
      auth: {
        getSession: async () => { if (stalled) await new Promise(() => {}); return { data: { session: held.who ? { access_token: held.who.token, user: held.who.id === '' ? null : { id: held.who.id } } : null } }; },
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      },
      channel: () => ({ on: (_t: string, f: { event: string }, cb: (m: { payload: unknown }) => void) => { heard.set(f.event, cb); }, subscribe() {} }),
      realtime: { setAuth: async () => {} },
      removeChannel: async () => {},
    };
    const fetchFake = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent.push({ body: JSON.parse(String(init?.body)) as Record<string, unknown>, bearer: new Headers(init?.headers).get('authorization'), keepalive: init?.keepalive === true });
      if (answering) return answering();
      const reply = replies[Math.min(sent.length, replies.length) - 1]!;
      if (reply instanceof Error) throw reply;
      return reply.clone();
    }) as typeof fetch;
    const api = createSupabaseApi({
      url: URL_, publishableKey: PUBLISHABLE, settingsFallback: FALLBACK, client: client as never, fetch: fetchFake,
      wait: async (ms) => { waits.push(ms); onWait(waits.length, held); },
    });
    return { api, sent, waits, held, stall: () => { stalled = true; } };
  }
  const gone = new TypeError('network');
  const press = (api: KayfaApi) => api.post(T, B, 'hi', null);

  it('hands each press over as it is made, under the id it posts and leaves unanswered', async () => {
    const h = pressing([json(ACT_ROW), gone]);
    const heard: Unanswered[] = [];
    const stop = h.api.onPress((p) => heard.push(p));
    const one = press(h.api);
    expect(heard).toEqual([{ request: expect.any(String), action: 'post', at: expect.any(Number) }]);
    await one;
    const lostOne = await press(h.api);
    expect(heard.map((p) => p.request)).toEqual([h.sent[0]!.body['request'], h.sent[1]!.body['request']]);
    expect(!lostOne.ok && lostOne.unanswered).toEqual(heard[1]);
    stop();
    await press(h.api);
    expect(heard).toHaveLength(2);
  });

  it.each([
    ['a play', (api: KayfaApi) => api.playCard('a', A, B, {}, '')],
    ['a keepalive reaction', (api: KayfaApi) => api.react(A, B, 'fire', { keepalive: true })],
    ['a trade', (api: KayfaApi) => api.withdrawOffer(A)],
  ])('hands %s over before the method awaits', (_what, make) => {
    const h = pressing([gone]);
    const heard: Unanswered[] = [];
    h.api.onPress((p) => heard.push(p));
    void make(h.api);
    expect(heard).toHaveLength(1);
  });

  it('hands over nothing for a press found offline', async () => {
    const h = pressing([json(ACT_ROW)]);
    const heard = vi.fn();
    h.api.onPress(heard);
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      expect(await press(h.api)).toMatchObject({ ok: false, notSent: true });
      expect(heard).not.toHaveBeenCalled();
    } finally {
      online.mockRestore();
    }
  });

  it('a later try carries the token the session holds then', async () => {
    const h = pressing([gone, json(ACT_ROW)], (_n, held) => { held.who = { id: 'u-1', token: 'token-2' }; });
    expect(await press(h.api)).toEqual({ ok: true, value: ACT });
    expect(h.sent.map((s) => s.bearer)).toEqual(['Bearer token-1', 'Bearer token-2']);
  });

  it.each([['another account signed in', { id: 'u-2', token: 'theirs' }], ['the account signed out', null]] as const)('nothing is posted once %s, and the press stays unanswered', async (_what, then) => {
    const h = pressing([gone], (_n, held) => { held.who = then; });
    const answer = await press(h.api);
    expect(h.sent).toHaveLength(1);
    expect(h.waits).toEqual([1000, 2000, 3000, 4000]);
    expect(answer).toMatchObject({ ok: false, uncertain: true, unanswered: { request: h.sent[0]!.body['request'], action: 'post' } });
    expect((answer as { error: string }).error).toBe(LOST_ANSWER);
  });

  it('the press is posted again once its own account is back', async () => {
    const h = pressing([gone, json(ACT_ROW)], (n, held) => { held.who = n === 1 ? { id: 'u-2', token: 'theirs' } : ME; });
    expect(await press(h.api)).toEqual({ ok: true, value: ACT });
    expect(h.sent.map((s) => s.bearer)).toEqual(['Bearer token-1', 'Bearer token-1']);
    expect(h.waits).toEqual([1000, 2000]);
  });

  it('a session that names no user still presses, and sends again, with its token', async () => {
    const h = pressing([gone, json(ACT_ROW)]);
    h.held.who = { id: '', token: 'token-1' };
    expect(await press(h.api)).toEqual({ ok: true, value: ACT });
    expect(h.sent.map((s) => s.bearer)).toEqual(['Bearer token-1', 'Bearer token-1']);
  });

  it.each([['lost', gone], ['a 503', json({ error: 'busy' }, 503)]] as const)('a keepalive press is sent once when %s, and is unanswered', async (_what, reply) => {
    const h = pressing([reply]);
    const answer = await h.api.react(A, B, 'fire', { keepalive: true });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]!.keepalive).toBe(true);
    expect(h.waits).toEqual([]);
    expect(answer).toMatchObject({ ok: false, uncertain: true, unanswered: { request: h.sent[0]!.body['request'], action: 'react' } });
  });

  /** The page closes, or is put away with a way back. */
  const hide = () => window.dispatchEvent(new Event('pagehide'));

  it.each([['between two tries', 1], ['between two later tries', 3]] as const)('a reaction %s goes once more as the page closes: at once, by keepalive, under its own id, as a copy', async (_what, when) => {
    let after = -1;
    const h = pressing([gone], (n) => { if (n === when) { hide(); after = h.sent.length; } });
    const answer = await h.api.react(A, B, 'fire');
    /* Counted as the event returns: a page that closes gives no later turn. */
    expect(after).toBe(when + 1);
    expect(h.sent[when]).toEqual({ body: { ...h.sent[0]!.body, again: true }, bearer: 'Bearer token-1', keepalive: true });
    expect(h.sent.filter((s) => s.keepalive)).toHaveLength(1);
    expect(answer).toMatchObject({ unanswered: { request: h.sent[0]!.body['request'] } });
  });

  it('a reaction whose first try has no answer yet goes once more as the page closes', async () => {
    let answer: (r: Response) => void = () => {};
    const h = pressing([], undefined, () => new Promise<Response>((r) => { answer = r; }));
    const pressed = h.api.react(A, B, 'fire');
    await vi.waitFor(() => expect(h.sent).toHaveLength(1));
    hide();
    expect(h.sent).toHaveLength(2);
    expect(h.sent[1]).toEqual({ body: { ...h.sent[0]!.body, again: true }, bearer: 'Bearer token-1', keepalive: true });
    answer(json({ act: A, tally: { fire: 1 } }));
    void pressed;
  });

  it('a reaction whose session is still being read goes as the page closes, as the session last seen', async () => {
    const h = pressing([json({ act: A, tally: { fire: 1 } })]);
    await h.api.react(A, B, 'fire');
    h.stall();
    void h.api.react(A, B, 'up');
    hide();
    expect(h.sent).toHaveLength(2);
    expect(h.sent[1]).toMatchObject({ body: { kind: 'up', again: true }, bearer: 'Bearer token-1', keepalive: true });
  });

  it('a reaction whose every try never ran is not told so where a copy went as the page was put away and came back', async () => {
    const h = pressing([json({ error: NOT_RUN, sent: false }, 500)], (n) => { if (n === 1) hide(); });
    expect(await h.api.react(A, B, 'fire')).toMatchObject({ ok: false, error: LOST_ANSWER, uncertain: true, unanswered: { action: 'react' } });
  });

  it.each([['half a minute goes no more', 30_000, 1], ['less goes once more', 25_000, 2]] as const)('a reaction whose try has been out for %s as the page closes', async (_what, passed, sends) => {
    const h = pressing([], undefined, () => new Promise<Response>(() => {}));
    void h.api.react(A, B, 'fire');
    await vi.waitFor(() => expect(h.sent).toHaveLength(1));
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + passed);
    try { hide(); } finally { clock.mockRestore(); }
    expect(h.sent).toHaveLength(sends);
  });

  it('a reaction that has its answer does not go again as the page closes', async () => {
    const h = pressing([gone, json({ act: A, tally: { fire: 1 } })]);
    expect((await h.api.react(A, B, 'fire')).ok).toBe(true);
    hide();
    expect(h.sent).toHaveLength(2);
  });

  it('a reaction that has given up does not go again as the page closes', async () => {
    const h = pressing([gone]);
    expect((await h.api.react(A, B, 'fire')).ok).toBe(false);
    hide();
    expect(h.sent).toHaveLength(5);
  });

  it.each([['another account signed in', { id: 'u-2', token: 'theirs' }], ['the account signed out', null]] as const)('a reaction does not go as the page closes once %s', async (_what, then) => {
    const h = pressing([gone], (n, held) => { if (n === 1) held.who = then; if (n === 2) hide(); });
    await h.api.react(A, B, 'fire');
    expect(h.sent).toHaveLength(1);
  });

  it('a reaction already sent by keepalive, and a press that is no reaction, do not go again as the page closes', async () => {
    const h = pressing([gone], (n) => { if (n === 1) hide(); });
    const closing = h.api.react(A, B, 'fire', { keepalive: true });
    hide();
    await closing;
    expect(h.sent).toHaveLength(1);
    await press(h.api);
    expect(h.sent.slice(1).some((s) => s.keepalive)).toBe(false);
  });

  it('a reaction pressed again since does not go as the page closes for the older press', async () => {
    const h = pressing([gone], (n) => { if (n === 1) { void h.api.react(A, B, 'fire', { keepalive: true }); hide(); } });
    await h.api.react(A, B, 'fire');
    expect(h.sent.filter((s) => s.body['request'] === h.sent[0]!.body['request'])).toHaveLength(1);
  });

  it('a keepalive press the server says it never ran is not sent', async () => {
    const h = pressing([json({ error: NOT_RUN, sent: false }, 503)]);
    expect(await h.api.react(A, B, 'fire', { keepalive: true })).toEqual({ ok: false, error: NOT_RUN, notSent: true });
    expect(h.sent).toHaveLength(1);
  });

  it('does not say it did not go through when an earlier try may have', async () => {
    const h = pressing([gone, json({ error: NOT_RUN, sent: false }, 503)]);
    expect(await press(h.api)).toMatchObject({ ok: false, uncertain: true, error: LOST_ANSWER });
  });

  it('makes its id and waits by the browser where no secure context gives randomUUID and no wait is given', async () => {
    vi.useFakeTimers();
    const randomUUID = vi.spyOn(crypto, 'randomUUID').mockImplementation(() => { throw new Error('not a secure context'); });
    try {
      let n = 0;
      const sent: unknown[] = [];
      const fetchFake = (async (_input: RequestInfo | URL, init?: RequestInit) => {
        sent.push(JSON.parse(String(init?.body)));
        if (++n === 1) throw gone;
        return json(ACT_ROW);
      }) as typeof fetch;
      const api = createSupabaseApi({ url: URL_, publishableKey: PUBLISHABLE, settingsFallback: FALLBACK, fetch: fetchFake });
      const pending = press(api);
      await vi.advanceTimersByTimeAsync(999);
      expect(sent).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toEqual({ ok: true, value: ACT });
      expect((sent[0] as { request: string }).request).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
    } finally {
      randomUUID.mockRestore();
      vi.useRealTimers();
    }
  });

  it('settles every action of the once set into its own value, never the raw answer', async () => {
    for (const action of ONCE) {
      const h = pressing([json({ did: 'landed', answer: { probe: 'raw' } })]);
      const answer = await h.api.settle({ request: PRESS, action, at: 0 }).catch(() => 'mapped');
      expect(answer, action).not.toEqual({ ok: true, value: { did: 'landed', value: { probe: 'raw' } } });
    }
  });

  it('settles an action it does not know, kept by another build, into the raw answer', async () => {
    for (const action of ['notYetBuilt', 'toString']) {
      const h = pressing([json({ did: 'landed', answer: { probe: 'raw' } })]);
      expect(await h.api.settle({ request: PRESS, action, at: 0 })).toEqual({ ok: true, value: { did: 'landed', value: { probe: 'raw' } } });
    }
  });

  it('settles once: no id of its own, no second try, and offline sends nothing', async () => {
    const h = pressing([gone]);
    const answer = await h.api.settle({ request: PRESS, action: 'post', at: 0 });
    expect(h.sent.map((s) => s.body)).toEqual([{ action: 'settle', request: PRESS }]);
    expect(h.waits).toEqual([]);
    expect(answer).toEqual({ ok: false, error: LOST_ANSWER, uncertain: true });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      expect(await h.api.settle({ request: PRESS, action: 'post', at: 0 })).toMatchObject({ notSent: true });
      expect(h.sent).toHaveLength(1);
    } finally {
      vi.restoreAllMocks();
    }
  });

  /* #2633: the last word on a press is the function's own answer; what stands in front of it, or a session it did not know, says nothing of the press. */
  it.each([404, 408, 429])('a gateway\'s %i to a settle, as a page or as JSON, is uncertain', async (status) => {
    for (const reply of [new Response('<html><body>no</body></html>', { status, headers: { 'content-type': 'text/html' } }), json({ code: status, message: 'no' }, status)]) {
      expect(await pressing([reply]).api.settle({ request: PRESS, action: 'post', at: 0 })).toEqual({ ok: false, error: LOST_ANSWER, uncertain: true });
    }
  });

  it('a refused session, and a 200 that is a page, leave a settle uncertain', async () => {
    for (const reply of [json({ error: 'sign in to act' }, 401), new Response('<html></html>', { status: 200 })]) {
      expect(await pressing([reply]).api.settle({ request: PRESS, action: 'post', at: 0 })).toEqual({ ok: false, error: LOST_ANSWER, uncertain: true });
    }
  });

  it('a settle refused in the function\'s own words says them, and a 5xx that never ran is not sent', async () => {
    expect(await pressing([json({ error: 'the press names no id', field: 'request' }, 400)]).api.settle({ request: PRESS, action: 'post', at: 0 })).toEqual({ ok: false, error: 'the press names no id', field: 'request' });
    expect(await pressing([json({ error: NOT_RUN, sent: false }, 503)]).api.settle({ request: PRESS, action: 'post', at: 0 })).toEqual({ ok: false, error: NOT_RUN, notSent: true });
  });

  it('a settle answer that says neither is uncertain, and so is a trade it cannot read', async () => {
    expect(await pressing([json({ did: 'perhaps' })]).api.settle({ request: PRESS, action: 'post', at: 0 })).toEqual({ ok: false, error: LOST_ANSWER, uncertain: true });
    for (const action of ['postOffer', 'takeOffer', 'withdrawOffer']) {
      expect(await pressing([json({ did: 'landed', answer: {} })]).api.settle({ request: PRESS, action, at: 0 }), action).toEqual({ ok: false, error: LOST_ANSWER, uncertain: true });
    }
  });

  describe('no copy is posted once 30 seconds have passed since the press', () => {
    /** The press, posted by a page whose first wait ends `ms` after it, all told; every later one takes no time. */
    async function after(ms: number) {
      const clock = vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
      try {
        const h = pressing([gone], (n) => { if (n === 1) clock.mockReturnValue(1_800_000_000_000 + ms); });
        return { answer: await press(h.api), sent: h.sent, waits: h.waits };
      } finally {
        clock.mockRestore();
      }
    }

    it('a millisecond before, the tries go on', async () => {
      expect((await after(29_999)).sent).toHaveLength(5);
    });

    it('from then, the press ends as after the fifth try', async () => {
      const { answer, sent } = await after(30_000);
      expect(sent).toHaveLength(1);
      expect(answer).toEqual({ ok: false, error: LOST_ANSWER, uncertain: true, unanswered: { request: sent[0]!.body['request'], action: 'post', at: 1_800_000_000_000 } });
    });

    it('a try that took that long to fail is not waited after', async () => {
      const clock = vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
      try {
        const waits: number[] = [];
        const api = createSupabaseApi({
          url: URL_, publishableKey: PUBLISHABLE, settingsFallback: FALLBACK, wait: async (ms) => { waits.push(ms); },
          fetch: (async () => { clock.mockReturnValue(1_800_000_030_000); throw gone; }) as typeof fetch,
        });
        expect(await press(api)).toMatchObject({ ok: false, uncertain: true, unanswered: { action: 'post' } });
        expect(waits).toEqual([]);
      } finally {
        clock.mockRestore();
      }
    });

    it('a try already out is waited for past it, and its answer is the answer', async () => {
      const clock = vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
      try {
        const api = createSupabaseApi({
          url: URL_, publishableKey: PUBLISHABLE, settingsFallback: FALLBACK, wait: async () => {},
          fetch: (async () => { clock.mockReturnValue(1_800_000_090_000); return json(ACT_ROW); }) as typeof fetch,
        });
        expect(await press(api)).toEqual({ ok: true, value: ACT });
      } finally {
        clock.mockRestore();
      }
    });
  });

  it('a play whose reply is on a thread nobody listens to is answered as any other', async () => {
    const h = pressing([json({ ...ACT_ROW, kind: 'card', under: { parent: D, play: A, act: { ...ACT_ROW, id: C } } })]);
    expect(await h.api.playCard('line-cutter', B, C, {}, '')).toMatchObject({ ok: true, value: { id: A, kind: 'card' } });
  });

  it('a card an admin ends answers the ending Act and the play', async () => {
    const h = pressing([json({ id: A, play: C, kind: 'card_end' })]);
    expect(await h.api.reverseCard(C)).toEqual({ ok: true, value: { act: A, play: C } });
  });

  it('a sign-in with no answer is posted once and refused plainly, with nothing to settle or look for', async () => {
    const h = pressing([gone]);
    expect(await h.api.requestCode('a@b.c', null, null)).toEqual({ ok: false, error: 'that could not be done right now; try again' });
    expect(h.sent).toHaveLength(1);
  });

  it('a settled play hands its reply to the thread it is on, as the play does', async () => {
    const reply = { ...ACT_ROW, id: C };
    const h = pressing([json({ did: 'landed', answer: { ...ACT_ROW, kind: 'card', under: { parent: D, play: A, act: reply } } })]);
    const under: unknown[] = [];
    h.api.subscribeThread(T, { onUnder: (parent, play, act) => under.push([parent, play, act.id]) });
    const answer = await h.api.settle({ request: PRESS, action: 'playCard', at: 0 });
    expect(under).toEqual([[D, A, C]]);
    expect(answer).toMatchObject({ ok: true, value: { did: 'landed', value: { id: A, kind: 'card' } } });
  });
});

describe('a press is not sent again once a newer one is about the same thing', () => {
  /** The adapter signed out over a fake network: `reply` says what each POST meets, and a wait ends when `tick` is called. */
  function held(reply: (body: Record<string, unknown>, nth: number) => Response | Error | Promise<Response>) {
    const sent: Record<string, unknown>[] = [];
    let waiting: (() => void)[] = [];
    const fetchFake = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      sent.push(body);
      const r = await reply(body, sent.length);
      if (r instanceof Error) throw r;
      return r.clone();
    }) as typeof fetch;
    const api = createSupabaseApi({ url: URL_, publishableKey: PUBLISHABLE, settingsFallback: FALLBACK, fetch: fetchFake, wait: () => new Promise<void>((resolve) => { waiting.push(resolve); }) });
    const settled = () => new Promise<void>((resolve) => { setTimeout(resolve, 0); });
    /** Ends the waits under way, and lets what follows them run; true while there was one. */
    const tick = async (): Promise<boolean> => {
      await settled();
      const now = waiting;
      waiting = [];
      for (const done of now) done();
      await settled();
      return now.length > 0;
    };
    const run = async () => { while (await tick()); };
    return { api, sent, tick, run, settled };
  }
  const gone = new TypeError('network');
  /** How many times the first press was posted when a second was made during its first wait. */
  async function triesOfTheFirst(first: (api: KayfaApi) => Promise<unknown>, second: (api: KayfaApi) => Promise<unknown>): Promise<number> {
    const h = held(() => gone);
    const older = first(h.api).catch(() => undefined);
    await h.settled();
    const newer = second(h.api).catch(() => undefined);
    await h.run();
    await Promise.all([older, newer]);
    const id = h.sent[0]!['request'];
    return h.sent.filter((b) => b['request'] === id).length;
  }

  type Press = (api: KayfaApi) => Promise<unknown>;
  const slot = (id: string) => ({ id, price: 100 }) as never;
  /* For each action of the set: a press, a newer one about the same thing, and newer ones about other things. */
  const things: Record<string, { readonly first: Press; readonly same: Press; readonly others: readonly Press[] }> = {
    startThread: { first: (a) => a.startThread('general', A, 't', 'b'), same: (a) => a.startThread('general', A, 'u', 'c'), others: [(a) => a.startThread('side', A, 't', 'b'), (a) => a.startThread('general', B, 't', 'b')] },
    post: { first: (a) => a.post(T, A, 'x', null), same: (a) => a.post(T, A, 'y', null), others: [(a) => a.post(C, A, 'x', null), (a) => a.post(T, B, 'x', null)] },
    edit: { first: (a) => a.edit(A, B, 'x'), same: (a) => a.edit(A, C, 'y'), others: [(a) => a.edit(D, B, 'x')] },
    spin: { first: (a) => a.spin(A, B, 't', 'x'), same: (a) => a.spin(A, B, 'u', 'y'), others: [(a) => a.spin(C, B, 't', 'x'), (a) => a.spin(A, C, 't', 'x')] },
    apologize: { first: (a) => a.apologize(A, B, 't', 'x'), same: (a) => a.apologize(A, B, 'u', 'y'), others: [(a) => a.apologize(C, B, 't', 'x'), (a) => a.apologize(A, C, 't', 'x')] },
    react: { first: (a) => a.react(A, B, 'fire'), same: (a) => a.react(A, B, 'fire'), others: [(a) => a.react(C, B, 'fire'), (a) => a.react(A, C, 'fire'), (a) => a.react(A, B, 'tea')] },
    castBallot: { first: (a) => a.castBallot(A, B, [0]), same: (a) => a.closePoll(A, B), others: [(a) => a.castBallot(C, B, [0]), (a) => a.castBallot(A, C, [1])] },
    closePoll: { first: (a) => a.closePoll(A, B), same: (a) => a.closePollAsAdmin(A), others: [(a) => a.closePoll(C, B), (a) => a.castBallot(A, B, [0])] },
    closePollAsAdmin: { first: (a) => a.closePollAsAdmin(A), same: (a) => a.closePoll(A, B), others: [(a) => a.closePollAsAdmin(C)] },
    turn: { first: (a) => a.turn(A, 'heel', 'quiet' as never, true, true), same: (a) => a.withdrawTurn(A), others: [(a) => a.withdrawTurn(B), (a) => a.giveUp(A)] },
    announceTurn: { first: (a) => a.announceTurn(A, T, true, true), same: (a) => a.turn(A, 'heel', 'quiet' as never, true, true), others: [(a) => a.announceTurn(B, T, true, true)] },
    withdrawTurn: { first: (a) => a.withdrawTurn(A), same: (a) => a.turn(A, 'heel', 'quiet' as never, true, true), others: [(a) => a.withdrawTurn(B)] },
    unmask: { first: (a) => a.unmask(A, T, 'x'), same: (a) => a.unmask(A, C, 'y'), others: [(a) => a.unmask(B, T, 'x'), (a) => a.writeLetter(A, 'heel', 'x')] },
    writeLetter: { first: (a) => a.writeLetter(A, 'heel', 'x'), same: (a) => a.writeLetter(A, 'face', 'y'), others: [(a) => a.writeLetter(B, 'heel', 'x'), (a) => a.giveUp(A)] },
    buyCard: { first: (a) => a.buyCard(slot(A)), same: (a) => a.buyPack(slot(A)), others: [(a) => a.buyCard(slot(B))] },
    buyPack: { first: (a) => a.buyPack(slot(A)), same: (a) => a.buyCard(slot(A)), others: [(a) => a.buyPack(slot(B))] },
    donate: { first: (a) => a.donate(A, B, 1), same: (a) => a.donate(A, B, 2), others: [(a) => a.donate(C, B, 1), (a) => a.donate(A, C, 1)] },
    postOffer: { first: (a) => a.postOffer([], []), same: (a) => a.postOffer([{ item: 'card', card: 'x', n: 1 }], []), others: [(a) => a.withdrawOffer(A)] },
    takeOffer: { first: (a) => a.takeOffer(A, []), same: (a) => a.takeOffer(A, [[]]), others: [(a) => a.takeOffer(B, []), (a) => a.withdrawOffer(A)] },
    withdrawOffer: { first: (a) => a.withdrawOffer(A), same: (a) => a.withdrawOffer(A), others: [(a) => a.withdrawOffer(B), (a) => a.takeOffer(A, [])] },
    reverseCard: { first: (a) => a.reverseCard(A), same: (a) => a.reverseCard(A), others: [(a) => a.reverseCard(B)] },
    openGift: { first: (a) => a.openGift(A), same: (a) => a.openGift(A), others: [(a) => a.openGift(B)] },
    takeBack: { first: (a) => a.takeBack(B, A), same: (a) => a.takeBack(C, A), others: [(a) => a.takeBack(B, C)] },
    giveUp: { first: (a) => a.giveUp(A), same: (a) => a.reclaim(A), others: [(a) => a.giveUp(B), (a) => a.withdrawTurn(A)] },
    reclaim: { first: (a) => a.reclaim(A), same: (a) => a.giveUp(A), others: [(a) => a.reclaim(B)] },
    playCard: { first: (a) => a.playCard('x', A, B, {}, ''), same: (a) => a.useCard('y', C, B, {}, ''), others: [(a) => a.playCard('x', A, C, {}, ''), (a) => a.playCard('x', A, B, {}, '', 'character', D)] },
    useCard: { first: (a) => a.useCard('x', A, B, {}, ''), same: (a) => a.setCard('y', C, B, {}), others: [(a) => a.useCard('x', A, C, {}, '')] },
    setCard: { first: (a) => a.setCard('x', A, B, {}), same: (a) => a.playCard('y', C, B, {}, ''), others: [(a) => a.setCard('x', A, C, {})] },
    draw: { first: (a) => a.draw(A, B, {}), same: (a) => a.draw(A, B, {}), others: [(a) => a.draw(C, B, {}), (a) => a.draw(A, C, {}), (a) => a.wash(A, B, {})] },
    createCharacter: { first: (a) => a.createCharacter('Bea', 'face'), same: (a) => a.createCharacter('Cy', 'heel'), others: [(a) => a.withdrawTurn(A)] },
  };

  it('has a case for every action of the set but a wash, whose strokes must all land', () => {
    expect([...Object.keys(things), 'wash'].sort()).toEqual([...ONCE].sort());
  });

  it.each(Object.entries(things))('%s: its copies stop for a newer press about the same thing, and for no other', async (_action, { first, same, others }) => {
    expect(await triesOfTheFirst(first, same)).toBe(1);
    for (const [n, other] of others.entries()) expect(await triesOfTheFirst(first, other), `other ${n}`).toBe(5);
  });

  it('a ballot stops for a newer one of the same character, and for either way of closing its poll', async () => {
    const vote: Press = (a) => a.castBallot(A, B, [0]);
    for (const newer of [(a) => a.castBallot(A, B, [1]), (a) => a.closePoll(A, C), (a) => a.closePollAsAdmin(A)] satisfies Press[]) expect(await triesOfTheFirst(vote, newer)).toBe(1);
  });

  it('a newer press stops the older one for good, though it is over before the older one would be posted again', async () => {
    const h = held((b) => (b['action'] === 'castBallot' ? gone : json({})));
    const vote = h.api.castBallot(A, B, [0]).catch(() => undefined);
    await h.settled();
    await h.api.closePoll(A, B).catch(() => undefined);
    await h.run();
    await vote;
    expect(h.sent.map((b) => b['action'])).toEqual(['castBallot', 'closePoll']);
  });

  it('two washes of one surface are both posted again', async () => {
    const wash: Press = (a) => a.wash(A, B, {});
    expect(await triesOfTheFirst(wash, wash)).toBe(5);
  });

  it('the older edit gives up as after a fifth try, and the newer one lands', async () => {
    const h = held((b) => (b['body'] === 'old' ? gone : json(ACT_ROW)));
    const older = h.api.edit(A, B, 'old');
    await h.settled();
    expect(await h.api.edit(A, B, 'new')).toEqual({ ok: true, value: ACT });
    await h.run();
    expect(await older).toEqual({ ok: false, error: LOST_ANSWER, uncertain: true, unanswered: { request: h.sent[0]!['request'], action: 'edit', at: expect.any(Number) } });
    expect(h.sent).toHaveLength(2);
  });

  it('is not sent where every try it made was told the write never ran', async () => {
    const h = held((b) => (b['body'] === 'old' ? json({ error: NOT_RUN, sent: false }, 503) : json(ACT_ROW)));
    const older = h.api.edit(A, B, 'old');
    await h.settled();
    await h.api.edit(A, B, 'new');
    await h.run();
    expect(await older).toEqual({ ok: false, error: NOT_RUN, notSent: true });
  });

  it('a try already out when the newer press is made is still waited for, and its answer is the answer', async () => {
    let answer: (r: Response) => void = () => {};
    const h = held((b, nth) => (nth === 1 ? gone : b['body'] === 'old' ? new Promise<Response>((resolve) => { answer = resolve; }) : json(ACT_ROW)));
    const older = h.api.edit(A, B, 'old');
    await h.tick();
    expect(h.sent).toHaveLength(2);
    await h.api.edit(A, B, 'new');
    answer(json(ACT_ROW));
    expect(await older).toEqual({ ok: true, value: ACT });
  });

  it('a press refused as offline still stops the older one', async () => {
    const h = held(() => gone);
    const older = h.api.edit(A, B, 'old');
    await h.settled();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      expect(await h.api.edit(A, B, 'new')).toMatchObject({ notSent: true });
    } finally {
      vi.restoreAllMocks();
    }
    await h.run();
    await older;
    expect(h.sent).toHaveLength(1);
  });

  it('a keepalive press stops the older one', async () => {
    expect(await triesOfTheFirst((a) => a.react(A, B, 'fire'), (a) => a.react(A, B, 'fire', { keepalive: true }))).toBe(1);
  });

  it('an older press ending does not stop the newer one', async () => {
    const h = held(() => gone);
    const older = h.api.edit(A, B, 'old');
    await h.settled();
    const newer = h.api.edit(A, B, 'new');
    await h.run();
    await Promise.all([older, newer]);
    expect(h.sent.filter((b) => b['body'] === 'old')).toHaveLength(1);
    expect(h.sent.filter((b) => b['body'] === 'new')).toHaveLength(5);
  });

  it('a press that is over stops nothing', async () => {
    const h = held((b) => (b['body'] === 'old' ? gone : json(ACT_ROW)));
    await h.api.edit(A, B, 'new');
    const later = h.api.edit(A, B, 'old');
    await h.run();
    await later;
    expect(h.sent).toHaveLength(6);
  });
});

describe('an answer to a copy that is not the act function\'s own, or is a refused session', () => {
  const lost = new TypeError('network');
  const refused = json({ error: 'sign in to act' }, 401);
  const never = json({ error: NOT_RUN, sent: false }, 503);
  /* A response's body is read once, so each POST gets a copy. */
  const again = (r: Response | Error) => (r instanceof Error ? r : r.clone());
  async function pressed(...replies: (Response | Error)[]) {
    let n = 0;
    const h = harness((r) => (r.url.pathname === '/functions/v1/act' ? again(replies[Math.min(n++, replies.length - 1)]!) : undefined));
    const answer = await h.api.post(T, B, 'hi', null);
    return { answer, sent: h.log.length };
  }

  it.each([['no answer', lost], ['a 500', json({}, 500)]] as const)('after a try with %s is a try with no answer', async (_what, first) => {
    expect(await pressed(first, refused, json(ACT_ROW))).toEqual({ answer: { ok: true, value: ACT }, sent: 3 });
    const given = await pressed(first, refused);
    expect(given.sent).toBe(5);
    expect(given.answer).toMatchObject({ ok: false, error: LOST_ANSWER, uncertain: true, unanswered: { action: 'post' } });
  });

  /* What stands in front of the function answers in shapes of its own; the function's refusals are `{ error }` (act/core.ts). */
  const html = (status: number) => new Response('<html><body>Too many requests</body></html>', { status, headers: { 'content-type': 'text/html' } });
  const gateways: readonly (readonly [string, (status: number) => Response])[] = [['a page', html], ['a JSON body with a code and a message', (status) => json({ code: status, message: 'no' }, status)]];
  describe.each(gateways)('from a gateway, as %s', (_shape, gateway) => {
    it.each([404, 408, 429])('a %i after a try that may have landed is a try with no answer', async (status) => {
      expect(await pressed(lost, gateway(status), json(ACT_ROW))).toEqual({ answer: { ok: true, value: ACT }, sent: 3 });
      const given = await pressed(lost, gateway(status));
      expect(given.sent).toBe(5);
      expect(given.answer).toMatchObject({ ok: false, error: LOST_ANSWER, uncertain: true, unanswered: { action: 'post' } });
    });

    it.each([404, 408, 429])('a %i to a first try, or after only tries that never ran, is the answer', async (status) => {
      const plain = { ok: false, error: 'that could not be done right now; try again' };
      expect(await pressed(gateway(status))).toEqual({ answer: plain, sent: 1 });
      expect(await pressed(never, gateway(status))).toEqual({ answer: plain, sent: 2 });
    });
  });

  it('a 200 to a copy that is a page and no answer of the function is a try with no answer', async () => {
    expect(await pressed(lost, html(200), json(ACT_ROW))).toEqual({ answer: { ok: true, value: ACT }, sent: 3 });
  });

  it('a refusal in the function\'s own words ends the press, after a lost try too', async () => {
    expect(await pressed(lost, json({ field: 'body', error: 'the thread is locked' }, 400))).toEqual({ answer: { ok: false, error: 'the thread is locked', field: 'body' }, sent: 2 });
  });

  it('is the answer of a first try, and of a copy after only tries that never ran', async () => {
    expect(await pressed(refused)).toEqual({ answer: { ok: false, error: 'sign in to act' }, sent: 1 });
    expect(await pressed(never, never, refused)).toEqual({ answer: { ok: false, error: 'sign in to act' }, sent: 3 });
  });
});

describe('a sign-in that arrives behind the screen', () => {
  it('opening an account tells the session it opened, which Auth says nothing of', async () => {
    let opened = false;
    const h = harness((r) => {
      if (r.url.pathname.startsWith('/functions/v1/')) {
        const action = (r.body as { action?: string }).action;
        if (action === 'openAccount') { opened = true; return json({ account: A, opened: true }); }
        return json({ session: SESSION, account: false });
      }
      if (r.url.pathname === '/auth/v1/user') return json(SESSION.user);
      if (r.url.pathname === '/rest/v1/rpc/whoami') return json(opened ? A : null);
      if (r.url.pathname === '/rest/v1/rpc/conduct_accepted') return json(true);
      return json(null);
    });
    await h.api.verifyCode('a@b.c', '123456');
    const heard = vi.fn();
    h.api.onSession(heard);
    await new Promise((r) => setTimeout(r, 30));
    heard.mockClear();
    expect(await h.api.openAccount('code')).toEqual({ ok: true, value: { opened: true } });
    expect(heard).toHaveBeenCalledWith({ signedIn: true, account: A, bar: null, conductAccepted: true });
  });

  it.each([
    ['opened nothing', () => json({ account: A, opened: false }), { ok: true, value: { opened: false } }],
    ['was refused', () => json({ error: 'no' }, 400), { ok: false, error: 'no' }],
  ])('a press that %s reads no session again', async (_, answer, expected) => {
    const h = harness((r) => {
      if (r.url.pathname.startsWith('/functions/v1/')) return (r.body as { action?: string }).action === 'openAccount' ? answer() : json({ session: SESSION, account: false });
      if (r.url.pathname === '/auth/v1/user') return json(SESSION.user);
      return json(null);
    });
    await h.api.verifyCode('a@b.c', '123456');
    const heard = vi.fn();
    h.api.onSession(heard);
    await new Promise((resolve) => setTimeout(resolve, 30));
    heard.mockClear();
    expect(await h.api.openAccount('code')).toEqual(expected);
    expect(heard).not.toHaveBeenCalled();
  });

  /* The provider reads boot from inside its listener, so the listener must not run while Auth holds its lock: the reads wait for that lock. */
  it('the reads a session listener starts are made, and the sign-in resolves, with Auth holding its lock while it tells', async () => {
    let lock: Promise<unknown> = Promise.resolve();
    const locked = <T,>(run: () => Promise<T>): Promise<T> => { const next = lock.then(run); lock = next.catch(() => {}); return next; };
    let session: unknown = null;
    const callbacks: ((event: string, s: unknown) => unknown)[] = [];
    const rpcs: string[] = [];
    const client = {
      auth: {
        setSession: () => locked(async () => {
          session = { access_token: 'token', user: { id: 'u-1' } };
          for (const cb of callbacks) await cb('SIGNED_IN', session);
          return { data: { session }, error: null };
        }),
        getSession: () => locked(async () => ({ data: { session }, error: null })),
        onAuthStateChange: (cb: (event: string, s: unknown) => unknown) => { callbacks.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      },
      rpc: async (name: string) => {
        await client.auth.getSession();
        rpcs.push(name);
        return { data: name === 'whoami' ? A : name === 'conduct_accepted' ? true : name === 'boot' ? { account: A } : null, error: null, status: 200 };
      },
    };
    const fetchFake = (async () => json({ session: SESSION, account: true })) as unknown as typeof fetch;
    const api = createSupabaseApi({ url: URL_, publishableKey: PUBLISHABLE, settingsFallback: FALLBACK, client: client as never, fetch: fetchFake });
    const booted = vi.fn();
    api.onSession((s) => { if (s.account) void api.boot().then(booted, booted); });
    expect(await api.verifyCode('a@b.c', '123456')).toEqual({ ok: true, value: { account: true } });
    await vi.waitFor(() => expect(booted).toHaveBeenCalledTimes(1));
    expect(rpcs).toContain('boot');
  }, 5_000);
});

describe('connected accounts', () => {
  const connect = (reply: (body: Record<string, unknown>) => Response) => harness((r) => (r.url.pathname === '/functions/v1/connect' ? reply(r.body as Record<string, unknown>) : undefined));

  it('posts each step to the connect function and answers in the screens\' words', async () => {
    const h = connect((b) => b['action'] === 'begin' ? json({ url: 'https://discord.example/a', hold: 'h' })
      : b['action'] === 'claim' ? json({ connected: 'discord' })
        : b['action'] === 'disconnect' ? json({ disconnected: 'discord' })
          : json((b['params'] as { state: string }).state === 'u' ? { unknown: { provider: 'atproto', claim: 'c' } } : { connected: 'discord' }));
    expect(await h.api.beginProvider('atproto', { purpose: 'connect', handle: null })).toEqual({ ok: true, value: { url: 'https://discord.example/a', hold: 'h' } });
    await h.api.beginProvider('discord', { purpose: 'sign-in' });
    expect(await h.api.finishProvider('h', { state: 's', code: 'c' })).toEqual({ ok: true, value: { connected: 'discord' } });
    expect(await h.api.finishProvider('h', { state: 'u' })).toEqual({ ok: true, value: { unknown: { provider: 'atproto', claim: 'c' } } });
    expect(await h.api.claimProvider('c')).toEqual({ ok: true, value: { connected: 'discord' } });
    expect(await h.api.disconnectProvider('discord')).toEqual({ ok: true, value: { disconnected: 'discord' } });
    expect(h.log.map((r) => r.body)).toEqual([
      { action: 'begin', provider: 'atproto', purpose: 'connect', handle: null },
      { action: 'begin', provider: 'discord', purpose: 'sign-in' },
      { action: 'finish', hold: 'h', params: { state: 's', code: 'c' } },
      { action: 'finish', hold: 'h', params: { state: 'u' } },
      { action: 'claim', claim: 'c' },
      { action: 'disconnect', provider: 'discord' },
    ]);
  });

  it('takes a refusal with its field, and a session as a code\'s is taken', async () => {
    const h = connect(() => json({ error: 'Type your whole handle, such as name.bsky.social.', field: 'handle' }, 400));
    expect(await h.api.beginProvider('atproto', { purpose: 'connect', handle: 'x' })).toEqual({ ok: false, field: 'handle', error: 'Type your whole handle, such as name.bsky.social.' });
    const inside = harness((r) => (r.url.pathname === '/auth/v1/user' ? json(SESSION.user) : json({ session: SESSION, account: true })));
    expect(await inside.api.finishProvider('h', {})).toEqual({ ok: true, value: { account: true } });
    expect(inside.log.some((r) => r.url.pathname === '/auth/v1/user')).toBe(true);
    const barred = connect(() => json({ error: 'barred', hint: 'kayfabb.barred' }, 403));
    expect(await barred.api.finishProvider('h', {})).toEqual({ ok: true, value: { account: false, barred: { until: undefined } } });
  });

  it('reads the caller\'s connections through my_connections', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/my_connections') ? json([{ provider: 'discord', at: '2026-10-29T12:00:00+00:00' }]) : undefined));
    expect(await h.api.myConnections()).toEqual([{ provider: 'discord', at: '2026-10-29T12:00:00+00:00' }]);
  });

  it('keeps a connection flag\'s provider as a word', async () => {
    const h = harness((r) => (r.url.pathname.endsWith('/rpc/admin_links') ? json({ flags: [{ id: 1, signal: 'connection', at: 't', evidence: { provider: 'discord' }, a: { account: 'x', characters: [] }, b: null }], more: false, known: [] }) : json({}, 404)));
    expect((await h.api.linksPage())!.flags[0]).toMatchObject({ signal: 'connection', evidence: { provider: 'discord' } });
  });
});

describe('a provider press that reaches nothing', () => {
  const dead = () => harness((r) => (r.url.pathname.startsWith('/functions/v1/') ? new TypeError('fetch failed') : undefined));

  it('may have gone through for a finish, a claim and a disconnect', async () => {
    const lost = { ok: false, error: LOST_ANSWER, uncertain: true };
    expect(await dead().api.finishProvider('h', {})).toEqual(lost);
    expect(await dead().api.claimProvider('c')).toEqual(lost);
    expect(await dead().api.disconnectProvider('discord')).toEqual(lost);
  });

  it('did not start, for a begin', async () => {
    expect(await dead().api.beginProvider('discord', { purpose: 'sign-in' })).toEqual({ ok: false, error: 'that could not be done right now; try again' });
  });
});
