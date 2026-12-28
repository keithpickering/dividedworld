// The saved meetings (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2): each holds what a meeting is shown and nothing private, and the four real ones are all here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIGEST_PARTS } from '../../../engine/system/digest.ts';
import { boardFacts, situationAbout, situations } from './situations.ts';
import { instance } from '../index.ts';
import type { Situation } from '../../../engine/rehearsal/situation.ts';
import type { Models } from '../../../engine/system/model.ts';
import { playMeeting } from '../../../tools/rehearse/situation.ts';

const REAL = ['silent-board', 'curtained-post', 'belt-and-merge', 'fangames-last-days'];
/** The four the trial adds (the plan's Task 7): two read off a rehearsal, two written. */
const ADDED = ['busy-day', 'new-boss', 'real-heat', 'request-pile'];
const BOSSES = ['ontopic', 'quality-control', 'fangame', 'coolguy'];
const DAY = 86_400_000;
const added = (): readonly Situation[] => {
  const found = situations.filter((s) => ADDED.includes(s.key));
  assert.deepEqual(found.map((s) => s.key), ADDED);
  return found;
};
const of = (key: string): Situation => added().find((s) => s.key === key)!;
const listOf = (s: Situation, part: string): readonly Record<string, any>[] => (s.digest[part] as { list: Record<string, any>[] }).list;
/** A key that would name an owner, an account, a class or a reactor. A character's own `name` and a play's `by` (the name the board shows) are public. */
const PRIVATE = /^(owner|owned_?by|account|account_?id|user|user_?id|player|player_?id|email|class|class_?key|class_?name|reactor|reactors|reacted_?by|who)$/i;

function keysOf(value: unknown, path: string, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v, i) => keysOf(v, `${path}[${i}]`, out));
  else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (PRIVATE.test(k)) out.push(`${path}.${k}`);
      keysOf(v, `${path}.${k}`, out);
    }
  }
  return out;
}

test('the four real meetings are here, each with every part of the digest', () => {
  assert.deepEqual(situations.filter((s) => s.source === 'real').map((s) => s.key), REAL);
  for (const s of situations) {
    for (const part of DIGEST_PARTS) assert.ok(s.digest[part.key], `${s.key}: no digest part ${part.key}`);
    assert.equal(s.offices[s.boss], 'boss', `${s.key}: its Boss holds the chair`);
    assert.ok(s.characters.length > 0, `${s.key}: characters`);
    assert.ok(Date.parse(s.since) < Date.parse(s.slot), `${s.key}: its window`);
  }
});

test('no saved meeting and no board fact holds a key that would name an owner, a class or a reactor', () => {
  assert.ok(situations.length > 0);
  assert.deepEqual(keysOf(situations, 'situations'), []);
  assert.deepEqual(keysOf(boardFacts, 'boardFacts'), []);
  // The walk itself sees one.
  assert.deepEqual(keysOf({ a: [{ owner: 'x' }] }, 'p'), ['p.a[0].owner']);
});

test('a character is its id, name, staff mark and pronouns, and nothing more', () => {
  assert.ok(situations.length > 0);
  for (const s of situations) for (const c of s.characters) assert.deepEqual(Object.keys(c).sort(), ['id', 'name', 'pronouns', 'staff'], `${s.key}: ${c.name}`);
});

test('the board facts hold a machine, the conferred groups, every Boss\'s career and the boards a pitch may name', () => {
  assert.ok(boardFacts.machine.length > 0, 'machine');
  assert.ok(boardFacts.conferred.length > 0, 'conferred');
  assert.ok(boardFacts.pitchBoards.length > 0, 'pitchBoards');
  assert.deepEqual(Object.keys(boardFacts.careers).sort(), ['coolguy', 'fangame', 'ontopic', 'quality-control']);
});

test('the eight are in the order the trial runs them', () => {
  assert.deepEqual(situations.map((s) => s.key), [...REAL, ...ADDED]);
  assert.deepEqual(added().map((s) => s.source), ['rehearsal', 'rehearsal', 'written', 'written']);
});

test('a new meeting is of invented people: it shares no character id or name with the four real ones', () => {
  const real = situations.filter((s) => s.source === 'real').flatMap((s) => s.characters);
  // The staff are the roster's own and are in every meeting by name; their ids are each meeting's own.
  const ids = new Set(real.map((c) => c.id));
  const names = new Set(real.filter((c) => !c.staff).map((c) => c.name.toLowerCase()));
  for (const s of added()) {
    for (const c of s.characters) {
      assert.ok(!ids.has(c.id), `${s.key}: ${c.name}'s id`);
      if (!c.staff) assert.ok(!names.has(c.name.toLowerCase()), `${s.key}: ${c.name}`);
    }
    const text = JSON.stringify(s);
    for (const id of ids) assert.ok(!text.includes(id), `${s.key}: a real id`);
  }
});

test('every character a new meeting names is in its character list, and every thread it quotes is listed', () => {
  for (const s of added()) {
    const known = new Set(s.characters.map((c) => c.id));
    const named = Object.values(s.digest).flatMap((p) => (p as { named?: string[] }).named ?? []);
    const standouts = Object.values((s.digest['standouts'] as { list: Record<string, unknown> }).list).filter(Array.isArray).flat() as { character: string }[];
    const talks = listOf(s, 'conversations').flatMap((c) => [c.persona.character, c.exchange.reply.character, ...c.with.map((w: { id: string }) => w.id)]);
    const remembered = Object.values(s.memory).flatMap((m) => {
      const { opinions, grudges } = m as { opinions: { character: string }[]; grudges: { character: string }[] };
      return [...opinions, ...grudges].map((o) => o.character);
    });
    const ids = [...named, ...listOf(s, 'excerpts').map((e) => e.character), ...listOf(s, 'standings').map((r) => r.character), ...standouts.map((x) => x.character), ...talks, ...remembered];
    assert.deepEqual(ids.filter((id) => !known.has(id)), [], s.key);
    const threads = new Map(listOf(s, 'threads').map((t) => [t.thread, t]));
    for (const e of [...listOf(s, 'excerpts'), ...listOf(s, 'bossReactions')]) assert.ok(threads.has(e.thread), `${s.key}: the thread of "${e.text}"`);
    for (const r of listOf(s, 'requests')) {
      assert.equal(r.title, threads.get(r.thread)?.title, `${s.key}: request ${r.id}`);
      assert.equal(r.boardName, threads.get(r.thread)?.board, `${s.key}: request ${r.id}`);
      assert.equal(r.board, listOf(s, 'boards').find((b) => b.name === r.boardName)?.id, `${s.key}: request ${r.id}`);
    }
  }
});

test('the request pile holds six requests from six players', () => {
  const requests = listOf(of('request-pile'), 'requests');
  assert.equal(requests.length, 6);
  assert.equal(new Set(requests.map((r) => r.askerName)).size, 6);
  assert.equal(new Set(requests.map((r) => r.id)).size, 6);
  assert.equal((of('request-pile').digest['requests'] as { requestsWaiting: number }).requestsWaiting, 6);
});

test('the new Boss is in the first week of its season, after its first day', () => {
  const s = of('new-boss');
  const into = Date.parse(s.slot) - s.season.startsAt;
  assert.ok(into > DAY && into < 7 * DAY, `${into / DAY} days in`);
});

test('the busy day has more characters and threads than any other meeting', () => {
  const busy = of('busy-day');
  assert.ok(listOf(busy, 'threads').length >= 12);
  for (const s of situations.filter((x) => x.key !== busy.key)) {
    assert.ok(busy.characters.length > s.characters.length, `${s.key}: characters`);
    assert.ok(listOf(busy, 'threads').length > listOf(s, 'threads').length, `${s.key}: threads`);
  }
});

test('each new meeting is held, whichever of the four Bosses is in the chair', async () => {
  const answer = { moves: [], inherited: [], orders: [], patrols: [], points: [], minutes: 'Words.' };
  const models: Models = {
    async chat() { return { value: answer, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 }; },
    async complete() { throw new Error('a meeting never asks for a completion'); },
  };
  for (const s of added()) {
    for (const boss of BOSSES) {
      const held = await playMeeting({ situation: s, facts: boardFacts, instance, models, boss });
      assert.equal(held.status, 'ok', `${s.key}, ${boss}: ${held.error}`);
    }
  }
});

test('each of the eight has one sentence about what was going on', () => {
  assert.deepEqual(Object.keys(situationAbout), [...REAL, ...ADDED]);
  for (const [key, said] of Object.entries(situationAbout)) assert.match(said, /^[A-Z][^.!?]+[^\s][.]$/, key);
});

test('an invented meeting names nobody as the Boss, since the trial puts each persona in the chair in turn', () => {
  const said = (s: (typeof situations)[number]): string => JSON.stringify([s.digest, s.memory, s.orders, s.days]);
  const names = instance.system.roster.map((p) => p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const claims = new RegExp(`im the boss|I am the Boss|(?:${names}|coolguy) boss|Took the Boss chair|First day as Boss`, 'i');
  for (const s of situations.filter((x) => x.source !== 'real')) assert.doesNotMatch(said(s), claims, s.key);
  const pile = situations.find((s) => s.key === 'request-pile')!.digest['requests'] as { list: { body: string; staffName: string }[] };
  for (const r of pile.list) assert.ok(r.body.startsWith(`@${r.staffName} `), r.body);
});

test('an invented meeting is shown no move that ended outside its window, as the digest would not show one', () => {
  for (const s of added()) for (const m of (s.digest['moves'] as { list: { kind: string; landedAt: string | null; ended: { at: string } | null }[] }).list) {
    if (m.landedAt !== null) assert.ok(Date.parse(m.landedAt) < Date.parse(s.slot), `${s.key}: ${m.kind} landed`);
    if (m.ended) assert.ok(Date.parse(m.ended.at) >= Date.parse(s.since) && Date.parse(m.ended.at) < Date.parse(s.slot), `${s.key}: ${m.kind} ended ${m.ended.at}`);
  }
});
