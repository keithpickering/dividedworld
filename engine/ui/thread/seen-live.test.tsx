/**
 * The eye on a thread (the summoned staff plan, Task 6): drawn from what a page read says and what is heard live, on a post's date row and on the ORIGIN box's byline, and never on a post a veil hides
 * the author of. The cards and the personas are the test's own.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { createFake, type Fake } from '../data/fake.ts';
import { Frame } from '../frame/Frame.tsx';
import { LoadedThread } from '../loaded.tsx';
import { renderIn, testCutter, testInstance } from '../test-world.tsx';

const base = { playPrice: () => 0, validateConfig: (c: unknown) => ok(c ?? {}) };
const mask: CardRules = { ...base, key: 'mask', name: 'Mask', alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], lasts: { unit: 'minute', count: 10 }, veil: 'author', canApply: (t, e, _c, now) => landsOn({ key: 'mask', reaches: ['post'] }, t, e, now) };
const blind: CardRules = { ...mask, key: 'blind', name: 'Blind', veil: 'totals', canApply: (t, e, _c, now) => landsOn({ key: 'blind', reaches: ['post'] }, t, e, now) };
const instance: Instance = { ...testInstance, anonymous: { name: 'Nobody', tagline: '' }, cards: [...testInstance.cards, mask, blind, testCutter] };

vi.setConfig({ testTimeout: 30_000 });
class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.stubGlobal('IntersectionObserver', Observer);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function world() {
  const fake = createFake({ instance, now: () => Date.now() });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const cy = fake.seed.account('cy');
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const cyFace = fake.seed.character(cy, 'Cy Face', 'face');
  const one = fake.seed.staff('one', 'Mod One', 'mod');
  const two = fake.seed.staff('two', 'Mod Two', 'member');
  const { thread, act: post } = fake.seed.thread('general', boFace, 'Hello', 'First post');
  fake.seed.cards(ana, { mask: 3, blind: 1, cutter: 1 });
  fake.seed.admin(ana);
  return { fake, ana, bo, cy, anaFace, boFace, cyFace, one, two, thread, post };
}
type World = ReturnType<typeof world>;

const open = (fake: Fake, thread: string, as: string) => { fake.signInAs(as); return renderIn(fake, <Frame><LoadedThread thread={thread} /></Frame>, { path: `/t/${thread}`, instance }); };
const article = (seq: number) => screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') }, { timeout: 5_000 });
const eyes = (el: HTMLElement | Document = document) => [...el.querySelectorAll<HTMLButtonElement>('.kb-seen-button')].map((b) => b.getAttribute('aria-label'));
const eyeOn = async (seq: number, label: string | null) => { const a = await article(seq); await waitFor(() => expect(eyes(a)).toEqual(label === null ? [] : [label]), { timeout: 5_000 }); };
/** Whatever was sent is delivered and drawn. */
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(300); });
const veil = async (w: World) => { w.fake.signInAs(w.ana); const p = await w.fake.playCard('mask', w.anaFace, w.post, {}, ''); if (!p.ok) throw new Error(p.error); return p.value.id; };

describe('the eye on a thread', () => {
  test('is drawn from the page\'s read, on the date row, just before the number', async () => {
    const w = world();
    w.fake.seed.seen(w.one, w.post);
    open(w.fake, w.thread, w.cy);
    await eyeOn(1, 'Seen by Mod One');
    const row = (await article(1)).querySelector('header.kb-act-meta')!;
    const seen = row.querySelector('.kb-seen')!;
    expect(seen.nextElementSibling!.className).toContain('kb-act-number');
    expect(row.querySelector('.kb-act-number')!.parentElement).toBe(row);
  });

  test('is not drawn where the page has no seen field', async () => {
    const w = world();
    const read = w.fake.threadPage.bind(w.fake);
    w.fake.threadPage = async (...args) => { const page = await read(...args); if (page) delete (page as { seen?: unknown }).seen; return page; };
    w.fake.seed.seen(w.one, w.post);
    open(w.fake, w.thread, w.cy);
    await article(1);
    await settle();
    expect(eyes()).toEqual([]);
  });

  test('a live seen adds it with no reload, twice is one, and a second persona is named after the first', async () => {
    const w = world();
    open(w.fake, w.thread, w.cy);
    await article(1);
    await settle();
    expect(eyes()).toEqual([]);
    const pages = vi.spyOn(w.fake, 'threadPage');
    w.fake.seed.seen(w.one, w.post, { live: true });
    await eyeOn(1, 'Seen by Mod One');
    w.fake.seed.seen(w.one, w.post, { live: true });
    await settle();
    await eyeOn(1, 'Seen by Mod One');
    w.fake.clock.advance(1000);
    w.fake.seed.seen(w.two, w.post, { live: true });
    await eyeOn(1, 'Seen by Mod One and Mod Two');
    expect(eyes()).toHaveLength(1);
    expect(pages).not.toHaveBeenCalled();
    /* No post, and nothing announced. */
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.queryByText(/New post by/u)).toBeNull();
  });

  test('a seen on a post of another page breaks nothing, and is there when that page is read', async () => {
    const w = world();
    let last = w.post;
    for (let i = 0; i < 25; i++) last = w.fake.seed.post(w.thread, w.cyFace, `reply ${i}`);
    const { unmount } = open(w.fake, w.thread, w.cy);
    await article(1);
    w.fake.seed.seen(w.one, last, { live: true });
    await settle();
    expect(eyes()).toEqual([]);
    unmount();
    renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}?page=2`, instance });
    await eyeOn(26, 'Seen by Mod One');
  });

  test('a spin\'s opening Act has it', async () => {
    const w = world();
    w.fake.signInAs(w.cy);
    const spun = await w.fake.spin(w.post, w.cyFace, 'About that', 'mine');
    if (!spun.ok) throw new Error(spun.error);
    const page = (await w.fake.threadPage(spun.value.thread.id, { page: 1 }, 5, []))!;
    w.fake.seed.seen(w.one, page.acts[0]!.id);
    open(w.fake, spun.value.thread.id, w.bo);
    await eyeOn(1, 'Seen by Mod One');
  });

  test('a reply a play draws under a post has its own', async () => {
    const w = world();
    const other = w.fake.seed.post(w.thread, w.cyFace, 'second');
    w.fake.signInAs(w.ana);
    const played = await w.fake.playCard('cutter', w.anaFace, other, {}, '', undefined, undefined, undefined, { body: 'cutting in' });
    if (!played.ok) throw new Error(played.error);
    const reply = (await w.fake.threadPage(w.thread, { page: 1 }, 5, []))!.under[0]!.act;
    w.fake.seed.seen(w.one, reply.id);
    open(w.fake, w.thread, w.bo);
    await article(reply.seq!);
    await eyeOn(reply.seq!, 'Seen by Mod One');
    expect(eyes()).toHaveLength(1);
  });

  test('a debut\'s post has one eye, not one on the band too', async () => {
    const w = world();
    w.fake.seed.seen(w.one, w.post);
    open(w.fake, w.thread, w.cy);
    await eyeOn(1, 'Seen by Mod One');
    expect(document.querySelector('[data-kb-event]'), 'the post has its band').not.toBeNull();
    expect(eyes()).toHaveLength(1);
  });
});

describe('the eye under a veil that hides the post\'s author', () => {
  test('a live seen on a veiled post draws none', async () => {
    const w = world();
    await veil(w);
    open(w.fake, w.thread, w.cy);
    await article(1);
    w.fake.seed.seen(w.one, w.post, { live: true });
    await settle();
    expect(eyes()).toEqual([]);
  });

  test('a totals veil hides no reader', async () => {
    const w = world();
    w.fake.signInAs(w.ana);
    expect((await w.fake.playCard('blind', w.anaFace, w.post, {}, '')).ok).toBe(true);
    w.fake.seed.seen(w.one, w.post);
    open(w.fake, w.thread, w.cy);
    await eyeOn(1, 'Seen by Mod One');
  });

  test.each(['the player who wrote it', 'another player'] as const)('for %s: an eye drawn goes as the veil is heard, and comes back when its time passes', async (who) => {
    const w = world();
    w.fake.seed.seen(w.one, w.post);
    const reader = who === 'another player' ? w.cy : w.bo;
    open(w.fake, w.thread, reader);
    await eyeOn(1, 'Seen by Mod One');
    await veil(w);
    w.fake.signInAs(reader);
    await eyeOn(1, null);
    /* What the server says of a veiled post: no readers. */
    expect((await w.fake.threadPage(w.thread, { page: 1 }, 5, []))!.seen).toEqual([]);
    await act(async () => { await vi.advanceTimersByTimeAsync(10 * 60_000 + 5_000); });
    await eyeOn(1, 'Seen by Mod One');
  });

  test('comes back when an admin ends the veil', async () => {
    const w = world();
    w.fake.seed.seen(w.one, w.post);
    open(w.fake, w.thread, w.cy);
    await eyeOn(1, 'Seen by Mod One');
    const play = await veil(w);
    w.fake.signInAs(w.cy);
    await eyeOn(1, null);
    w.fake.signInAs(w.ana);
    expect((await w.fake.reverseCard(play)).ok).toBe(true);
    w.fake.signInAs(w.cy);
    await settle();
    await eyeOn(1, 'Seen by Mod One');
  });
});

describe('the eye on the ORIGIN box', () => {
  const spunFrom = async (w: World) => {
    w.fake.signInAs(w.cy);
    const spun = await w.fake.spin(w.post, w.cyFace, 'About that', 'mine');
    if (!spun.ok) throw new Error(spun.error);
    return spun.value.thread.id;
  };
  const origin = () => screen.findByRole('group', { name: 'Origin' }, { timeout: 5_000 });
  const originEye = async (label: string | null) => { const box = await origin(); await waitFor(() => expect(eyes(box)).toEqual(label === null ? [] : [label]), { timeout: 5_000 }); };

  test('stands on the byline, after the date, from the page\'s read', async () => {
    const w = world();
    const spun = await spunFrom(w);
    w.fake.seed.seen(w.one, w.post);
    open(w.fake, spun, w.cy);
    await originEye('Seen by Mod One');
    const byline = (await origin()).querySelector('.kb-origin-byline')!;
    expect(byline.querySelector('time')!.nextElementSibling!.className).toBe('kb-seen');
  });

  test('takes a live seen of the origin post', async () => {
    const w = world();
    const spun = await spunFrom(w);
    open(w.fake, spun, w.cy);
    await originEye(null);
    w.fake.seed.seen(w.two, w.post, { live: true });
    await originEye('Seen by Mod Two');
  });

  test('draws none while the origin post is veiled, and none as a veil is heard', async () => {
    const w = world();
    const spun = await spunFrom(w);
    w.fake.seed.seen(w.one, w.post);
    open(w.fake, spun, w.cy);
    await originEye('Seen by Mod One');
    await veil(w);
    w.fake.signInAs(w.cy);
    await originEye(null);
    cleanup();
    open(w.fake, spun, w.cy);
    await origin();
    await settle();
    expect(eyes()).toEqual([]);
  });
});
