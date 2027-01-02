/**
 * A card armed while the Lens covers the page's room closes it, so the posts to play it on come into view (Lens.tsx, #3158): a Lens beside the
 * page stays, putting the card back closes nothing, and a report with words typed in it stays with them. The window is a phone held sideways.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { CUE_WORLD, heard } from '../glass/cue-recorder.ts';
import { LoadedThread } from '../loaded.tsx';
import { PlayProvider, usePlay } from './play.tsx';
import type { CardUi } from './types.ts';

vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

const root = document.documentElement;
const instance = { ...testInstance, cards: ['k1', 'k2'].map((key, i) => ({ ...testInstance.cards[0]!, key, name: `Card ${i + 1}` })) };
const art = { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' };
const cards: CardUi[] = instance.cards.map(({ key }) => ({ key, lasts: () => 'Until it ends', effect: () => 'Does a thing.', summary: 'Does a thing.', art }));

/** What the hand does with a pick: the press arms the card, and focus goes to the button that names it. */
function Hand() {
  const play = usePlay()!;
  return <><p data-testid="armed">{play.armed ?? 'none'}</p>{['k1', 'k2'].map((k) => <button key={k} type="button" onClick={() => play.arm(play.armed === k ? null : k)}>{`Pick ${k}`}</button>)}</>;
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
const pick = async (key: string) => { const b = screen.getByRole('button', { name: `Pick ${key}` }); b.focus(); fireEvent.click(b); await settle(); return b; };
const lens = () => screen.queryByRole('dialog', { name: 'Cards on this post' });
const post = () => screen.findByRole('article', { name: /^Post 2 /u });

async function show(textSize: number) {
  root.setAttribute('data-kb-text-size', String(textSize));
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  fake.signInAs(me);
  fake.clock.advance(60_000);
  fake.seed.card(spritey, second, 'k1', { message: 'x' });
  renderIn(fake, <PlayProvider><LoadedThread thread={thread} /><Hand /></PlayProvider>, { path: `/t/${thread}`, instance, cards, ...CUE_WORLD });
  await post();
  await settle();
}
const openLens = async () => {
  await userEvent.click(await within(await post()).findByRole('button', { name: /^Card 1, \d plays?/u }));
  await settle();
  expect(lens()).not.toBeNull();
  heard();
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollBy = vi.fn() as unknown as typeof window.scrollBy;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 844 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 390 });
  root.setAttribute('data-kb-hud', 'side');
  root.setAttribute('data-kb-motion', 'reduce');
  root.style.setProperty('--kb-hud-side', '120px');
});
afterEach(async () => { cleanup(); for (const a of ['data-kb-hud', 'data-kb-motion', 'data-kb-text-size', 'style']) root.removeAttribute(a); vi.restoreAllMocks(); await new Promise((r) => setTimeout(r, 20)); heard(); });

test('over the room it closes, with its sounds, the card armed and focus left where the hand put it', async () => {
  await show(200);
  await openLens();
  const button = await pick('k2');
  expect(lens()).toBeNull();
  expect(heard()).toEqual(['card.arm:salty', 'picker.close', 'pane.close:still']);
  expect(screen.getByTestId('armed')).toHaveTextContent('k2');
  expect(button).toHaveFocus();
});

test('over the room it stays when the card is put back, and closes for the next card', async () => {
  await show(200);
  await pick('k2');
  await openLens();
  expect(screen.getByTestId('armed')).toHaveTextContent('k2');
  await pick('k2');
  expect(screen.getByTestId('armed')).toHaveTextContent('none');
  expect(lens()).not.toBeNull();
  await pick('k1');
  expect(lens()).toBeNull();
});

test('opened while a card is armed it stays open', async () => {
  await show(200);
  await pick('k2');
  await openLens();
  await settle();
  expect(lens()).not.toBeNull();
});

test('beside the page it stays', async () => {
  await show(100);
  await openLens();
  await pick('k2');
  expect(root).toHaveAttribute('data-kb-float', 'beside');
  expect(lens()).not.toBeNull();
});

test('a report stays while it has words typed in it, and closes with none', async () => {
  await show(200);
  await userEvent.click(await within(await post()).findByRole('button', { name: /^Report/u }));
  await settle();
  const words = within(screen.getByRole('dialog')).getByRole<HTMLTextAreaElement>('textbox');
  fireEvent.change(words, { target: { value: 'He did it.' } });
  await pick('k2');
  expect(words).toBeInTheDocument();
  expect(words).toHaveValue('He did it.');
  fireEvent.change(words, { target: { value: '  ' } });
  await pick('k1');
  expect(screen.queryByRole('dialog')).toBeNull();
});
