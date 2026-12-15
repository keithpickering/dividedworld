/**
 * The Lens's sounds (the glass sounds plan, Task 6's gap; the owner, 2026-12-15: "Marks on a post are not making any noise when tapped -
 * seems logical for them to use the same tap as the 'React' button", chosen as "React tap, Lens silent"): a mark press that opens a Lens
 * plays picker.open; closing it without a pick (the mark again, Esc, the ×) plays picker.close, as the React tile does; another post's mark
 * swaps with one picker.open and no close. The Lens panel itself plays no dialog.* cue, but an End-card confirm inside it is an Overlay and
 * still sounds as a dialog. Cues come from the press and close handlers, never from mount or unmount: leaving the page with a Lens open, or a
 * board held under the glass, sounds nothing. Through the real `useCue` path.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Id } from '../data/api.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { CUE_WORLD, heard } from '../glass/cue-recorder.ts';
import { LoadedThread } from '../loaded.tsx';
import { useLocation, useNavigate } from '../router.tsx';
import type { CardUi } from './types.ts';

vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

const KEYS = ['k1', 'k2', 'k3'] as const;
const instance = { ...testInstance, cards: KEYS.map((key, i) => ({ ...testInstance.cards[0]!, key, name: `Card ${i + 1}` })) };
const art = { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' };
const cards: CardUi[] = KEYS.map((key) => ({ key, describe: () => 'Does a thing.', summary: 'Does a thing.', art }));

function world(admin = false) {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  const third = fake.seed.post(thread, spritey, 'post 3');
  fake.signInAs(me);
  if (admin) fake.seed.admin(me);
  const play = (kind: string, on: Id) => { fake.clock.advance(60_000); fake.seed.card(spritey, on, kind, { message: kind }); };
  play('k2', second);
  play('k3', third);
  return { fake, thread };
}
const show = (strict = false, admin = false) => {
  const w = world(admin);
  const page = <LoadedThread thread={w.thread} />;
  renderIn(w.fake, strict ? <StrictMode>{page}</StrictMode> : page, { path: `/t/${w.thread}`, instance, cards, ...CUE_WORLD });
};
/* The app's own way off a thread page: a route change under the router unmounts the page (here, the thread's screen swapped for another, as Routes does). */
function Pages({ thread }: { readonly thread: Id }) {
  const { path } = useLocation();
  const navigate = useNavigate();
  return path === `/t/${thread}` ? <><button type="button" onClick={() => navigate('/elsewhere')}>Leave</button><LoadedThread thread={thread} /></> : <p>Elsewhere</p>;
}
const markOf = async (seq: number, card: string) => within(await screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') })).findByRole('button', { name: new RegExp(`^${card}, \\d plays?`, 'u') });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); localStorage.clear(); heard(); });
/* A removed Lens sounds its close a tick later, and a test's teardown removes it: let that one pass before the next test listens. */
afterEach(async () => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); await new Promise((r) => setTimeout(r, 20)); heard(); });

describe.each([['full', 'smooth'], ['reduce', 'still']] as const)('the Lens\'s sounds at %s motion (feel: %s)', (motion, variant) => {
  const open = 'picker.open';
  const close = 'picker.close';
  beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', motion); });
  const opened = async (strict = false) => {
    show(strict);
    await userEvent.click(await markOf(2, 'Card 2'));
    await settle();
    expect(heard()).toEqual([open]);
  };

  test('a mark press that opens it sounds picker.open once', async () => { await opened(); });
  test('closed by Esc it sounds picker.close once', async () => {
    await opened();
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(heard()).toEqual([close]);
  });
  test('closed by its × it sounds picker.close once', async () => {
    await opened();
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Cards on this post' })).getByRole('button', { name: 'Close' }));
    await settle();
    expect(heard()).toEqual([close]);
  });
  test('closed by its mark it sounds picker.close once', async () => {
    await opened();
    await userEvent.click(await markOf(2, 'Card 2'));
    await settle();
    expect(heard()).toEqual([close]);
  });
  test('under StrictMode each sounds once', async () => {
    await opened(true);
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(heard()).toEqual([close]);
  });
  test('another post\'s mark opened over it sounds picker.open once and no dialog cue', async () => {
    await opened();
    await userEvent.click(await markOf(3, 'Card 3'));
    await settle();
    expect(heard()).toEqual([open]);
  });
  test('another tab of the same Lens is silent', async () => {
    await opened();
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Cards on this post' })).getAllByRole('tab')[0]!);
    await settle();
    expect(heard().filter((k) => k.startsWith('dialog.'))).toEqual([]);
  });

  /* The route change unmounts the whole thread page, Lens with it: an unmount is no press, so nothing is heard, then or a tick later. */
  test('leaving the page with the Lens open sounds nothing', async () => {
    const w = world();
    renderIn(w.fake, <Pages thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards, ...CUE_WORLD });
    await userEvent.click(await markOf(2, 'Card 2'));
    await settle();
    expect(heard()).toEqual([open]);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(screen.getByText('Elsewhere')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Cards on this post' })).toBeNull();
    expect(heard()).toEqual([]);
    await settle();
    expect(heard()).toEqual([]);
  });

  /* The End-card confirm is an Overlay inside the Lens, and still a dialog. */
  test('the End-card confirm inside a Lens sounds dialog.open, and cancelling it dialog.close', async () => {
    show(false, true);
    await userEvent.click(await markOf(2, 'Card 2'));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    await userEvent.click(await within(lens).findByRole('button', { name: /^1 play · / }));
    heard();
    await userEvent.click(await within(lens).findByRole('button', { name: 'End this card' }));
    await settle();
    expect(heard().filter((k) => k.startsWith('dialog.'))).toEqual([`dialog.open:${variant}`]);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await settle();
    expect(heard().filter((k) => k.startsWith('dialog.'))).toEqual([`dialog.close:${variant}`]);
  });
});
