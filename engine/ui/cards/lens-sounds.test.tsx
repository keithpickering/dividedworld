/**
 * The Lens's sounds (the glass sounds plan, Task 6's gap; the owner, 2026-12-15: "Marks on a post are not making any noise when tapped -
 * seems logical for them to use the same tap as the 'React' button", chosen as "React tap, Lens silent"): a mark press that opens a Lens
 * plays picker.open; closing it without a pick (the mark again, Esc, the ×) plays picker.close, as the React tile does; another post's mark
 * swaps with one picker.open and no close. The Lens panel itself plays no dialog.* cue, but an End-card confirm inside it is an Overlay and
 * still sounds as a dialog. Cues come from the press and close handlers, never from mount or unmount: leaving the page with a Lens open, or a
 * board held under the glass, sounds nothing. Through the real `useCue` path.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Id } from '../data/api.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { CUE_WORLD, heard } from '../glass/cue-recorder.ts';
import { LoadedThread } from '../loaded.tsx';
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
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
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  const third = fake.seed.post(thread, spritey, 'post 3');
  fake.signInAs(me);
  if (admin) fake.seed.admin(me);
  const play = (kind: string, on: Id) => { fake.clock.advance(60_000); fake.seed.card(spritey, on, kind, { message: kind }); };
  play('k2', second);
  play('k3', third);
  return { fake, thread, pipe };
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
    expect(heard()).toEqual([]);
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

/*
 * Report and Appeal (the owner, 2026-12-15, on a8d7f7f): "Any press that opens the Lens sounds picker.open, whether it came from a mark or from
 * Report/Appeal. Pressing Report again while that form is open closes it with picker.close." And of a take-back: "Any close of the Lens that isn't
 * leaving the page sounds picker.close, the take-back included." Spinning from a play closes the Lens to open the spin form on the post, which
 * is no page change and no press of the Lens's close: it sounds no picker.close either. The press sounds, never an effect, so StrictMode sounds once.
 */
describe('the Lens opened and closed by Report, Appeal, a take-back and a spin', () => {
  const open = 'picker.open';
  const close = 'picker.close';
  beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'full'); });
  const reportOf = async (seq: number) => within(await screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') })).findByRole('button', { name: 'Report' });
  const sounded = async () => { await settle(); return heard(); };

  test.each([[false], [true]])('Report opens the form with picker.open once and, pressed again, closes it with picker.close once (StrictMode %s)', async (strict) => {
    show(strict);
    await userEvent.click(await reportOf(2));
    await settle();
    expect(screen.getByRole('dialog', { name: 'Report this post' })).toBeInTheDocument();
    expect(heard().filter((k) => k.startsWith('picker.'))).toEqual([open]);
    await userEvent.click(await reportOf(2));
    await settle();
    expect(screen.queryByRole('dialog', { name: 'Report this post' })).toBeNull();
    expect(heard().filter((k) => k.startsWith('picker.'))).toEqual([close]);
  });

  test('Report over another post\'s open Lens sounds picker.open once, and no close', async () => {
    show();
    await userEvent.click(await markOf(3, 'Card 3'));
    await settle();
    heard();
    await userEvent.click(await reportOf(2));
    expect((await sounded()).filter((k) => k.startsWith('picker.'))).toEqual([open]);
  });

  test('Appeal, in a visit\'s tab, opens the form with picker.open once (the tab is gone behind the form, so there is no second press)', async () => {
    const w = world();
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod', { pronouns: PRONOUN_PRESETS.they });
    const post = w.fake.seed.post(w.thread, w.pipe, 'post 4');
    const visit = w.fake.seed.visit(clerk, post, { at: w.fake.clock.now(), endsInMs: 161 * 60_000, line: 'Routine inspection.' });
    w.fake.seed.visitEnd(visit, { outcome: 'filed', line: 'Stamped, initialed, and filed under D.' });
    w.fake.seed.infraction(visit, { points: 2 });
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards, copy: { modRole: 'A Moderator' }, ...CUE_WORLD });
    await userEvent.click(await within(await screen.findByRole('article', { name: /^Post 4 /u })).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
    const lens = screen.getByRole('dialog', { name: /^Visit/u });
    await waitFor(() => expect(lens.querySelector('.kb-visit')).not.toHaveAttribute('aria-busy'));
    await settle();
    expect(heard()).toEqual([open]);
    await userEvent.click(await within(lens).findByRole('button', { name: 'Appeal \u00b7 0.50 Aura' }));
    await screen.findByRole('dialog', { name: 'Appeal on this post' });
    expect((await sounded()).filter((k) => k.startsWith('picker.'))).toEqual([open]);
  });

  const backWorld = (strict: boolean) => {
    const fake = buildWorld(undefined, instance);
    const me = fake.seed.account('me');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
    const { thread } = fake.seed.thread('general', pipe, 'A thread', 'post 1');
    const post = fake.seed.post(thread, pipe, 'my own post');
    fake.signInAs(me);
    fake.clock.advance(60_000);
    fake.seed.set(pipe, post, 'k2', { at: fake.clock.now() });
    const page = <LoadedThread thread={thread} />;
    renderIn(fake, strict ? <StrictMode>{page}</StrictMode> : page, { path: `/t/${thread}`, instance, cards, ...CUE_WORLD });
  };
  const takeBack = async (strict = false) => {
    backWorld(strict);
    await userEvent.click(await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByRole('button', { name: /^A card set face down/u }));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    await userEvent.click(within(lens).getByRole('button', { name: /^\d+ plays? · / }));
    await settle();
    heard();
    await userEvent.click(within(lens).getByRole('button', { name: 'Take back' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cards on this post' })).toBeNull());
  };

  test.each([[false], [true]])('a take-back that ends the card and closes the Lens sounds picker.close once (StrictMode %s)', async (strict) => {
    await takeBack(strict);
    await settle();
    expect(heard()).toEqual([close]);
  });

  test('Spin thread from a play closes the Lens for the spin form on the post, and sounds no picker.close', async () => {
    show();
    await userEvent.click(await markOf(2, 'Card 2'));
    await settle();
    expect(heard()).toEqual([open]);
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    await userEvent.click(within(lens).getByRole('button', { name: /^\d+ plays? · / }));
    heard();
    await userEvent.click(within(lens).getByRole('button', { name: 'Spin thread' }));
    expect(screen.queryByRole('dialog', { name: 'Cards on this post' })).toBeNull();
    expect(within(await screen.findByRole('article', { name: /^Post 2 /u })).getByRole('form', { name: /^Spin a thread from/u })).toBeInTheDocument();
    expect((await sounded()).filter((k) => k.startsWith('picker.'))).toEqual([]);
  });
});
