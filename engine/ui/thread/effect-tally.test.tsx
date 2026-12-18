/**
 * A post's effects are given the post's counts (`EffectProps.tally`): the thread's tallies store reaches `PostEffects` from `Post`.
 * The cards here are the engine's own test cards, never an instance's.
 */
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import type { CardUi, EffectProps } from '../cards/types.ts';
import { LoadedThread } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';

const rules = (key: string): CardRules => ({
  key, name: key, alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], playPrice: () => 0, validateConfig: (c) => ok(c ?? {}),
  canApply: (t, e, _c, now) => landsOn({ key, reaches: ['post'] }, t, e, now),
  lasts: { unit: 'day', count: 1 },
});
const instance: Instance = { ...testInstance, cards: [...testInstance.cards, rules('counter')] };
const Counter = ({ tally, children }: EffectProps) => <div data-testid="fx-counter" data-tally={tally === null ? 'null' : JSON.stringify(tally)}>{children}</div>;
const cards: CardUi[] = [{ key: 'counter', art: { color: '#000000', ink: '#ffffff', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => 'counter', Effect: Counter, readsTally: true }];

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('a post in a thread hands its effect the post\'s counts', () => {
  test('equal to the thread\'s tally for that post', async () => {
    const fake = buildWorld(undefined, instance);
    const me = fake.seed.account('me');
    const other = fake.seed.account('other');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
    const spritey = fake.seed.character(other, 'Spritey', 'face');
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    const second = fake.seed.post(thread, pipe, 'post 2');
    fake.seed.card(spritey, second, 'counter');
    fake.seed.tally(second, { fire: 3, tea: 1 });
    fake.signInAs(me);
    renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, cards, instance });
    const article = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const fx = await within(article).findByTestId('fx-counter');
    expect(JSON.parse(fx.dataset.tally!)).toEqual({ fire: 3, tea: 1 });
  });
});
