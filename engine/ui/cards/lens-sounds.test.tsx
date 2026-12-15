/**
 * The Lens's sounds (the glass sounds plan, Task 6's gap, answered by the owner: "Lens should make noise, and the same used for a
 * dialog is probably fine"): dialog.open once as it opens, dialog.close once as it starts to leave, whichever way it was closed, as
 * Overlay's are (glass/Overlay.test.tsx), through the real `useCue` path. At full motion a closed Lens plays an exit first (its close is
 * sounded as the exit starts); under Off it is removed at once (its close is sounded a tick later, so StrictMode's rehearsal is not one).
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

function world() {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  const third = fake.seed.post(thread, spritey, 'post 3');
  fake.signInAs(me);
  const play = (kind: string, on: Id) => { fake.clock.advance(60_000); fake.seed.card(spritey, on, kind, { message: kind }); };
  play('k2', second);
  play('k3', third);
  return { fake, thread };
}
const show = (strict = false) => {
  const w = world();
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
  const open = `dialog.open:${variant}`;
  const close = `dialog.close:${variant}`;
  beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', motion); });
  const opened = async (strict = false) => {
    show(strict);
    await userEvent.click(await markOf(2, 'Card 2'));
    await settle();
    expect(heard()).toEqual([open]);
  };

  test('opening it sounds dialog.open once', async () => { await opened(); });
  test('closed by Esc it sounds dialog.close once', async () => {
    await opened();
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(heard()).toEqual([close]);
  });
  test('closed by its × it sounds dialog.close once', async () => {
    await opened();
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Cards on this post' })).getByRole('button', { name: 'Close' }));
    await settle();
    expect(heard()).toEqual([close]);
  });
  test('closed by its mark it sounds dialog.close once', async () => {
    await opened();
    await userEvent.click(await markOf(2, 'Card 2'));
    await settle();
    expect(heard()).toEqual([close]);
  });
  test('under StrictMode it sounds open once, and a close once', async () => {
    await opened(true);
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(heard()).toEqual([close]);
  });
  test('another post\'s Lens opened over it sounds the first one\'s close, then its own open, each once', async () => {
    await opened();
    await userEvent.click(await markOf(3, 'Card 3'));
    await settle();
    expect(heard()).toEqual([close, open]);
  });

  /*
   * Leaving the page with a Lens open. The route change unmounts the whole thread page, Lens and the presence that would have given it an
   * exit with it, so the Lens has no exit at either motion: its close is the unmount's, sounded a tick later (useDialogCues.ts), once and
   * not at the navigation's own instant. This pins what is heard today; whether a Lens closing as its page is left should sound at all is
   * the owner's to say.
   */
  test('leaving the page with the Lens open sounds dialog.close once, a tick after the navigation, with no exit', async () => {
    const w = world();
    renderIn(w.fake, <Pages thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards, ...CUE_WORLD });
    await userEvent.click(await markOf(2, 'Card 2'));
    await settle();
    expect(heard()).toEqual([open]);
    /* A synchronous press: userEvent's own awaits would let the tick pass inside the press. */
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(screen.getByText('Elsewhere')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Cards on this post' }), 'the page and its Lens are gone at once, with no exit').toBeNull();
    /* Not in the navigation's own act: a tick later. */
    expect(heard(), 'nothing is heard in the navigation itself').toEqual([]);
    await settle();
    expect(heard()).toEqual([close]);
    await settle();
    expect(heard(), 'and nothing after it').toEqual([]);
  });
});
