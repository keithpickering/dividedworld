/**
 * Acceptance (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 5): what a card becomes when it is set face down (`CardRules.setAs`). A set is free, so
 * a card whose settings cost Aura to play gives the one that costs nothing. The cards here are made for the test.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { decidePlay, decideSet, ok, refuse, type CardRules, type CardTarget } from './cards.ts';

type Settings = Parameters<typeof decidePlay>[1];
const settings = { postEffects: 8, economy: {}, cardSettings: {} } as unknown as Settings;
const post: CardTarget = { reach: 'post', act: 'p1', kind: 'post', length: 10, text: 'some words', links: [] };

interface Config { readonly size: number; readonly tag?: string }

/** A Move whose size costs Aura: 0 at 1, more above. `setAs` sets it face down at size 1. */
function sized(more: Record<string, unknown> = {}): { card: CardRules; asked: unknown[] } {
  const asked: unknown[] = [];
  const card = {
    key: 'sized',
    name: 'Sized',
    alignment: 'salty',
    rarity: 'rare',
    playPrice: (_s: Settings, _t: CardTarget, config: Config) => (config.size - 1) * 100,
    canApply: () => ok(undefined),
    validateConfig: (raw: unknown) => {
      const given = (raw ?? {}) as { size?: unknown; tag?: unknown };
      const size = given.size ?? 1;
      if (typeof size !== 'number' || !Number.isInteger(size) || size < 1 || size > 9) return refuse('a size from 1 to 9');
      return ok(typeof given.tag === 'string' ? { size, tag: given.tag } : { size });
    },
    setAs: (config: Config) => {
      asked.push(config);
      return { ...config, size: 1 };
    },
    ...more,
  } as unknown as CardRules;
  return { card, asked };
}

/** A card another may name as the one it catches: a Move cast on a post, no rarer than rare. */
const named = (key: string) => sized({ key, name: key, rarity: 'common', setAs: undefined }).card;

const set = (card: CardRules, config: unknown, cards: readonly CardRules[] = [card]) => decideSet(card, settings, post, [], config, cards);

describe('a card with setAs, set face down', () => {
  test('is set with the configuration setAs gives, at no price, whatever was chosen', () => {
    for (const raw of [undefined, {}, ...Array.from({ length: 9 }, (_, i) => ({ size: i + 1 })), { size: 7, tag: 'kept' }]) {
      const { card } = sized({ setAs: (c: Config) => ({ ...c, size: 1, set: true }) });
      const got = set(card, raw);
      assert.ok(got.ok, JSON.stringify(raw));
      assert.equal(got.value.price, 0, JSON.stringify(raw));
      assert.deepEqual(got.value.config, { size: 1, ...((raw as { tag?: string } | undefined)?.tag ? { tag: 'kept' } : {}), set: true }, JSON.stringify(raw));
    }
  });

  test('gives setAs the configuration as validateConfig returns it', () => {
    const { card, asked } = sized();
    assert.ok(set(card, { extra: 'dropped', size: 4 }).ok);
    assert.ok(asked.length > 0, 'setAs was not called');
    for (const config of asked) assert.deepEqual(config, { size: 4 });
  });

  test('[holds] is refused as before where validateConfig refuses, and setAs is not called', () => {
    for (const size of [0, 10, 1.5, 'big']) {
      const { card, asked } = sized();
      assert.deepEqual(set(card, { size }), { ok: false, why: 'a size from 1 to 9' }, String(size));
      assert.equal(asked.length, 0);
    }
  });

  test('catches the card the configuration setAs gives names', () => {
    const { card } = sized({
      play: 'set',
      trap: { trigger: { on: 'cast' } },
      validateConfig: (raw: unknown) => ok(raw),
      catches: (c: { card: string }) => c.card,
      setAs: () => ({ card: 'second' }),
    });
    const got = set(card, { card: 'first' }, [card, named('first'), named('second')]);
    assert.ok(got.ok, got.ok ? '' : got.why);
    assert.equal(got.value.catches, 'second');
    assert.deepEqual(got.value.config, { card: 'second' });
  });

  test('waits for the phrase of the configuration setAs gives', () => {
    const { card } = sized({
      validateConfig: (raw: unknown) => ok(raw),
      setPhrase: (c: { phrase: string }) => c.phrase,
      setAs: () => ({ phrase: 'the one that costs nothing' }),
    });
    const got = set(card, { phrase: 'the one chosen' });
    assert.ok(got.ok, got.ok ? '' : got.why);
    assert.equal(got.value.phrase, 'the one that costs nothing');
    assert.deepEqual(got.value.config, { phrase: 'the one that costs nothing' });
  });
});

describe('everywhere else', () => {
  test('[holds] a face-up play never calls setAs, and keeps the chosen configuration and price', () => {
    for (let size = 1; size <= 9; size++) {
      const { card, asked } = sized();
      const got = decidePlay(card, settings, post, [], { size }, '');
      assert.ok(got.ok);
      assert.deepEqual(got.value.config, { size });
      assert.equal(got.value.price, (size - 1) * 100);
      assert.equal(asked.length, 0);
    }
  });

  test('[holds] a card with no setAs is set with the configuration as chosen, at no price', () => {
    for (let size = 1; size <= 9; size++) {
      const { card } = sized({ setAs: undefined });
      const got = set(card, { size });
      assert.ok(got.ok);
      assert.deepEqual(got.value, { price: 0, config: { size } });
    }
  });
});
