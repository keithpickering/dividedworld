/**
 * The Pound in a thread: the three lines its Acts draw, and the class an adoption clears from a postbit, on a page read, for an author who arrives live and as the placement lands.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { Act } from '../data/api.ts';
import { LoadedThread } from '../loaded.tsx';
import { adoptionInstance, poundWorld } from '../pound-world.ts';
import { renderIn, tapThread } from '../test-world.tsx';

afterEach(() => { cleanup(); });

const open = (w: ReturnType<typeof poundWorld>, thread: string) => renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, instance: adoptionInstance });
const article = (seq: number) => document.getElementById(`post-${seq}`)!;
const shown = () => [...document.querySelectorAll('.kb-postbit')].map((p) => p.textContent ?? '');
const revealedIn = (seq: number) => within(article(seq)).queryByText(/^Revealed:/u);
const read = async (w: ReturnType<typeof poundWorld>, id: string): Promise<Act> => (await w.fake.actsById([id]))[0]!;

describe('the Pound in a thread', () => {
  test('a give-up is a plain line under the mask\'s postbit, with reactions, a Spin and no Quote or Edit', async () => {
    const w = poundWorld();
    const pound = await w.giveUp();
    open(w, pound);
    await screen.findByText('Spritey was given up to the Pound.');
    const post = article(1);
    expect(post.querySelector('.kb-postbit')).not.toBeNull();
    expect(post.querySelector('[data-kb-content-area] p.kb-act-line')).not.toBeNull();
    expect(post.hasAttribute('data-kb-event')).toBe(false);
    expect(post.querySelector('.kb-reactions')).not.toBeNull();
    expect(within(post).getByRole('button', { name: /Spin thread/u })).toBeTruthy();
    expect(within(post).queryByRole('button', { name: /Quote|Edit|Report/u })).toBeNull();
    expect(revealedIn(1)).not.toBeNull();
  });

  test('a placement names the given-up mask, then says the agency\'s line, and the mask\'s class is gone', async () => {
    const w = poundWorld();
    const pound = await w.giveUp();
    w.place('A good home.');
    open(w, pound);
    await screen.findByText('Spritey was adopted.');
    expect(screen.getByText('A good home.').tagName).toBe('P');
    await waitFor(() => expect(revealedIn(1)).toBeNull());
  });

  test('a placement whose give-up is not on the page finds the mask by reading it', async () => {
    const w = poundWorld();
    const pound = await w.giveUp();
    w.place('A good home.');
    const all = (await w.fake.acts(pound, 1, 20)).find((a) => a.kind === 'placement')!;
    const page = await w.fake.threadPage(pound, { page: 1 }, 20, []);
    w.fake.threadPage = async () => ({ ...page!, acts: page!.acts.filter((a) => a.id === all.id) });
    open(w, pound);
    await screen.findByText('Spritey was adopted.');
  });

  test('a placement landing live takes "Revealed:" off the given-up mask\'s postbit', async () => {
    const w = poundWorld();
    const pound = await w.giveUp();
    const tap = tapThread(w.fake);
    open(w, pound);
    await screen.findByText('Spritey was given up to the Pound.');
    expect(revealedIn(1)).not.toBeNull();
    w.place();
    const placed = (await w.fake.acts(pound, 1, 20)).find((a) => a.kind === 'placement')!;
    await act(async () => { tap().onAct?.(placed); });
    await screen.findByText('Spritey was adopted.');
    await waitFor(() => expect(revealedIn(1)).toBeNull());
  });

  test('an author who arrives live after being adopted shows no class', async () => {
    const w = poundWorld();
    await w.giveUp();
    w.place();
    const tap = tapThread(w.fake);
    open(w, w.thread);
    await screen.findByText('first');
    const posted = w.fake.seed.post(w.thread, w.mask, 'back again', { at: w.fake.now() });
    const live = await read(w, posted);
    await act(async () => { tap().onAct?.(live); });
    await screen.findByText('back again');
    await waitFor(() => expect(shown().some((t) => t.includes('Spritey'))).toBe(true));
    expect(within(article(live.seq!)).queryByText(/^Revealed:/u)).toBeNull();
  });

  test('a take-back and a file nobody was chosen from are lines naming the mask, and clear no class', async () => {
    const w = poundWorld();
    const pound = await w.giveUp();
    w.fake.signInAs(w.giver);
    w.fake.clock.advance(60_000);
    expect((await w.fake.reclaim(w.mask)).ok).toBe(true);
    w.fake.clock.advance(60_000);
    w.fake.closeFile(w.mask, 'nobody', undefined, 'No takers.');
    w.fake.signInAs(w.viewer);
    open(w, pound);
    await screen.findByText('Nobody was chosen for Spritey.');
    await screen.findByText('Spritey was taken back.');
    expect(revealedIn(1)).not.toBeNull();
  });

  test.each([
    ['give_up', 'Spritey was given up to the Pound.'],
    ['placement', 'Spritey was adopted.'],
  ])('a thread spun from a %s draws its line in the ORIGIN box, with no byline and no empty post', async (kind, sentence) => {
    const w = poundWorld();
    const pound = await w.giveUp();
    w.place('A good home.');
    const from = (await w.fake.acts(pound, 1, 20)).find((a) => a.kind === kind)!;
    const made = await w.fake.spin(from.id, w.other, 'Spun off', 'Look at this.');
    if (!made.ok) throw new Error(made.error);
    open(w, made.value.thread.id);
    const box = await screen.findByRole('group', { name: 'Origin' });
    await within(box).findByText(sentence);
    expect(box.querySelector('[data-kb-content-area] p.kb-act-line')?.textContent).toBe(sentence);
    expect(box.querySelector('.kb-origin-byline')).toBeNull();
    if (kind === 'placement') expect(within(box).getByText('A good home.')).toBeTruthy();
  });
});
