/**
 * Acceptance (docs/plans/2026-12-18-front-door-moments-plan.md, Task 1): the front door's two new problems in `instanceUiProblems`, a stacking
 * card's plays whose layers do not rise and a post with more plays than a day's minutes hold. Divided World's own door giving none is held by the
 * builder's own test beside the instance (an acceptance test may not import an instance).
 * Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { instanceUiProblems } from './problems.ts';

type Play = { card: string; by: string; config: Record<string, unknown>; layer?: number };
const ok = (value: unknown) => ({ ok: true, value });
const rule = (key: string, over: Record<string, unknown> = {}) => ({ key, name: key, alignment: 'salty', rarity: 'common', playPrice: () => 0, canApply: () => ok(undefined), validateConfig: (c: unknown) => ok(c ?? {}), ...over });
const instance = {
  reactions: [{ key: 'fire' }], ranks: [{ name: 'A' }, { name: 'B' }], classes: [{ key: 'face' }],
  cards: [rule('stk', { stack: 3 }), rule('stk2', { stack: 2 }), rule('one', { stack: 1 }), rule('plain')], settings: {},
} as never;
const play = (card: string, layer?: number): Play => ({ card, by: 'a', config: {}, ...(layer === undefined ? {} : { layer }) });
const post = (plays: readonly Play[], by = 'a') => ({ by, body: 'Hi', reactions: {}, plays });
const doorOf = (...posts: unknown[]) => ({ title: 'T', label: 'Made up', note: 'N', prompt: { title: 'P', line: 'L' }, cast: [{ key: 'a', name: 'Ann', rank: 0, posts: 1 }], posts });
/** Only the two problems this plan adds: the rest of what a bare instance UI draws is the other checks' business. */
const NEW = /^front door post \d+ (?:plays ".*" at layer |has [\d,]+ plays;)/u;
const problems = (...posts: unknown[]): string[] => instanceUiProblems({ frontDoor: doorOf(...posts), cards: [], classLooks: {}, copy: {}, onboarding: { tips: {}, letter: 'x' }, conduct: { version: 1, sections: [] }, licensing: { source: 'https://example.com/source', terms: 'T', credits: [] } } as never, instance).filter((p) => NEW.test(p));

describe('a stacking card\'s plays rise in layer, in list order', () => {
  test('[holds] layers 1, 2, 3 of a card that stacks to 3 raise nothing', () => {
    assert.deepEqual(problems(post([play('stk', 1), play('stk', 2), play('stk', 3)])), []);
  });

  test('[holds] one play, and a post with no plays, raise nothing', () => {
    assert.deepEqual(problems(post([play('stk', 2)]), post([])), []);
  });

  test('a later play at the same layer is a problem naming the post, the card and both layers', () => {
    assert.deepEqual(problems(post([play('stk', 1), play('stk', 1)])), ['front door post 0 plays "stk" at layer 1 after layer 1; a later play stacks higher']);
  });

  test('a later play at a lower layer is a problem', () => {
    assert.deepEqual(problems(post([play('stk', 2), play('stk', 1)])), ['front door post 0 plays "stk" at layer 1 after layer 2; a later play stacks higher']);
  });

  test('an absent layer counts as 1: two with none, and a 2 then none', () => {
    assert.deepEqual(problems(post([play('stk'), play('stk')])), ['front door post 0 plays "stk" at layer 1 after layer 1; a later play stacks higher']);
    assert.deepEqual(problems(post([play('stk', 2), play('stk')])), ['front door post 0 plays "stk" at layer 1 after layer 2; a later play stacks higher']);
  });

  test('[holds] an absent layer then 2 rises', () => {
    assert.deepEqual(problems(post([play('stk'), play('stk', 2)])), []);
  });

  test('the problem is for the first play that breaks the rise, against the play of that card just before it', () => {
    assert.deepEqual(problems(post([play('stk', 1), play('stk', 3), play('stk', 2)])), ['front door post 0 plays "stk" at layer 2 after layer 3; a later play stacks higher']);
  });

  test('plays of other cards between them are no part of the rise: a play of that card is judged against the one of that card just before it', () => {
    assert.deepEqual(problems(post([play('stk', 2), play('plain', 1), play('stk', 1)])), ['front door post 0 plays "stk" at layer 1 after layer 2; a later play stacks higher']);
  });

  test('[holds] two stacking cards each rising on one post raise nothing, though their layers cross', () => {
    assert.deepEqual(problems(post([play('stk', 1), play('stk2', 1), play('stk', 2), play('stk2', 2)])), []);
  });

  test('every play that breaks the rise is its own problem, each against the play of that card just before it', () => {
    assert.deepEqual(problems(post([play('stk', 2), play('stk', 1), play('stk', 1)]), post([play('stk', 1), play('stk2', 2), play('stk', 1), play('stk2', 1)])), [
      'front door post 0 plays "stk" at layer 1 after layer 2; a later play stacks higher',
      'front door post 0 plays "stk" at layer 1 after layer 1; a later play stacks higher',
      'front door post 1 plays "stk" at layer 1 after layer 1; a later play stacks higher',
      'front door post 1 plays "stk2" at layer 1 after layer 2; a later play stacks higher',
    ]);
  });

  test('the post is named by its index in the door', () => {
    assert.deepEqual(problems(post([play('stk', 1), play('stk', 2)]), post([play('stk', 2), play('stk', 1)])), ['front door post 1 plays "stk" at layer 1 after layer 2; a later play stacks higher']);
  });

  test('[holds] a card that does not stack (no stack, or a stack of 1) is not held to the rule', () => {
    assert.deepEqual(problems(post([play('plain', 1), play('plain', 1), play('plain', 3), play('plain', 2)]), post([play('one', 1), play('one', 1)])), []);
  });
});

describe('a post holds at most 1,439 plays', () => {
  const many = (count: number) => post(Array.from({ length: count }, () => play('plain')));

  test('[holds] 1,439 plays raise nothing', () => {
    assert.deepEqual(problems(many(1439)), []);
  });

  test('1,440 plays are a problem naming the post and the count', () => {
    const got = problems(many(1440));
    assert.equal(got.length, 1);
    assert.equal(got[0], 'front door post 0 has 1440 plays; a post holds at most 1,439');
  });

  test('the count is the post\'s own, and the post is named by its index', () => {
    const got = problems(post([play('plain')]), many(1500));
    assert.equal(got.length, 1);
    assert.match(got[0]!, /^front door post 1 has 1,?500 plays; a post holds at most 1,439$/u);
  });
});
