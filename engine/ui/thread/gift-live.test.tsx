/**
 * A box opened while a reader is on the thread (docs/plans/2026-11-28-gear-in-the-giftbox-plan.md, Task 6): the post's author's `open_gift` Act is heard on the thread's channel, and the box's mark says "Opened"
 * without a read again, for the reader and for the author's own Lens. The cards are the engine's own test cards.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { createFake } from '../data/fake.ts';
import { Frame } from '../frame/Frame.tsx';
import { renderIn, testInstance } from '../test-world.tsx';
import { LoadedThread } from '../loaded.tsx';

const base = { playPrice: () => 0, validateConfig: (c: unknown) => ok(c ?? {}) };
const box: CardRules = { ...base, key: 'present', name: 'Present For You', alignment: 'sweet', rarity: 'uncommon', wraps: true, stack: 1, canApply: (t, e, _c, now) => landsOn({ key: 'present', stack: 1 }, t, e, now) };
const blot: CardRules = { ...base, key: 'blot', name: 'Blot', alignment: 'salty', rarity: 'common', stack: 2, canApply: () => ok(undefined) };
const instance: Instance = { ...testInstance, cards: [box, blot] };

vi.setConfig({ testTimeout: 20_000 });
class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('a box opened while the page is open, heard on the thread', () => {
  test('the box\'s mark says it was opened without the page being read again', async () => {
    const fake = createFake({ instance, now: () => Date.now() });
    const reader = fake.seed.account('reader');
    const giver = fake.seed.account('giver');
    const author = fake.seed.account('author');
    const giverFace = fake.seed.character(giver, 'Giver', 'face');
    const authorFace = fake.seed.character(author, 'Author', 'face');
    const { thread, act: post } = fake.seed.thread('general', authorFace, 'Wrapped', 'the words');
    fake.seed.cards(giver, { present: 1, blot: 1 });
    fake.seed.wallet(giver, 900);
    fake.signInAs(giver);
    const wrapped = await fake.playCard('present', giverFace, post, {}, '', 'post', undefined, undefined, undefined, undefined, { kind: 'card', card: 'blot', config: {}, how: 'give' });
    expect(wrapped.ok).toBe(true);
    const id = wrapped.ok ? wrapped.value.id : '';
    fake.signInAs(reader);
    /* The box is on the page from its first read, as for a reader who was already here. */
    renderIn(fake, <Frame><LoadedThread thread={thread} /></Frame>, { path: `/t/${thread}`, instance });
    await screen.findByRole('article', { name: /^Post 1 /u });
    const mark = () => document.getElementById('post-1')!.querySelector('.kb-mark[data-kb-card="present"]');
    await waitFor(() => expect(mark()).not.toBeNull(), { timeout: 5_000 });
    expect(mark()!.getAttribute('aria-label')).not.toMatch(/Opened/);
    const reread = vi.spyOn(fake, 'cardEnds');
    fake.signInAs(author);
    expect((await fake.openGift(id)).ok).toBe(true);
    fake.signInAs(reader);
    await waitFor(() => expect(mark()!.getAttribute('aria-label')).toMatch(/Opened/), { timeout: 5_000 });
    expect(reread, 'the box was heard, not read again').not.toHaveBeenCalled();
    expect(within(document.getElementById('post-1')!).queryByRole('button', { name: /^Open$/u })).toBeNull();
  });
});
