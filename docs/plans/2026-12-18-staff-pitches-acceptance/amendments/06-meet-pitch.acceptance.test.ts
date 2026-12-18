// The meeting's run reads the material and keeps the pitch (docs/plans/2026-12-18-staff-pitches-plan.md, Task 5): the facts the
// prompt and the repair are given, the payload `apply_meeting` is sent, and the outcome. The database and the models are fakes
// passed in; nothing in the repository is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as meet from './core.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';
import { DatabaseError, TransportError } from '../_shared/rpc.ts';
import type { Calendar } from '../../../engine/system/calendar.ts';

/** runMeeting with the server content as its last argument, read through the namespace so this file type-checks against a
 * runMeeting that takes none yet: a case that needs the calendar then fails on what the meeting did, not on the file. */
const runMeeting = meet.runMeeting as unknown as (...args: [...Parameters<typeof meet.runMeeting>, { readonly calendar?: Calendar }?]) => ReturnType<typeof meet.runMeeting>;

const H = 3_600_000;
const DAY = 24 * H;
const NOW = Date.parse('2026-12-18T12:00:00Z');
const SLOT = '2026-12-18T09:23:00.000Z';
const BOSS = dividedWorld.system.firstBoss;
const BOARD = '11111111-1111-4111-8111-111111111111';
const HOT = '33333333-3333-4333-8333-333333333333';
const ANN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const CALENDAR: Calendar = {
  memorialYears: 10,
  entries: [{ day: '12-18', year: 1985, kind: 'release', names: ['Super Mario Bros.'], line: 'Super Mario Bros. came out in Japan.', source: 'Wikipedia: 1985 in video games' }],
};
const FEEDS = [{ name: 'The Feed', url: 'https://feed.test/rss' }];
const HEADLINES = ['First headline', 'Second headline'];
const feedFetch = (async () => new Response(`<rss><channel>${HEADLINES.map((t) => `<item><title>${t}</title></item>`).join('')}</channel></rss>`, { status: 200 })) as unknown as typeof fetch;

/** The server-only content each world is run with: the calendar is not the instance's, it is runMeeting's last argument. */
type ServerContent = { readonly calendar?: Calendar };
const SERVERS = new WeakMap<object, ServerContent>();
const serverOf = (instance: object): ServerContent => SERVERS.get(instance) ?? {};

/** Divided World with the feed and the roster's voices as a case wants them; its calendar, if any, is the server content it is run with (serverOf). */
function world(o: { calendar?: Calendar | undefined; voices?: Record<string, 'chat' | 'oldVoice'> } = {}) {
  const roster = dividedWorld.system.roster.map((p) => (o.voices?.[p.key] ? { ...p, voice: o.voices[p.key]! } : p));
  const instance = { ...dividedWorld, system: { ...dividedWorld.system, roster, feeds: FEEDS } } as typeof dividedWorld;
  SERVERS.set(instance, { calendar: o.calendar });
  return instance;
}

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
/** The pitch the run sent to apply_meeting: asserted to exist, so a missing one fails as a missing pitch. */
const sent = (r: { payload: Record<string, any> }): Record<string, any> => {
  assert.ok(r.payload['pitch'], 'a pitch was sent to apply_meeting');
  return r.payload['pitch'];
};
const hold = async (w: Fake, instance: typeof dividedWorld, pitch: unknown) => {
  const d = fakeDb(w);
  const m = fakeModels(answerWith(pitch));
  const out: any = await runMeeting(d.db as never, m.models as never, instance, SLOT, clock, feedFetch, serverOf(instance));
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const staffCall = m.chats.find((c) => 'orders' in (c.schema?.properties ?? {}));
  assert.ok(staffCall, 'the staff part was asked');
  return { d, m, out, staff: staffCall.system as string, first: m.chats[0].messages[0].content as string, payload: d.state.applied[0]!.payload as Record<string, any> };
};

test('with pitches left, the staff part is told which personas and boards to pitch from, with each persona\'s hobby and beats', async () => {
  const r = await hold({ pitchesLeft: 2 }, world({ calendar: CALENDAR }), undefined);
  const fangame = dividedWorld.system.roster.find((p) => p.key === 'fangame')!;
  const ontopic = dividedWorld.system.roster.find((p) => p.key === 'ontopic')!;
  assert.match(r.staff, new RegExp(`^- fangame: ${fangame.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\. Hobby: pro wrestling\\. Beats: ${fangame.beats.join(', ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm'));
  assert.match(r.staff, new RegExp(`^- ontopic: ${ontopic.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\. Hobby: none yet\\.`, 'm'), 'a persona with no memory has no hobby yet');
  assert.match(r.staff, /^- video-games: Video Games$/m);
  assert.match(r.staff, /^- general: General$/m);
});

test('the week\'s pitches are read for the slot: pitches_left is asked with the slot, and the boards come from pitch_boards', async () => {
  const r = await hold({}, world({ calendar: CALENDAR }), undefined);
  assert.deepEqual(r.d.calls.filter((c) => c.fn === 'pitches_left').map((c) => c.args), [{ at: SLOT }]);
  assert.equal(r.d.count('pitch_boards'), 1);
});

test('with no pitches left the staff part is told not to pitch, and a pitch the model answers anyway is not sent', async () => {
  const r = await hold({ pitchesLeft: 0 }, world({ calendar: CALENDAR }), PITCH);
  assert.match(r.staff, /\bpitch/i);
  assert.ok(!/^- fangame: .*\. Hobby:/m.test(r.staff), 'no persona is offered');
  assert.ok(!/^- video-games: Video Games$/m.test(r.staff), 'no board is offered');
  assert.ok(!('pitch' in r.payload), JSON.stringify(r.payload.pitch));
});

test('a pitch on a feed item is sent with its source as the item\'s title as shown', async () => {
  const r = await hold({ pitchesLeft: 2 }, world({ calendar: CALENDAR }), PITCH);
  assert.deepEqual(sent(r), {
    staff: 'fangame',
    board: 'video-games',
    subject: 'Is the Game Maker 5 era underrated?',
    interest: 'unfinished Mario fangames',
    source_kind: 'feed',
    source_text: 'First headline',
  });
  assert.equal(r.out.status, 'ok');
});

test('the feed\'s items are shown numbered f1, f2 in the digest the meeting reads', async () => {
  const r = await hold({}, world({ calendar: CALENDAR }), undefined);
  assert.match(r.first, /^- \[f1\] First headline$/m);
  assert.match(r.first, /^- \[f2\] Second headline$/m);
});

test('a pitch on a day in history is sent with its source as the year and the calendar entry\'s line', async () => {
  const r = await hold({}, world({ calendar: CALENDAR }), { ...PITCH, source: 'd1' });
  assert.equal(sent(r).source_kind, 'day');
  assert.equal(sent(r).source_text, '1985: Super Mario Bros. came out in Japan.');
  assert.equal(sent(r).subject, PITCH.subject);
});

test('the calendar\'s entries for the slot\'s day are shown in the digest, numbered d1 in order', async () => {
  const r = await hold({}, world({ calendar: CALENDAR }), undefined);
  assert.match(r.first, /^## On this day$/m);
  assert.match(r.first, /^- \[d1\] 1985 \(release\): Super Mario Bros\. came out in Japan\.$/m);
});

test('a calendar with nothing for the day shows "Nothing on this day."', async () => {
  const other: Calendar = { memorialYears: 10, entries: [{ ...CALENDAR.entries[0]!, day: '03-04' }] };
  const r = await hold({}, world({ calendar: other }), undefined);
  assert.match(r.first, /^## On this day$/m);
  assert.match(r.first, /^Nothing on this day\.$/m);
});

test('[holds] an instance with no calendar has no On this day section in the digest message', async () => {
  const r = await hold({}, world({ calendar: undefined }), undefined);
  assert.ok(!r.first.includes('On this day'));
});

test('a pitch with no source is sent with both source fields null', async () => {
  const r = await hold({}, world({ calendar: CALENDAR }), { ...PITCH, source: '' });
  assert.equal(sent(r).source_kind, null);
  assert.equal(sent(r).source_text, null);
  assert.equal(sent(r).staff, 'fangame');
});

test('a pitch whose source was never shown is sent with no source', async () => {
  const r = await hold({}, world({ calendar: CALENDAR }), { ...PITCH, source: 'f9' });
  assert.equal(sent(r).source_kind, null);
  assert.equal(sent(r).source_text, null);
});

test('a board outside the pitch boards is sent as the empty board', async () => {
  const r = await hold({}, world({ calendar: CALENDAR }), { ...PITCH, board: 'nowhere' });
  assert.equal(sent(r).board, '');
  assert.equal(sent(r).subject, PITCH.subject);
});

test('a persona whose voice is oldVoice is not offered, and a pitch naming it is not sent', async () => {
  const instance = world({ calendar: CALENDAR, voices: { ontopic: 'oldVoice' } });
  const r = await hold({}, instance, { ...PITCH, staff: 'ontopic' });
  assert.ok(!/^- ontopic: .*\. Hobby:/m.test(r.staff), 'not listed as pitchable');
  assert.match(r.staff, /^- fangame: .*\. Hobby:/m, 'a persona that can write a title still is');
  assert.ok(!('pitch' in r.payload), JSON.stringify(r.payload.pitch));
});

test('[holds] with no pitch answered, pitch is left out of the payload', async () => {
  const r = await hold({}, world({ calendar: CALENDAR }), undefined);
  assert.ok(!('pitch' in r.payload));
});

test('the outcome\'s pitch is what apply_meeting returned', async () => {
  for (const said of ['stored', 'refused: the week has no room']) {
    const r = await hold({ applyPitch: said }, world({ calendar: CALENDAR }), PITCH);
    assert.equal(r.out.pitch, said);
  }
});

test('the outcome\'s pitch is "none" where the database said nothing of one', async () => {
  const r = await hold({}, world({ calendar: CALENDAR }), undefined);
  assert.equal(r.out.pitch, 'none');
});

test('a database error reading pitch_boards or pitches_left costs the meeting its pitch only, with a note naming the read', async () => {
  for (const read of ['pitch_boards', 'pitches_left']) {
    const r = await hold({ fails: { [read]: new DatabaseError(`${read}: the connection dropped`, '08006', 500) } }, world({ calendar: CALENDAR }), PITCH);
    assert.equal(r.out.status, 'ok', read);
    assert.ok(!('pitch' in r.payload), `${read}: ${JSON.stringify(r.payload.pitch)}`);
    assert.ok(r.out.notes.some((n: string) => n.includes(read)), `${read}: ${JSON.stringify(r.out.notes)}`);
  }
});

test('a transport failure reading pitch_boards stops the run, as a transport failure does elsewhere in the meeting', async () => {
  const d = fakeDb({ fails: { pitch_boards: new TransportError('pitch_boards: the network dropped') } });
  const m = fakeModels(answerWith(PITCH));
  await assert.rejects(() => runMeeting(d.db as never, m.models as never, world(), SLOT, clock, feedFetch, { calendar: CALENDAR }), TransportError);
  assert.equal(d.count('apply_meeting'), 0, 'nothing was applied');
});
