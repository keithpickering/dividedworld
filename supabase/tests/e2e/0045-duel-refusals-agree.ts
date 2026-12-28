/**
 * End to end: what the engine refuses in a card with a duel (engine/rules/instance.ts, duelProblems) is what the database refuses, in the same lines whatever their order, in the card the seed sends
 * (supabase/functions/_shared/seed.ts, then supabase/migrations/0506_duel_catalog.sql's card_kinds_problem). The sample of each optional key of CardRules is typed over
 * the interface, so a key added to it fails the typecheck until it has one, and an effect the engine holds apart from a duel with no SQL twin fails here.
 * Run by tools/test-sql.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from './psql-db.ts';
import { instanceSeed } from '../../functions/_shared/seed.ts';
import { conduct, instance } from '../../functions/_shared/instance.ts';
import { instanceProblems } from '../../../engine/rules/instance.ts';
import type { CardRules } from '../../../engine/rules/cards.ts';

const KEY = 'duel-case';
const BASE = {
  key: KEY, name: 'Duel Case', alignment: 'salty', rarity: 'legendary', play: 'cast', reaches: ['character'], lasts: { unit: 'day', count: 2 },
  duel: { banDays: 3, restDays: 7 },
} as const;

/** A card of BASE with these keys over it; a key set to undefined is left out. */
function card(over: Record<string, unknown>): CardRules {
  return Object.fromEntries(Object.entries({ ...BASE, ...over }).filter(([, v]) => v !== undefined)) as unknown as CardRules;
}

const ofDuel = (lines: readonly string[]) => lines.filter((l) => l.startsWith(`card "${KEY}" `) && l.includes('has a duel')).sort();
const engine = (c: CardRules) => ofDuel(instanceProblems({ ...instance, cards: [...instance.cards, c] }));
function database(c: CardRules): string[] {
  const seeded = instanceSeed({ ...instance, cards: [c] }, conduct).cards[0];
  const hex = Buffer.from(JSON.stringify([seeded]), 'utf8').toString('hex');
  return ofDuel(sql(`select coalesce(card_kinds_problem(convert_from(decode('${hex}', 'hex'), 'UTF8')::jsonb), '')`).split(/; (?=card ")/));
}

type Optional = { [K in keyof CardRules]-?: undefined extends CardRules[K] ? K : never }[keyof CardRules];
const fn = () => '';

/** A value for each optional key of CardRules, to stand beside a good duel; `true` where the engine holds the two apart. `duel` is BASE's own. */
const BESIDE: Record<Exclude<Optional, 'duel'>, readonly [value: unknown, refused: boolean]> = {
  seen: [fn, false], covers: [{}, false], retired: [true, false], eventOnly: [true, false], formerly: [[{ key: 'duel-was', name: 'Duel Was' }], false],
  play: ['cast', false], trap: [{ trigger: { on: 'cast' } }, false], rewind: [{ upTo: 'rare' }, false], wraps: [true, false],
  refunds: [{ flavors: ['sweet'], count: 1 }, false], skim: [{ share: 0.5 }, true], scoresAs: [true, true], gimmick: [{ kind: 'ward', upTo: 'common' }, true],
  reaches: [['character'], false], lasts: [{ unit: 'day', count: 2 }, false], pins: [true, false], writes: [{ tokens: fn, frame: fn }, true], replies: [true, true],
  keeps: [true, true], discipline: [{ kind: 'relief' }, true], cuts: [{ upTo: 'rare' }, true], reads: [[], false], screenReads: [[], false], stack: [1, false],
  draws: [['one'], true], drawsEffect: [{ cleared: fn }, false], drive: [{ lasts: { unit: 'day', count: 1 }, gifts: [], overhead: 'none' }, false],
  needsMessage: ['Say something.', true], veil: ['author', false], reaction: [true, false], seeded: [true, false], staffConfigs: [fn, false],
  staffOptions: [fn, false], surface: [{}, false], catches: [fn, false],
  setPhrase: [fn, false], setAs: [fn, false], repairStaff: [fn, false], validateState: [fn, false], stateHeldUntil: [fn, false], stateHeldWords: [fn, false],
};

const days = (banDays: unknown, restDays: unknown = 7) => ({ duel: { banDays, restDays } });
const CASES: readonly [name: string, over: Record<string, unknown>, refused: boolean][] = [
  ['a good duel', {}, false],
  ['1 and 365', days(1, 365), false],
  ['365 and 1', days(365, 1), false],
  ...([['a list', [3, 7]], ['a number', 3], ['true', true], ['false', false], ['a string', 'duel'], ['an empty object', {}], ['an extra key', { banDays: 3, restDays: 7, fee: 1 }],
    // The database keeps an object's keys shortest first, so the two are written in that order here.
    ['two extra keys', { banDays: 3, restDays: 7, fee: 1, stack: 1 }]] as const).map(([n, duel]) => [`a duel that is ${n}`, { duel }, true] as [string, Record<string, unknown>, boolean]),
  ...([0, 366, 1.5, '3', null, undefined] as const).flatMap((d) => [
    [`banDays ${JSON.stringify(d) ?? 'missing'}`, days(d), true], [`restDays ${JSON.stringify(d) ?? 'missing'}`, { duel: { banDays: 3, ...(d === undefined ? {} : { restDays: d }) } }, true],
  ] as [string, Record<string, unknown>, boolean][]),
  ['play left out', { play: undefined }, false],
  ['a use card', { play: 'use', gimmick: { kind: 'ward', upTo: 'common' } }, true],
  ['a set card', { play: 'set', trap: { trigger: { on: 'cast' } } }, true],
  ['a kept card', { play: 'keep' }, true],
  ['reaches left out', { reaches: undefined }, true],
  ...([['post'], ['thread'], ['board'], ['post', 'character'], ['character', 'thread'], []] as const).map((reaches) => [`reaches ${JSON.stringify(reaches)}`, { reaches }, true] as [string, Record<string, unknown>, boolean]),
  ['a stack of 1', { stack: 1 }, false],
  ['a stack of 2', { stack: 2 }, true],
  ['a stack of 2.5', { stack: 2.5 }, true],
  ['a stack of "2"', { stack: '2' }, true],
  ['several faults at once', { play: 'use', reaches: ['post'], stack: 2, duel: { banDays: 0, fee: 1 }, scoresAs: true, cuts: { upTo: 'rare' }, needsMessage: '' }, true],
  ['scoresAs false', { scoresAs: false }, true],
  ['needsMessage empty', { needsMessage: '' }, true],
  ['draws empty', { draws: [] }, true],
  ...Object.entries(BESIDE).map(([k, [value, refused]]) => [`${k} beside a duel`, { [k]: value }, refused] as [string, Record<string, unknown>, boolean]),
];

test('the database refuses in a card with a duel what the engine refuses, in the same words', () => {
  const wrong: string[] = [];
  for (const [name, over, refused] of CASES) {
    const c = card(over);
    const said = engine(c);
    assert.equal(said.length > 0, refused, `${name}: the engine says ${JSON.stringify(said)}`);
    const got = database(c);
    if (JSON.stringify(got) !== JSON.stringify(said)) wrong.push(`${name}: the database says ${JSON.stringify(got)} and the engine ${JSON.stringify(said)}`);
  }
  assert.deepEqual(wrong, [], wrong.join('\n'));
});

test('a JSON null reads as left out in the database, for the duel (the plan\'s Spec for seed_instance) and for an effect beside it, where the engine, whose types have no null, refuses it', () => {
  const none = card({ duel: null });
  assert.deepEqual(engine(none), [`card "${KEY}" has a duel of null; a duel is an object of banDays and restDays`]);
  assert.deepEqual(database(none), []);
  const beside = card({ skim: null });
  assert.deepEqual(engine(beside), [`card "${KEY}" has a duel and a skim; a duel has no other effect`]);
  assert.deepEqual(database(beside), []);
});
