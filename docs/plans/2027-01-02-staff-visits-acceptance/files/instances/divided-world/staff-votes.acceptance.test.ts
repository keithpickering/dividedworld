// The settlement counts a staff voter: a reaction whose player and character are one persona id with no `characters` row, marked `staff`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle } from '../../engine/rules/settle.ts';
import type { InputAct, InputCharacter, InputReaction, SettlementInput } from '../../engine/rules/types.ts';
import { instance } from './index.ts';

const H = 3_600_000;
const W1 = { id: 'w1', from: 100 * H, to: 124 * H };
const W2 = { id: 'w2', from: 124 * H, to: 148 * H };

const mask = (id: string, cls = 'face'): InputCharacter => ({ id, player: `player-${id}`, classes: [{ class: cls, from: 0 }] });
const post = (id: string, character: string, at = 101 * H): InputAct => ({ id, character, kind: 'post', at, thread: 't1' });
const by = (id: string, act: string, kind: string, at: number): InputReaction => ({ act, kind, at, player: `player-${id}`, character: id });
const staff = (id: string, act: string, kind: string, at: number): InputReaction => ({ act, kind, at, player: id, character: id, staff: true } as InputReaction);
const input = (characters: InputCharacter[], acts: InputAct[], reactions: InputReaction[], more: Partial<SettlementInput> = {}): SettlementInput =>
  ({ window: W1, characters, acts, reactions, ...more });

const run = (i: SettlementInput) => settle(i, instance);
/** One character's lines, without the window. */
const lines = (i: SettlementInput, character: string) => run(i).entries.filter((e) => e.character === character)
  .map((e) => ({ reason: e.reason, player: e.player, amount: e.amount })).sort((a, b) => a.reason.localeCompare(b.reason));

const author = mask('author');
const voter = mask('voter');

test('one staff reaction earns the character what one player\'s reaction of the same kind and time does', () => {
  const players = lines(input([author, voter], [post('p1', 'author')], [by('voter', 'p1', 'fire', 102 * H)]), 'author');
  assert.ok(players.length > 0);
  const personas = lines(input([author], [post('p1', 'author')], [staff('persona-1', 'p1', 'fire', 102 * H)]), 'author');
  assert.deepEqual(personas, players);
});

test('three kinds from one staff voter on a post, and one staff voter on two posts (the halving), earn what a player would', () => {
  const kinds = [['fire', 102], ['tomato', 103], ['thumbs-up', 104]] as const;
  assert.deepEqual(
    lines(input([author], [post('p1', 'author')], kinds.map(([k, h]) => staff('persona-1', 'p1', k, h * H))), 'author'),
    lines(input([author, voter], [post('p1', 'author')], kinds.map(([k, h]) => by('voter', 'p1', k, h * H))), 'author'),
  );
  const posts = [post('p1', 'author'), post('p2', 'author', 101.5 * H)];
  const two = lines(input([author, voter], posts, [by('voter', 'p1', 'fire', 102 * H), by('voter', 'p2', 'fire', 103 * H)]), 'author');
  assert.ok(two.length > 0);
  assert.deepEqual(lines(input([author], posts, [staff('persona-1', 'p1', 'fire', 102 * H), staff('persona-1', 'p2', 'fire', 103 * H)]), 'author'), two);
});

test('a staff voter is in no crowd row, no entry and no standing', () => {
  const out = run(input([author, voter], [post('p1', 'author')], [staff('persona-1', 'p1', 'fire', 102 * H), by('voter', 'p1', 'fire', 103 * H)]));
  assert.ok(out.entries.some((e) => e.character === 'author'));
  assert.deepEqual(out.crowd.map((c) => c.player), ['player-voter']);
  assert.ok(!out.entries.some((e) => e.player === 'persona-1' || e.character === 'persona-1'));
  assert.ok(!out.standings.some((s) => s.character === 'persona-1'));
});

test('the paid row of a staff voter has its id as the player and `staff: true`; a player\'s has no `staff` key', () => {
  const out = run(input([author, voter], [post('p1', 'author')], [staff('persona-1', 'p1', 'fire', 102 * H), by('voter', 'p1', 'fire', 103 * H)]));
  const rows = out.paid as readonly (typeof out.paid[number] & { staff?: boolean })[];
  assert.deepEqual(rows.map((p) => p.player).sort(), ['persona-1', 'player-voter']);
  assert.equal(rows.find((p) => p.player === 'persona-1')!.staff, true);
  assert.ok(!('staff' in rows.find((p) => p.player === 'player-voter')!));
});

test('a later window with that paid row pays nothing more for a second staff reaction of the same quadrant', () => {
  const first = staff('persona-1', 'p1', 'fire', 102 * H);
  const paid = run(input([author], [post('p1', 'author')], [first])).paid;
  const later = (rows: SettlementInput['paid']) => lines(input([author], [post('p1', 'author')], [first, staff('persona-1', 'p1', 'heart', 126 * H)], { window: W2, paid: rows }), 'author');
  assert.ok(later([]).length > 0, 'with nothing paid, the vote is paid');
  assert.deepEqual(later(paid), []);
});

// The Lurker (`lurker`) reacts at 105h in every case; the author's post is at 101h.
const sneak = mask('sneak', 'lurker');
const others = ['o1', 'o2', 'o3', 'o4'].map((id) => mask(id));
const mine = by('sneak', 'p1', 'fire', 105 * H);
const lurked = (characters: InputCharacter[], reactions: InputReaction[]) => lines(input([author, sneak, ...characters], [post('p1', 'author')], reactions), 'sneak');
const players = (hours: number[]) => hours.map((h, n) => by(`o${n + 1}`, 'p1', 'fire', h * H));
const personas = (hours: number[]) => hours.map((h, n) => staff(`persona-${n + 1}`, 'p1', 'fire', h * H));

test('a Lurker after three staff voters and before one player is paid as if all four had been players reacting after', () => {
  const after = lurked(others, [mine, ...players([106, 107, 108, 109])]);
  assert.ok(after.some((l) => l.reason === 'lurker.calledIt'));
  assert.deepEqual(lurked([others[0]!], [...personas([102, 103, 104]), mine, by('o1', 'p1', 'fire', 106 * H)]), after);
});

test('a Lurker after three players is not paid as early, with or without staff reactions', () => {
  const before = players([102, 103, 104]);
  const call = (l: readonly { reason: string }[]) => l.filter((x) => x.reason === 'lurker.calledIt' || x.reason === 'lurker.misread');
  assert.deepEqual(call(lurked(others, [...before, mine])), []);
  assert.deepEqual(call(lurked(others, [...personas([101.2, 101.4, 101.6]), ...before, mine])), []);
  assert.deepEqual(call(lurked(others, [...before, mine, ...personas([106, 107, 108])])), []);
});

test('a Lurker who reacts first, with three staff voters after, is paid as when those three were players', () => {
  const asPlayers = lurked(others, [mine, ...players([106, 107, 108])]);
  assert.ok(asPlayers.some((l) => l.reason === 'lurker.calledIt'));
  assert.deepEqual(lurked([], [mine, ...personas([106, 107, 108])]), asPlayers);
});

test('[holds] a reaction with no `staff` whose character is not in the input throws', () => {
  assert.throws(() => run(input([author], [post('p1', 'author')], [by('nobody', 'p1', 'fire', 102 * H)])), /not in the input/);
});

test('[holds] an input with no staff reaction gives a paid list with no `staff` key', () => {
  const out = run(input([author, voter], [post('p1', 'author')], [by('voter', 'p1', 'fire', 102 * H)]));
  assert.equal(out.paid.length, 1);
  assert.ok(out.paid.every((p) => !('staff' in p)));
});
