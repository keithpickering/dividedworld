/**
 * Acceptance (docs/plans/2026-12-18-front-door-moments-plan.md, Task 2): As it landed on the front door. Every staged play has the button in its
 * Lens row; pressing it draws the post's moment (the plays up to that one, none with a saved state), Back to now draws the live post, Reset
 * draws the play's effect again, a play's Lens row gives its staged time, and nothing is asked of the world's API. The cards are the test's own:
 * an effect that draws what it is given (its plays' ids, which have a saved state, whether it is a moment's).
 */
import * as React from 'react';
import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { FrontDoor } from './FrontDoor.tsx';
import { stagedPlayAt } from './moments.ts';

const PREFIX = 'front-door:play:';
/* Every mount of an effect, by card and whether it drew a moment, so a remount is seen. */
let mounts: { card: string; moment: boolean }[] = [];
const art = { color: 'currentColor', ink: 'currentColor', canvas: '', mark: '', credit: 'Test' };
const cardUi = (key: string) => ({
  key, summary: 'x', lasts: () => 'Until it ends', effect: () => key, art,
  Effect: ({ children, plays, states, moment }: { children?: React.ReactNode; plays: readonly { id: string }[]; states: Readonly<Record<string, unknown>>; moment?: unknown }) => {
    React.useEffect(() => { mounts.push({ card: key, moment: Boolean(moment) }); }, []);
    return (
      <div
        data-kb-fx={key} data-kb-fx-plays={plays.map((p) => p.id.replace(PREFIX, '')).join(',')} data-kb-fx-saved={plays.filter((p) => states[p.id] !== undefined).map((p) => p.id.replace(PREFIX, '')).join(',')}
        data-kb-fx-moment={String(Boolean(moment))}
      >{children}</div>
    );
  },
});
const stk = { ...testInstance.cards[0]!, key: 'stk', name: 'Stk', stack: 3, reaches: ['post' as const], validateState: (s: unknown) => ({ ok: true as const, value: s }) };
const instance = { ...testInstance, cards: [...testInstance.cards, stk] };
const cards = [cardUi('whoops'), cardUi('stk')] as never;

/* Post 1: a stacking card's two plays with a play of another card between them, the first saved partway. Post 2: one play. */
const door = {
  title: 'A door', label: 'Sample thread, made up', note: 'A note.', prompt: { title: 'Who?', line: 'A game.' },
  cast: [{ key: 'ann', name: 'Ann', rank: 0, posts: 12 }, { key: 'bo', name: 'Bo', rank: 1, posts: 3 }],
  posts: [
    { by: 'ann', body: 'First post.', reactions: {}, plays: [
      { id: 'p', card: 'stk', by: 'bo', config: {}, layer: 1, state: { washed: 0.5 } },
      { id: 'q', card: 'whoops', by: 'ann', config: {} },
      { id: 'r', card: 'stk', by: 'ann', config: {}, layer: 2 },
    ] },
    { by: 'bo', body: 'Second post.', reactions: {}, plays: [{ id: 's', card: 'whoops', by: 'ann', config: {} }] },
  ],
} as never;
const bareDoor = { ...(door as object), posts: [{ by: 'ann', body: 'Alone.', reactions: {} }] } as never;
const PLAY_CARD: Record<string, string> = { p: 'Stk', q: 'Whoops', r: 'Stk', s: 'Whoops' };
const PLAY_POST: Record<string, number> = { p: 1, q: 1, r: 1, s: 2 };

/** The names of every method of the backend called while the page is open, the frame's own providers' calls (a bare element's) taken out. */
async function calledBy(element: React.ReactElement, options: { frontDoor?: unknown } = {}, use: () => Promise<void> = async () => {}) {
  const run = async (el: React.ReactElement, opts: object, use: () => Promise<void> = async () => {}) => {
    const fake = buildWorld(undefined, instance);
    const names = new Set<string>();
    for (const [key, value] of Object.entries(fake)) {
      if (typeof value === 'function' && key !== 'now') (fake as unknown as Record<string, unknown>)[key] = (...a: unknown[]) => { names.add(key); return (value as (...x: unknown[]) => unknown)(...a); };
    }
    const { unmount } = renderIn(fake, el, { instance, cards, ...opts } as never);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await use();
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    unmount();
    return names;
  };
  const baseline = await run(<p>nothing</p>, {});
  cleanup();
  return { baseline, page: await run(element, options, use) };
}

function draw(frontDoor: unknown = door) {
  renderIn(buildWorld(undefined, instance), <FrontDoor />, { instance, cards, frontDoor } as never);
}
const article = (n: number) => document.querySelector<HTMLElement>(`[data-kb-seq="${n}"]`)!;
const tag = (n: number) => within(article(n)).queryByRole('group', { name: /^As it landed/u });
/** Open the Lens on the card's mark on post `n`, and give the open dialog. */
async function lensOf(n: number, card: string) {
  await userEvent.click(within(article(n).querySelector<HTMLElement>('.kb-act-meta')!).getByRole('button', { name: new RegExp(card, 'u') }));
  return screen.findByRole('dialog', { name: 'Cards on this post' });
}
const rowOf = (lens: HTMLElement, id: string) => lens.querySelector<HTMLElement>(`[data-kb-play="${PREFIX}${id}"]`)!;
/** Press As it landed on play `id`, wait for the moment's plate (the group named "As it landed…"), and give the post: the plate holds the label and the buttons, and the post holds the moment's words and effects. */
async function landed(id: string) {
  const n = PLAY_POST[id]!;
  const lens = await lensOf(n, PLAY_CARD[id]!);
  await userEvent.click(within(rowOf(lens, id)).getByRole('button', { name: 'As it landed' }));
  await within(article(n)).findByRole('group', { name: /^As it landed/u });
  return article(n);
}
const fx = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('[data-kb-fx]')].map((e) => ({ card: e.dataset.kbFx, plays: e.dataset.kbFxPlays, saved: e.dataset.kbFxSaved, moment: e.dataset.kbFxMoment }));
const playsDrawn = (root: ParentNode) => fx(root).flatMap((e) => (e.plays ?? '').split(',').filter((x) => x !== '')).sort();
const savedDrawn = (root: ParentNode) => fx(root).flatMap((e) => (e.saved ?? '').split(',').filter((x) => x !== ''));

beforeEach(() => { mounts = []; });
afterEach(() => cleanup());

describe('As it landed is on the door\'s plays', () => {
  test.each(['p', 'q', 'r', 's'])('play %s has the button in its Lens row, and the Lens has no Spin thread and no Go to post', async (id) => {
    draw();
    const lens = await lensOf(PLAY_POST[id]!, PLAY_CARD[id]!);
    const row = rowOf(lens, id);
    expect(row, `no Lens row for ${id}`).not.toBeNull();
    expect(within(row).getByRole('button', { name: 'As it landed' })).toBeInTheDocument();
    expect(within(lens).queryByRole('button', { name: 'Spin thread' })).toBeNull();
    expect(within(lens).queryByRole('link', { name: 'Go to post' })).toBeNull();
  });

  test('a play\'s row gives its staged time as a <time dateTime>', async () => {
    draw();
    const stkLens = await lensOf(1, 'Stk');
    expect(rowOf(stkLens, 'p').querySelector('time')).toHaveAttribute('datetime', stagedPlayAt(0, 0, 2));
    expect(rowOf(stkLens, 'r').querySelector('time')).toHaveAttribute('datetime', stagedPlayAt(0, 2, 2));
    const whoopsLens = await lensOf(1, 'Whoops');
    expect(rowOf(whoopsLens, 'q').querySelector('time')).toHaveAttribute('datetime', stagedPlayAt(0, 1, 2));
    const other = await lensOf(2, 'Whoops');
    expect(rowOf(other, 's').querySelector('time')).toHaveAttribute('datetime', stagedPlayAt(1, 0, 2));
  });
});

describe('pressing As it landed', () => {
  test('draws the moment in place of the post\'s body: the tag, Reset and Back to now', async () => {
    draw();
    const frame = await landed('q');
    expect(within(frame).getByText(/^As it landed/u)).toBeInTheDocument();
    expect(within(frame).getByRole('button', { name: 'Reset' })).toBeInTheDocument();
    expect(within(frame).getByRole('button', { name: 'Back to now' })).toBeInTheDocument();
    expect(within(frame).getByText('First post.')).toBeInTheDocument();
    expect(tag(2)).toBeNull();
  });

  test('play 0\'s moment draws its own effect alone, and with no saved state though the door gave it one', async () => {
    draw();
    const frame = await landed('p');
    expect(playsDrawn(frame)).toEqual(['p']);
    expect(savedDrawn(frame)).toEqual([]);
    expect(fx(frame).every((e) => e.moment === 'true')).toBe(true);
  });

  test('play 1\'s moment draws plays 0 and 1, and none listed after it', async () => {
    draw();
    const frame = await landed('q');
    expect(playsDrawn(frame)).toEqual(['p', 'q']);
    expect(savedDrawn(frame)).toEqual([]);
  });

  test('the last play\'s moment draws every play of its post, none with a saved state', async () => {
    draw();
    const frame = await landed('r');
    expect(playsDrawn(frame)).toEqual(['p', 'q', 'r']);
    expect(savedDrawn(frame)).toEqual([]);
  });

  test('the live effects are not drawn beside the moment, and another post is untouched', async () => {
    draw();
    await landed('q');
    expect(fx(article(1)).filter((e) => e.moment === 'false')).toEqual([]);
    expect(fx(article(2))).toEqual([{ card: 'whoops', plays: 's', saved: '', moment: 'false' }]);
  });

  test('Back to now draws the live post again: every play\'s effect, with the door\'s saved state', async () => {
    draw();
    const frame = await landed('q');
    await userEvent.click(within(frame).getByRole('button', { name: 'Back to now' }));
    expect(tag(1)).toBeNull();
    expect(playsDrawn(article(1))).toEqual(['p', 'q', 'r']);
    expect(savedDrawn(article(1))).toEqual(['p']);
    expect(fx(article(1)).every((e) => e.moment === 'false')).toBe(true);
  });

  test('Reset draws play j\'s effect again from its landing: it remounts', async () => {
    draw();
    const frame = await landed('q');
    const before = mounts.filter((m) => m.card === 'whoops' && m.moment).length;
    expect(before).toBeGreaterThan(0);
    await userEvent.click(within(frame).getByRole('button', { name: 'Reset' }));
    await within(article(1)).findByRole('group', { name: /^As it landed/u });
    expect(mounts.filter((m) => m.card === 'whoops' && m.moment).length).toBeGreaterThan(before);
    expect(playsDrawn(article(1))).toEqual(['p', 'q']);
  });

  test('a second press on another play of the same post shows that play\'s moment', async () => {
    draw();
    await landed('q');
    const frame = await landed('r');
    expect(playsDrawn(frame)).toEqual(['p', 'q', 'r']);
  });
});

describe('nothing on the door asks the world', () => {
  test('no API method is called by the door, before the press or after, and playMoment least of all', async () => {
    const { baseline, page } = await calledBy(<FrontDoor />, { frontDoor: door }, async () => {
      const lens = await lensOf(1, 'Whoops');
      await userEvent.click(within(rowOf(lens, 'q')).getByRole('button', { name: 'As it landed' }));
      const frame = await within(article(1)).findByRole('group', { name: /^As it landed/u });
      await userEvent.click(within(frame).getByRole('button', { name: 'Reset' }));
      await userEvent.click(within(await within(article(1)).findByRole('group', { name: /^As it landed/u })).getByRole('button', { name: 'Back to now' }));
    });
    expect(page.has('playMoment')).toBe(false);
    expect([...page].filter((n) => !baseline.has(n))).toEqual([]);
  });
});

describe('a door with no plays', () => {
  test('[holds] one post and no plays draws its words, with no mark and no As it landed', () => {
    draw(bareDoor);
    expect(screen.getByText('Alone.')).toBeInTheDocument();
    expect(document.querySelectorAll('.kb-mark')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'As it landed' })).toBeNull();
  });
});
