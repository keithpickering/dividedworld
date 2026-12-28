// The meeting hands a feed item's link to the database (docs/plans/2026-12-21-pitch-source-links-plan.md, Task 4; boundary
// supabase/functions/meet/core.ts, engine/system/meeting.ts, instances/divided-world/index.ts, supabase/functions/_shared/rpc.ts): a meeting run
// through `runMeeting` with a fake database, a fake model and a fake `fetchFeed`, as supabase/functions/meet/meet-pitch.acceptance.test.ts runs
// one. What is asserted is the pitch the run sends to `apply_meeting`, and what the model is shown. Nothing in the repository is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runMeeting } from './core.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';

const H = 3_600_000;
const DAY = 24 * H;
const NOW = Date.parse('2026-12-18T12:00:00Z');
const SLOT = '2026-12-18T09:23:00.000Z';
const BOSS = dividedWorld.system.firstBoss;
const BOARD = '11111111-1111-4111-8111-111111111111';
const HOT = '33333333-3333-4333-8333-333333333333';
const ANN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';


const CALENDAR = {
  memorialYears: 10,
  entries: [{ day: '12-18', year: 1985, kind: 'release' as const, names: ['Super Mario Bros.'], line: 'Super Mario Bros. came out in Japan.', source: 'Wikipedia: 1985 in video games' }],
};

type Item = { title?: string; link?: string; atom?: string };
const rss = (items: Item[]) => `<rss><channel>${items.map((i) => `<item>${i.title === undefined ? '' : `<title>${i.title}</title>`}${i.link === undefined ? '' : `<link>${i.link}</link>`}</item>`).join('')}</channel></rss>`;
const atom = (items: Item[]) => `<feed>${items.map((i) => `<entry><title>${i.title}</title><link rel="self" href="https://feed.test/self"/><link href="${i.atom}"/></entry>`).join('')}</feed>`;
/** A fake `fetchFeed`: each feed URL answers with its body, or with the status given. */
const fetchOf = (bodies: Record<string, string | number>) => (async (url: string | URL | Request) => {
  const body = bodies[String(url)];
  if (body === undefined) throw new TypeError('unreachable');
  return typeof body === 'number' ? new Response('', { status: body }) : new Response(body, { status: 200 });
}) as unknown as typeof fetch;

const ONE = [{ name: 'The Feed', url: 'https://feed.test/one' }];
const TWO = [{ name: 'Feed A', url: 'https://feed.test/a' }, { name: 'Feed B', url: 'https://feed.test/b' }];
const world = (feeds: { name: string; url: string }[]) => ({ ...dividedWorld, system: { ...dividedWorld.system, feeds } }) as typeof dividedWorld;

const memory = (hobby: string) => ({ hobby: { name: hobby, since: '2026-12-01', from: 'Ann' }, opinions: [], grudges: [], wheelhouse: [], realWorld: [], marks: [] });

interface Fake {
  pitchesLeft?: number;
  boards?: { slug: string; name: string }[];
  /** What apply_meeting returns for `pitch`; absent: it says nothing of one (a database before 0494). */
  applyPitch?: string;
  /** A read that fails: the function's name and the error it raises. */
  fails?: Record<string, Error>;
}
function fakeDb(w: Fake = {}) {
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const state = { closed: false, open: false, applied: [] as Record<string, any>[], moods: {} as Record<string, string>, rows: new Set<string>() };
  const db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      if (w.fails?.[fn]) throw w.fails[fn];
      if (fn.startsWith('digest_') && fn !== 'digest_characters') {
        return { list: fn === 'digest_standouts_list' ? { days: 7, cards: [], received: [], polls: [], ballots: [], spun: [], exchanges: [] } : fn === 'digest_threads' ? [{ thread: HOT, title: 'Pineapple', board: 'General', posts: 4, heat: 1, controversy: 0.5, length: 9 }] : [], named: [], ...(fn === 'digest_boards' ? { boardDays: 21 } : {}) } as T;
      }
      switch (fn) {
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true } as T;
        case 'begin_meeting': if (state.closed) return { status: 'already met', meeting: 7 } as T; state.open = true; return { status: 'begun', meeting: 7 } as T;
        case 'fail_meeting': state.closed = true; return { status: 'closed' } as T;
        case 'staff_day_done': return state.rows.has(String(args.of_staff)) as T;
        case 'staff_day_last': return null as T;
        case 'staff_day_record': return { acts: [], threads: [], crowd: { counts: { excitedPositive: 0, excitedNegative: 0, calmPositive: 0, boredNegative: 0 }, top: [] }, wrote: 0, notes: 0, answered: 0 } as T;
        case 'boss_dealings': return null as T;
        case 'staff_word_answers': return {} as T;
        case 'meeting_cause_facts': return { lastOk: null, waiting: 0, defied: [] } as T;
        case 'close_unheld': state.closed = true; return { status: 'closed', meeting: 7 } as T;
        case 'site_activity': return { posts: 10, medianDay: 10 } as T;
        case 'staff_days_recent': return [] as T;
        case 'staff_diary': return [] as T;
        case 'staff_loose_ends': return [] as T;
        case 'staff_mood_latest': return (state.moods[String(args.of_staff)] ?? null) as T;
        case 'apply_recap': state.rows.add(String(args.of_staff)); return true as T;
        case 'meeting_context':
          return { season: { startsAt: NOW - 30 * DAY, endsAt: NOW + 60 * DAY }, boss: BOSS, lastSlot: '2026-12-17T09:23:00.000Z', boards: [{ id: BOARD, name: 'Video Games' }], successors: dividedWorld.system.roster.map((b) => b.key).filter((k) => k !== BOSS) } as T;
        case 'pool_context': return { season: null, boss: BOSS, predecessor: null, offices: { fangame: 'boss', ontopic: 'mod', 'quality-control': 'member' }, characters: {}, boards: {}, lockouts: [] } as T;
        case 'digest_characters': return [{ id: ANN, name: 'Ann the Great', staff: false, pronouns: null }] as T;
        case 'character_groups': return (args.ids as string[]).map((id) => ({ id, group: 'Members' })) as T;
        case 'staff_notes_recent': return [] as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'character_faces': return {} as T;
        case 'staff_memory_latest': return (String(args.staff) === 'fangame' ? memory('pro wrestling') : null) as T;
        case 'bank_now': return 5.9 as T;
        case 'boss_trophies': return [] as T;
        case 'trophy_award_facts': return { barred: [], given: [] } as T;
        case 'public_characters': return (args.ids as string[]).filter((id) => id === ANN) as T;
        case 'pitches_left': return (w.pitchesLeft ?? 2) as T;
        case 'pitch_boards': return (w.boards ?? [{ slug: 'video-games', name: 'Video Games' }, { slug: 'general', name: 'General' }]) as T;
        case 'apply_meeting':
          if (state.closed) return { status: 'already applied' } as T;
          state.applied.push(args);
          state.closed = true;
          return { status: 'applied', queued: 0, beats_played: [], ...(w.applyPitch !== undefined ? { pitch: w.applyPitch } : {}) } as T;
        default: throw new Error(`the fake database has no ${fn}`);
      }
    },
  };
  return { db, calls, state, count: (fn: string) => calls.filter((c) => c.fn === fn).length };
}

/** A model that answers every part with `answer`; each part keeps only its own fields. */
function fakeModels(answer: unknown) {
  const chats: any[] = [];
  const models = {
    async chat(r: any) {
      chats.push(r);
      return { value: answer, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
    },
    async complete() { throw new Error('a meeting never calls the completion model'); },
  };
  return { models, chats };
}


const PITCH = { staff: 'fangame', board: 'video-games', subject: 'Is the Game Maker 5 era underrated?', interest: 'unfinished Mario fangames', source: 'f1' };
const answerWith = (pitch: unknown) => ({ moves: [], orders: [], patrols: [], points: [], requests: [], ...(pitch === undefined ? {} : { pitch }) });

const clock = () => NOW;
const hold = async (feeds: { name: string; url: string }[], bodies: Record<string, string | number>, pitch: unknown) => {
  const d = fakeDb({ pitchesLeft: 2 });
  const m = fakeModels(answerWith(pitch));
  const out: any = await runMeeting(d.db as never, m.models as never, world(feeds), SLOT, clock, fetchOf(bodies), { calendar: CALENDAR });
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const prompt = m.chats.map((c) => `${c.system}\n${c.messages.map((x: any) => x.content).join('\n')}`).join('\n=====\n');
  return { d, m, out, prompt, first: m.chats[0].messages[0].content as string, payload: d.state.applied[0]!.payload as Record<string, any> };
};
const pitchOf = (r: { payload: Record<string, any> }): Record<string, any> => {
  assert.ok(r.payload['pitch'], 'a pitch was sent to apply_meeting');
  return r.payload['pitch'];
};

const L1 = 'https://news.example/one?id=1&ref=feed';
const L2 = 'https://news.example/two';
const ITEMS: Item[] = [{ title: 'First headline', link: L1 }, { title: 'Second headline', link: L2 }, { title: 'Third headline' }];
const BODY = { 'https://feed.test/one': rss(ITEMS) };

test('a pitch on feed item f1 is sent with the item\'s link as its source_url, beside the source it has today', async () => {
  const r = await hold(ONE, BODY, PITCH);
  assert.deepEqual(pitchOf(r), {
    staff: 'fangame', board: 'video-games', subject: 'Is the Game Maker 5 era underrated?', interest: 'unfinished Mario fangames',
    source_kind: 'feed', source_text: 'First headline', source_url: L1,
  });
});

test('a pitch on feed item f2 carries the second item\'s link, and one on an item with no link carries null', async () => {
  const two = await hold(ONE, BODY, { ...PITCH, source: 'f2' });
  assert.deepEqual([pitchOf(two).source_kind, pitchOf(two).source_text, pitchOf(two).source_url], ['feed', 'Second headline', L2]);
  const three = await hold(ONE, BODY, { ...PITCH, source: 'f3' });
  assert.deepEqual([pitchOf(three).source_kind, pitchOf(three).source_text], ['feed', 'Third headline']);
  assert.ok(!('source_url' in pitchOf(three)), `an item with no link: no source_url key: ${JSON.stringify(pitchOf(three))}`);
});

test('an item whose link is no link a post may carry has no source_url key; the pitch is still sent', async () => {
  const bodies = { 'https://feed.test/one': rss([{ title: 'Odd one', link: 'javascript:alert(1)' }, { title: 'Spaced', link: 'https://news.example/a b' }, { title: 'Good', link: L1 }]) };
  assert.equal(pitchOf(await hold(ONE, bodies, { ...PITCH, source: 'f3' })).source_url, L1, 'control: a good link travels');
  for (const f of ['f1', 'f2']) {
    const r = await hold(ONE, bodies, { ...PITCH, source: f });
    assert.equal(pitchOf(r).source_kind, 'feed');
    assert.ok(!('source_url' in pitchOf(r)), `${f}: ${JSON.stringify(pitchOf(r))}`);
  }
});

test('an Atom entry\'s link is its alternate link', async () => {
  const bodies = { 'https://feed.test/one': atom([{ title: 'Atom headline', atom: 'https://news.example/atom/1' }]) };
  const r = await hold(ONE, bodies, PITCH);
  assert.deepEqual([pitchOf(r).source_text, pitchOf(r).source_url], ['Atom headline', 'https://news.example/atom/1']);
});

test('the link stays beside its own title: an item with no title is skipped, and the next one\'s link is f1\'s', async () => {
  const bodies = { 'https://feed.test/one': rss([{ link: 'https://news.example/untitled' }, { title: 'Titled', link: L2 }]) };
  const r = await hold(ONE, bodies, PITCH);
  assert.deepEqual([pitchOf(r).source_text, pitchOf(r).source_url], ['Titled', L2]);
});

test('with two feeds the Nth item shown is the one the pitch names, and its link is that item\'s: the feeds are taken one item at a time, in turn', async () => {
  const bodies = {
    'https://feed.test/a': rss([{ title: 'A one', link: 'https://a.example/1' }, { title: 'A two', link: 'https://a.example/2' }]),
    'https://feed.test/b': rss([{ title: 'B one', link: 'https://b.example/1' }, { title: 'B two' }]),
  };
  const shown = await hold(TWO, bodies, undefined);
  const order = [...shown.first.matchAll(/^- \[f(\d+)\] (.*)$/gm)].map((m) => [`f${m[1]}`, m[2]]);
  assert.deepEqual(order, [['f1', 'A one'], ['f2', 'B one'], ['f3', 'A two'], ['f4', 'B two']]);
  const links: Record<string, string | undefined> = { f1: 'https://a.example/1', f2: 'https://b.example/1', f3: 'https://a.example/2', f4: undefined };
  const titles: Record<string, string> = { f1: 'A one', f2: 'B one', f3: 'A two', f4: 'B two' };
  for (const f of ['f1', 'f2', 'f3', 'f4']) {
    const r = await hold(TWO, bodies, { ...PITCH, source: f });
    assert.deepEqual([pitchOf(r).source_text, pitchOf(r).source_url], [titles[f], links[f]], f);
  }
});

test('a pitch on a day in history has no source_url key, beside a feed pitch that has one', async () => {
  assert.equal(pitchOf(await hold(ONE, BODY, PITCH)).source_url, L1, 'control');
  const r = await hold(ONE, BODY, { ...PITCH, source: 'd1' });
  assert.equal(pitchOf(r).source_kind, 'day');
  assert.equal(pitchOf(r).source_text, '1985: Super Mario Bros. came out in Japan.');
  assert.ok(!('source_url' in pitchOf(r)), JSON.stringify(pitchOf(r)));
});

test('a pitch with no source, or one that names an item never shown, has no source_url key', async () => {
  assert.equal(pitchOf(await hold(ONE, BODY, PITCH)).source_url, L1, 'control');
  for (const source of ['', 'f9', 'x1']) {
    const r = await hold(ONE, BODY, { ...PITCH, source });
    assert.equal(pitchOf(r).source_kind, null, source);
    assert.equal(pitchOf(r).source_text, null, source);
    assert.ok(!('source_url' in pitchOf(r)), `${source}: ${JSON.stringify(pitchOf(r))}`);
  }
});

test('[holds] the model is shown titles only: no item\'s link is in the digest or in any prompt', async () => {
  const r = await hold(ONE, BODY, PITCH);
  assert.match(r.first, /^- \[f1\] First headline$/m);
  assert.match(r.first, /^- \[f2\] Second headline$/m);
  for (const part of [L1, L2, 'news.example', 'ref=feed']) assert.ok(!r.prompt.includes(part), part);
  const atomed = await hold(ONE, { 'https://feed.test/one': atom([{ title: 'Atom headline', atom: 'https://news.example/atom/1' }]) }, PITCH);
  assert.ok(!atomed.prompt.includes('news.example') && !atomed.prompt.includes('feed.test/self'));
});

test('[holds] a feed that fails is skipped as today: its items are not shown, and the next feed\'s are numbered from f1', async () => {
  const bodies = { 'https://feed.test/a': 500, 'https://feed.test/b': rss([{ title: 'B one', link: 'https://b.example/1' }]) };
  const r = await hold(TWO, bodies, PITCH);
  assert.match(r.first, /^- \[f1\] B one$/m);
  assert.ok(r.out.notes.some((n: string) => n.includes('Feed A') && n.includes('HTTP 500')), JSON.stringify(r.out.notes));
  assert.equal(pitchOf(r).source_text, 'B one');
  const gone = await hold(TWO, { 'https://feed.test/b': rss([{ title: 'B one' }]) }, PITCH);
  assert.ok(gone.out.notes.some((n: string) => n.includes('Feed A')), JSON.stringify(gone.out.notes));
  assert.equal(pitchOf(gone).source_text, 'B one');
});

test('a pitch whose feed failed has the link of the feed that was read: the one failing costs no other item its link', async () => {
  const bodies = { 'https://feed.test/a': 500, 'https://feed.test/b': rss([{ title: 'B one', link: 'https://b.example/1' }, { title: 'B two', link: 'https://b.example/2' }]) };
  const r = await hold(TWO, bodies, { ...PITCH, source: 'f2' });
  assert.deepEqual([pitchOf(r).source_text, pitchOf(r).source_url], ['B two', 'https://b.example/2']);
});
