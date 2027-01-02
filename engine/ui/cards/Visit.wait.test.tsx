/** "Talk it down" while a try is out, the flag lit and dark. */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { CUE_WORLD, heard } from '../glass/cue-recorder.ts';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import { attrs, BUSY, HELD, hold, REST } from '../test-wait.ts';
import { renderIn } from '../test-world.tsx';
import { LoadedThread } from '../loaded.tsx';
import { article, cards, instance, lensHooks, width, world } from './test-lens.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));
vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

lensHooks();
beforeEach(() => { where.value = 'dev'; });
afterEach(() => { cleanup(); resetSound(); });

const QUIZ = { kind: 'quiz', question: 'Which?', choices: ['A', 'B'], answer: 'B' } as const;
/* A dead control sounds a button of the glass as `dead`. */
const DEAD_CUE = /^dead/u;
/* Shut of its own accord, a try spent: dimmed, never `held`. */
const SHUT = { busy: null, dim: 'true', held: null, disabled: false };

async function visit(challenge: typeof QUIZ | { kind: 'bribe'; price: number } = QUIZ, wrongBefore = false) {
  width(false);
  const w = world();
  const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod', { pronouns: PRONOUN_PRESETS.they });
  w.fake.seed.wallet(w.me, 500);
  const began = w.fake.seed.visit(clerk, w.second, { at: w.fake.clock.now(), endsInMs: 3_600_000, line: 'Inspection.', challenge });
  if (wrongBefore) expect(await w.fake.intercept(w.pipe, began, 'A')).toMatchObject({ ok: true, value: { succeeded: false } });
  setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
  renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards, copy: { modRole: 'A Moderator' }, ...CUE_WORLD });
  await userEvent.click(await within(await article(2)).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
  const lens = screen.getByRole('dialog', { name: /^Visit/u });
  await waitFor(() => expect(lens.querySelector('.kb-visit')).not.toHaveAttribute('aria-busy'));
  const button = (name: string | RegExp) => within(lens).getByRole<HTMLButtonElement>('button', { name });
  return { w, lens, button, tries: hold(w.fake, 'intercept') };
}
const swap = (b: Element) => b.querySelector(':scope > .kb-wait-swap');

describe('lit', () => {
  test('a quiz: the answer pressed is busy with focus and the meter, the other held and lit, every press silent, and a refusal returns all to rest', async () => {
    const { button, tries } = await visit();
    const a = button('A');
    const b = button('B');
    heard();
    await userEvent.click(b);
    expect(attrs(b)).toEqual(BUSY);
    expect(attrs(a)).toEqual(HELD);
    expect(b).toHaveFocus();
    expect(a).toHaveClass('kb-glass-lit');
    expect(b).toHaveClass('kb-glass-lit');
    expect([...swap(b)!.children].map((c) => c.classList[0])).toEqual(['kb-kit-tile-label', 'kb-spinner']);
    await waitFor(() => expect(swap(b)).toHaveAttribute('data-kb-waiting', ''));
    expect(swap(a)).not.toHaveAttribute('data-kb-waiting');
    heard();
    await userEvent.click(a);
    await userEvent.click(b);
    expect(heard()).toEqual([]);
    expect(tries.spy).toHaveBeenCalledTimes(1);
    await tries.answer({ ok: false, error: 'No.' });
    expect(attrs(a)).toEqual(REST);
    expect(attrs(b)).toEqual(REST);
    expect(swap(b)).not.toHaveAttribute('data-kb-waiting');
  });

  test('a thrown error returns all to rest', async () => {
    const { button, tries } = await visit();
    await userEvent.click(button('A'));
    expect(attrs(button('A'))).toEqual(BUSY);
    await tries.fail();
    expect(attrs(button('A'))).toEqual(REST);
    expect(attrs(button('B'))).toEqual(REST);
  });

  test('through the reread, where the try is spent, the pressed tile stays busy and lit and the other is shut as a spent one is, still silent', async () => {
    const { w, button, tries } = await visit();
    const reads = hold(w.fake, 'visitStory');
    await userEvent.click(button('A'));
    await tries.answer({ ok: true, value: { act: 'x', succeeded: false } });
    await waitFor(() => expect(button('A')).toHaveAttribute('aria-pressed', 'true'));
    expect(attrs(button('A'))).toEqual(BUSY);
    expect(button('A')).toHaveClass('kb-glass-lit');
    expect(attrs(button('B'))).toEqual(SHUT);
    expect(button('B')).not.toHaveClass('kb-glass-lit');
    heard();
    await userEvent.click(button('B'));
    expect(heard()).toEqual([]);
    await reads.answer();
    await waitFor(() => expect(attrs(button('A'))).toEqual(SHUT));
    expect(button('A')).not.toHaveClass('kb-glass-lit');
    await userEvent.click(button('A'));
    expect(heard().some((k) => DEAD_CUE.test(k))).toBe(true);
    expect(tries.spy).toHaveBeenCalledTimes(1);
  });

  test('a quiz this character got wrong before the Lens opened is shut, not held, and tries nothing', async () => {
    const { lens, button, tries } = await visit(QUIZ, true);
    expect(within(lens).getByText('Pipewrench tried this visit and was wrong.')).toBeInTheDocument();
    for (const name of ['A', 'B']) expect(attrs(button(name))).toEqual(SHUT);
    expect(button('A')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(button('B'));
    expect(tries.spy).not.toHaveBeenCalled();
  });

  test('a bribe\'s one button is busy from the press', async () => {
    const { button, tries } = await visit({ kind: 'bribe', price: 50 });
    const pay = button(/^Pay /u);
    await userEvent.click(pay);
    expect(attrs(pay)).toEqual(BUSY);
    await waitFor(() => expect(swap(pay)).toHaveAttribute('data-kb-waiting', ''));
    await userEvent.click(pay);
    expect(tries.spy).toHaveBeenCalledTimes(1);
    await tries.fail();
    expect(attrs(pay)).toEqual(REST);
  });

  test('the meter fits the tile and a held answer keeps its full strength', () => {
    const css = readFileSync('engine/ui/cards/visit.css', 'utf8');
    expect(css).toContain('.kb-visit-choice .kb-spinner { height: 1em; }');
    /* `:where` keeps the rule's weight, so the pressed answer's full strength still beats it. */
    expect(css).toContain('.kb-visit-choice[aria-disabled="true"]:not(:where([data-kb-wait-held])) {');
  });
});

describe('dark', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('every answer is shut while a try is out, with no swap, and a press sounds as a dead control', async () => {
    const { button, tries } = await visit();
    await userEvent.click(button('A'));
    for (const name of ['A', 'B']) {
      expect(attrs(button(name))).toEqual(SHUT);
      expect(button(name)).not.toHaveClass('kb-glass-lit');
      expect([...button(name).children].map((c) => c.classList[0])).toEqual(['kb-kit-tile-label']);
    }
    heard();
    await userEvent.click(button('B'));
    expect(heard().some((k) => DEAD_CUE.test(k))).toBe(true);
    expect(tries.spy).toHaveBeenCalledTimes(1);
  });
});
