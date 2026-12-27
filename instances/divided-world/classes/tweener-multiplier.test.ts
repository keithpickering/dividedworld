/**
 * The Tweener's estimate over windows that count by different multipliers: it reads each standing vote at the multiplier of the window
 * its reaction landed in, so it agrees with the settlement, and by that reaction's own time alone.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateForOwner, settle, shareEntries } from '../../../engine/rules/settle.ts';
import type { InputAct, InputReaction, SettlementInput } from '../../../engine/rules/types.ts';
import { instance } from '../index.ts';
import { refundAt } from './tweener.ts';

const H = 3_600_000;
const day = (n: number) => ({ id: `w${n}`, from: n * 24 * H, to: (n + 1) * 24 * H });
const [W1, W2] = [day(1), day(2)];
const vote = instance.settings.vote;

const characters = [
  { id: 'tw', player: 'pt', classes: [{ class: 'tweener', from: 0 }] },
  ...['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, player: `p-${id}`, classes: [{ class: 'jabroni', from: 0 }] })),
];
const post = (id: string, character: string, at: number): InputAct => ({ id, character, kind: 'post', at, thread: 't' });
const by = (who: string, kind: string, at: number, act = 'sp'): InputReaction => ({ act, player: `p-${who}`, character: who, kind, at });
const debate = [post('sp', 'tw', W1.from + H), ...([['a0', 'a', 3], ['a1', 'a', 4], ['b0', 'b', 5], ['b1', 'b', 6], ['c0', 'c', 7]] as const).map(([id, who, at]) => post(id, who, W1.from + at * H))];
const quotes = (acts: readonly InputAct[]) => acts.filter((a) => a.id !== 'sp' && a.id !== 'tp').map((a) => ({ act: a.id, quoted: 'sp' }));
const outvoted = (lines: readonly { reason: string; amount: number }[]) => lines.filter((l) => l.reason === 'tweener.outvoted').map((l) => l.amount);

/** The first window settled at `first`, and the open second at `open`, as settlement_input would hand it and as estimate_input would (no paid votes). */
function worlds(first: number, open: number, acts: InputAct[], earlier: InputReaction[], later: InputReaction[] = [], late: InputAct[] = []) {
  const one: SettlementInput = { window: W1, characters, acts, quotes: quotes(acts), reactions: earlier, multiplier: first };
  const settled = settle(one, instance);
  const all = [...acts, ...late];
  const two: SettlementInput = { window: W2, characters, acts: all, quotes: quotes(all), reactions: [...earlier, ...later], tallied: settled.tallied, multiplier: open, multipliers: first === 1 ? [] : [{ from: W1.from, to: W1.to, multiplier: first }] };
  return { settled, estimate: estimateForOwner(two, instance, 'pt'), settlement: settle({ ...two, paid: settled.paid }, instance), input: two };
}

test('the estimate of a refunded debate, at another multiplier, takes nothing back, as the settlement does not', () => {
  const shrugs = ['a', 'b', 'c'].map((who) => by(who, 'thumbs-up', W1.from + 8 * H));
  const { settled, estimate, settlement } = worlds(3, 0.5, debate, shrugs, [], [post('d0', 'd', W2.from + H)]);
  assert.deepEqual(outvoted(settled.entries), [45]);
  assert.deepEqual(outvoted(settlement.entries), []);
  assert.deepEqual(outvoted(estimate.entries), []);
});

test('the estimate splits the room with a standing vote at the multiplier it landed in: hype at 1 and new heat at 2 make 20', () => {
  const { estimate, settlement } = worlds(1, 2, [post('tp', 'tw', W1.from + H)], [by('a', 'fire', W1.from + 2 * H, 'tp')], [by('b', 'tomato', W2.from + H, 'tp')]);
  const split = (lines: readonly { reason: string; amount: number }[]) => lines.filter((l) => l.reason === 'tweener.splitTheRoom').map((l) => l.amount);
  assert.deepEqual(split(settlement.entries), [20]);
  assert.deepEqual(split(estimate.entries), [20]);
});

test('the Tweener\'s estimate and shares are the same whether the open window\'s reaction is by an earlier reactor or a new one', () => {
  const run = (who: string) => worlds(3, 0.5, [post('tp', 'tw', W1.from + H)], [by('a', 'fire', W1.from + 2 * H, 'tp'), by('b', 'tomato', W1.from + 3 * H, 'tp')], [by(who, 'thumbs-up', W2.from + H, 'tp'), by('e', 'tomato', W2.from + 2 * H, 'tp')]);
  const [again, fresh] = [run('a'), run('d')];
  assert.ok(again.estimate.entries.length > 0);
  assert.deepEqual(again.estimate.entries.find((e) => e.reason === 'tweener.shrugged')?.amount, -3, 'a calm vote at 0.5 is 2.5');
  assert.deepEqual(again.estimate, fresh.estimate);
  const entries = settle(fresh.input, instance).entries;
  assert.deepEqual(shareEntries(again.input, instance, entries), shareEntries(fresh.input, instance, entries));
});

test('the refund standing cancels the dearest shrugs first, and at one price is what it always was', () => {
  const spark = { act: 'sp', at: 0, posts: [{ at: 1, voice: 1 }, { at: 2, voice: 2 }], inOwnDebate: false, standing: { before: [], now: [] }, cushioned: 0, paid: {}, placed: true };
  const calm = (weight: number, ratio?: number) => ({ excitedPositive: 0, excitedNegative: 0, calmPositive: weight * (ratio ?? 1), boredNegative: 0, ...(ratio === undefined ? {} : { ratio }) });
  assert.equal(refundAt(spark, 10, [calm(1), calm(1), calm(1)], instance.settings), vote);
  /* Two voices cancel a vote at 4 and a vote at 2 of the window's 2, and not the one at 1: half a vote of 10 times 6. */
  assert.equal(refundAt(spark, 10, [calm(1, 0.5), calm(1), calm(1, 2)], instance.settings, 2), 30);
  /* A half vote at 4 takes half a voice, leaving a vote and a half to the next: 0.5 x 4 + 1 x 2 + 0.5 x 1 is 4.5 halves of 10, floored. */
  assert.equal(refundAt(spark, 10, [calm(0.5, 2), calm(1), calm(1, 0.5)], instance.settings, 2), 22);
});
