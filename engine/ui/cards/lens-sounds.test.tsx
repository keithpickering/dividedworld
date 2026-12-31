/**
 * The Lens's sounds (the glass sounds plan, Task 6's gap; the owner, 2026-12-15: "Marks on a post are not making any noise when tapped -
 * seems logical for them to use the same tap as the 'React' button"; and after it merged: "we should just play a regular button press and
 * dialog open, the same as pressing the 'React' button (not an individual reaction)"). The rule: every press that opens a Lens (a mark,
 * Report, Appeal) sounds as the React button's press does, picker.open then pane.open in the glass's feel (the pane sounds plan, Task 3: the Lens is a pane, which opens with the soft landing, not a dialog's seat), and every press that closes one
 * without leaving the page (the mark or Report again, Esc, the x, a take-back, a Spin thread) sounds picker.close then pane.close, each
 * once. Another post's mark or Report swaps with one open and no close. Another tab of the same Lens, and each control in it, sounds as a
 * button (btn.secondary; the owner: "Tabs in the lens, and button controls for each effect don't make noise. Regular button sounds"). An
 * End-card confirm inside it is an Overlay and is a dialog too. Cues come from the press and close handlers, never from mount or unmount:
 * leaving the page with a Lens open, a close no press made, or a board held under the glass sounds nothing. Through the real `useCue` path.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { usePlayer } from '../player.tsx';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Id } from '../data/api.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { CUE_WORLD, heard, warmed } from '../glass/cue-recorder.ts';
import { LoadedThread } from '../loaded.tsx';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { useLocation, useNavigate } from '../router.tsx';
import type { CardUi } from './types.ts';

vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

const KEYS = ['k1', 'k2', 'k3'] as const;
const instance = { ...testInstance, cards: KEYS.map((key, i) => ({ ...testInstance.cards[0]!, key, name: `Card ${i + 1}` })) };
const art = { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' };
const cards: CardUi[] = KEYS.map((key) => ({ key, lasts: () => 'Until it ends', effect: () => 'Does a thing.', summary: 'Does a thing.', art }));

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
  return { fake, me, thread, pipe, spritey, second };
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
/* Let a tick pass for any cue still on its way, then take what was heard. */
const sounded = async () => { await settle(); return heard(); };

beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); localStorage.clear(); heard(); });
/* A removed Lens sounds its close a tick later, and a test's teardown removes it: let that one pass before the next test listens. */
afterEach(async () => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); await new Promise((r) => setTimeout(r, 20)); heard(); });

describe.each([['full', 'smooth'], ['reduce', 'still']] as const)('the Lens\'s sounds at %s motion (feel: %s)', (motion, variant) => {
  const open = ['picker.open', `pane.open:${variant}`];
  const close = ['picker.close', `pane.close:${variant}`];
  beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', motion); });
  const opened = async (strict = false) => {
    show(strict);
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(await sounded()).toEqual(open);
  };

  test('a mark press that opens it sounds picker.open once', async () => { await opened(); });
  test('closed by Esc it sounds picker.close once', async () => {
    await opened();
    await userEvent.keyboard('{Escape}');
    expect(await sounded()).toEqual(close);
  });
  test('closed by its × it sounds picker.close once', async () => {
    await opened();
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Cards on this post' })).getByRole('button', { name: 'Close' }));
    expect(await sounded()).toEqual(close);
  });
  test('closed by its mark it sounds picker.close once', async () => {
    await opened();
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(await sounded()).toEqual(close);
  });
  test('under StrictMode each sounds once', async () => {
    await opened(true);
    await userEvent.keyboard('{Escape}');
    expect(await sounded()).toEqual(close);
  });
  test('another post\'s mark opened over it sounds the open once and no close', async () => {
    await opened();
    await userEvent.click(await markOf(3, 'Card 3'));
    expect(await sounded()).toEqual(open);
  });
  test('another tab of the same Lens sounds as a button', async () => {
    await opened();
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Cards on this post' })).getAllByRole('tab')[0]!);
    expect(await sounded()).toEqual(['btn.secondary']);
  });
  test('a tab chosen by an arrow key sounds as a button', async () => {
    await opened();
    await userEvent.keyboard('{ArrowLeft}');
    expect(await sounded()).toEqual(['btn.secondary']);
  });
  /* A live play's Who starts unfolded (the lens-fit-and-about plan, Task 4): folding it and unfolding it again each sound as a button. */
  test('the plays fold, and a play\'s As it landed, each sound as a button', async () => {
    await opened();
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    const who = within(lens).getByRole('button', { name: /^\d+ plays? · / });
    expect(who).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(who);
    expect(await sounded()).toEqual(['btn.secondary']);
    await userEvent.click(who);
    expect(await sounded()).toEqual(['btn.secondary']);
    await userEvent.click(await within(lens).findByRole('button', { name: 'As it landed' }));
    expect((await sounded())[0]).toBe('btn.secondary');
  });

  /* The route change unmounts the whole thread page, Lens with it: an unmount is no press, so nothing is heard, then or a tick later. */
  test('leaving the page with the Lens open sounds nothing', async () => {
    const w = world();
    renderIn(w.fake, <Pages thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards, ...CUE_WORLD });
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(await sounded()).toEqual(open);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(screen.getByText('Elsewhere')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Cards on this post' })).toBeNull();
    expect(heard()).toEqual([]);
    expect(await sounded()).toEqual([]);
  });

  /* The End-card confirm is an Overlay inside the Lens, and still a dialog. */
  test('the End-card confirm inside a Lens sounds dialog.open, and cancelling it dialog.close', async () => {
    show(false, true);
    await userEvent.click(await markOf(2, 'Card 2'));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    expect(await within(lens).findByRole('button', { name: /^1 play · / })).toHaveAttribute('aria-expanded', 'true');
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
 * is no page change, so it sounds picker.close (the owner: "Any close of the Lens that isn't leaving the page"). The press sounds, never an effect, so StrictMode sounds once.
 */
/* The page warms the Lens's cues once (not per post): the picker's, the pane's in each feel the map names, the dialog's, and the button's. */
describe('the Lens\'s page warms its cues', () => {
  test('with Interface sounds on, the keys the map names for picker, pane, dialog and button cues are warmed, the pane\'s in every feel', async () => {
    warmed();
    /* A mixer whose fetches go nowhere, so that warming asks for the files and nothing more. */
    resetSound({ makeContext: () => { throw new Error('no context'); }, fetchBytes: async () => new ArrayBuffer(8), now: () => 0 });
    setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
    show();
    await markOf(2, 'Card 2');
    await settle();
    const got = new Set(warmed());
    resetSound();
    const feels = ['smooth', 'snappy', 'still'];
    for (const cue of ['picker.open', 'picker.close', 'btn.secondary']) expect(got.has(cue), cue).toBe(true);
    for (const cue of ['pane.open', 'pane.close', 'dialog.open', 'dialog.close']) {
      expect(got.has(cue), cue).toBe(true);
      for (const feel of feels) expect(got.has(`${cue}:${feel}`), `${cue}:${feel}`).toBe(true);
    }
  });
});

describe('the Lens opened and closed by Report, Appeal, a take-back and a spin', () => {
  const open = ['picker.open', 'pane.open:smooth'];
  const close = ['picker.close', 'pane.close:smooth'];
  beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'full'); });
  const reportOf = async (seq: number) => within(await screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') })).findByRole('button', { name: 'Report' });

  test.each([[false], [true]])('Report opens the form with picker.open once and, pressed again, closes it with picker.close once (StrictMode %s)', async (strict) => {
    show(strict);
    await userEvent.click(await reportOf(2));
    expect(await sounded()).toEqual(open);
    expect(screen.getByRole('dialog', { name: 'Report this post' })).toBeInTheDocument();
    await userEvent.click(await reportOf(2));
    expect(await sounded()).toEqual(close);
    expect(screen.queryByRole('dialog', { name: 'Report this post' })).toBeNull();
  });

  test('Report over another post\'s open Lens sounds picker.open once, and no close', async () => {
    show();
    await userEvent.click(await markOf(3, 'Card 3'));
    expect(await sounded()).toEqual(open);
    await userEvent.click(await reportOf(2));
    expect(await sounded()).toEqual(open);
  });

  /* The mask switch is the page's own: it flips which posts are reportable, so a Report button can be drawn again while its form stays open. */
  function Masks() {
    const { characters, setHudCharacter } = usePlayer();
    return <>{characters.map((c) => <button key={c.id} type="button" onClick={() => setHudCharacter(c.id)}>Mask {c.name}</button>)}</>;
  }
  test.each([[false], [true]])('Report pressed on a button drawn again while its form is open closes the form with picker.close (StrictMode %s)', async (strict) => {
    const fake = buildWorld(undefined, instance);
    const me = fake.seed.account('me');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
    fake.seed.character(me, 'Masker', 'face');
    const { thread } = fake.seed.thread('general', pipe, 'A thread', 'post 1');
    fake.seed.post(thread, pipe, 'post 2');
    fake.signInAs(me);
    const page = <><Masks /><LoadedThread thread={thread} /></>;
    renderIn(fake, strict ? <StrictMode>{page}</StrictMode> : page, { path: `/t/${thread}`, instance, cards, ...CUE_WORLD });
    await userEvent.click(await screen.findByRole('button', { name: 'Mask Masker' }));
    await userEvent.click(await reportOf(2));
    expect(await sounded()).toEqual(open);
    await screen.findByRole('dialog', { name: 'Report this post' });
    /* Post 2 is Pipewrench's own, so as that mask the Report button is gone; as the other it is drawn again, a new element. */
    await userEvent.click(screen.getByRole('button', { name: 'Mask Pipewrench' }));
    expect(within(await screen.findByRole('article', { name: /^Post 2 /u })).queryByRole('button', { name: 'Report' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Mask Masker' }));
    expect(screen.getByRole('dialog', { name: 'Report this post' })).toBeInTheDocument();
    await userEvent.click(await reportOf(2));
    expect(await sounded()).toEqual(close);
    expect(screen.queryByRole('dialog', { name: 'Report this post' })).toBeNull();
  });

  /* Post 2 folded by Card 1, with the reader's press on its bar made: its strip hangs from the fold bar and not the date row (#1728). */
  const unfolded = async (w: ReturnType<typeof world>, seq: number, on: Id) => {
    w.fake.seed.card(w.spritey, on, 'k1');
    const folding: CardUi[] = cards.map((c) => (c.key === 'k1' ? { ...c, Effect: ({ children }) => <>{children}</>, foldsRow: true } : c));
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards: folding, copy: { modRole: 'A Moderator' }, ...CUE_WORLD });
    const article = await screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
    await userEvent.click(within(article).getByRole('button', { name: new RegExp(`^Show post #${seq}`, 'u') }));
    expect(article.querySelector('.kb-fold-bar .kb-marks-anchor')).not.toBeNull();
    heard();
    return article;
  };

  test('Report on an opened folded post, whose strip is on the fold bar, opens the form and closes it, each with its own sound', async () => {
    const w = world();
    const article = await unfolded(w, 2, w.second);
    const report = within(article).getByRole('button', { name: 'Report' });
    await userEvent.click(report);
    expect(await sounded()).toEqual(open);
    expect(screen.getAllByRole('dialog', { name: 'Report this post' })).toHaveLength(1);
    await userEvent.click(report);
    expect(await sounded()).toEqual(close);
    expect(screen.queryByRole('dialog', { name: 'Report this post' })).toBeNull();
  });

  test('a Report form whose post is folded again gives focus to a mark on the bar as it closes, not to the hidden Report', async () => {
    const w = world();
    const article = await unfolded(w, 2, w.second);
    await userEvent.click(within(article).getByRole('button', { name: 'Report' }));
    await screen.findByRole('dialog', { name: 'Report this post' });
    await userEvent.click(within(article).getByRole('button', { name: /^Hide post #2/u }));
    await waitFor(() => expect(article.querySelector('.kb-act-grid')).toHaveAttribute('hidden'));
    within(screen.getByRole('dialog', { name: 'Report this post' })).getByRole('button', { name: 'Close' }).focus();
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(screen.queryByRole('dialog', { name: 'Report this post' })).toBeNull();
    expect(document.activeElement).toBe(article.querySelector('.kb-fold-bar .kb-mark'));
  });

  test('Appeal, in the visit\'s tab of an opened folded post, opens the form with picker.open once', async () => {
    const w = world();
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod', { pronouns: PRONOUN_PRESETS.they });
    const post = w.fake.seed.post(w.thread, w.pipe, 'post 4');
    const visit = w.fake.seed.visit(clerk, post, { at: w.fake.clock.now(), endsInMs: 161 * 60_000, line: 'Routine inspection.' });
    w.fake.seed.visitEnd(visit, { outcome: 'filed', line: 'Stamped, initialed, and filed under D.' });
    w.fake.seed.infraction(visit, { points: 2 });
    const article = await unfolded(w, 4, post);
    await userEvent.click(await within(article).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
    const lens = screen.getByRole('dialog', { name: /^Visit/u });
    await waitFor(() => expect(lens.querySelector('.kb-visit')).not.toHaveAttribute('aria-busy'));
    expect(await sounded()).toEqual(open);
    await userEvent.click(await within(lens).findByRole('button', { name: 'Appeal \u00b7 0.50 Aura' }));
    expect(await screen.findByRole('dialog', { name: 'Appeal on this post' })).toBeInTheDocument();
    expect(await sounded()).toEqual(open);
  });

  test('Report on a second post while the first post\'s Report form is open sounds picker.open once, and no close', async () => {
    show();
    await userEvent.click(await reportOf(2));
    expect(await sounded()).toEqual(open);
    await userEvent.click(await reportOf(3));
    expect(await sounded()).toEqual(open);
    expect(screen.getAllByRole('dialog', { name: 'Report this post' })).toHaveLength(1);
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
    expect(await sounded()).toEqual(open);
    await userEvent.click(await within(lens).findByRole('button', { name: 'Appeal \u00b7 0.50 Aura' }));
    await screen.findByRole('dialog', { name: 'Appeal on this post' });
    expect(await sounded()).toEqual(open);
  });

  const fakeRef: { fake: ReturnType<typeof buildWorld> | null } = { fake: null };
  const backWorld = (strict: boolean, leavable = false) => {
    const fake = buildWorld(undefined, instance);
    const me = fake.seed.account('me');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
    const { thread } = fake.seed.thread('general', pipe, 'A thread', 'post 1');
    const post = fake.seed.post(thread, pipe, 'my own post');
    fake.signInAs(me);
    fake.clock.advance(60_000);
    fake.seed.set(pipe, post, 'k2', { at: fake.clock.now() });
    fakeRef.fake = fake;
    const page = leavable ? <Pages thread={thread} /> : <LoadedThread thread={thread} />;
    renderIn(fake, strict ? <StrictMode>{page}</StrictMode> : page, { path: `/t/${thread}`, instance, cards, ...CUE_WORLD });
    return { thread };
  };
  const takeBack = async (strict = false) => {
    backWorld(strict);
    await userEvent.click(await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByRole('button', { name: /^A card set face down/u }));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    expect(within(lens).getByRole('button', { name: /^\d+ plays? · / })).toHaveAttribute('aria-expanded', 'true');
    await sounded();
    return { lens, press: () => userEvent.click(within(lens).getByRole('button', { name: 'Take back' })) };
  };
  const takenBack = async (strict = false) => {
    const { press } = await takeBack(strict);
    await press();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cards on this post' })).toBeNull());
  };

  test.each([[false], [true]])('a take-back that ends the card and closes the Lens sounds its press as a button, then the close once (StrictMode %s)', async (strict) => {
    await takenBack(strict);
    expect(await sounded()).toEqual(['btn.secondary', ...close]);
  });

  /* The call is held in flight, then answered as the real one would. */
  const hold = () => {
    const held: { release: () => void } = { release: () => {} };
    const real = fakeRef.fake!.takeBack.bind(fakeRef.fake!);
    vi.spyOn(fakeRef.fake!, 'takeBack').mockImplementation((c, set) => new Promise((resolve) => { held.release = () => resolve(real(c, set)); }));
    return held;
  };
  test('a take-back answered after the Lens was closed by the x sounds no second close', async () => {
    const { lens } = await takeBack();
    const held = hold();
    await userEvent.click(within(lens).getByRole('button', { name: 'Take back' }));
    await userEvent.click(within(lens).getByRole('button', { name: 'Close' }));
    expect(await sounded()).toEqual(['btn.secondary', ...close]);
    await act(async () => { held.release(); await new Promise((r) => setTimeout(r, 20)); });
    expect(await sounded()).toEqual([]);
  });
  test('a take-back answered after Esc closed the Lens sounds no second close', async () => {
    const { lens } = await takeBack();
    const held = hold();
    await userEvent.click(within(lens).getByRole('button', { name: 'Take back' }));
    await userEvent.keyboard('{Escape}');
    expect(await sounded()).toEqual(['btn.secondary', ...close]);
    await act(async () => { held.release(); await new Promise((r) => setTimeout(r, 20)); });
    expect(await sounded()).toEqual([]);
  });
  test('a take-back answered after the page was left sounds nothing', async () => {
    backWorld(false, true);
    await userEvent.click(await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByRole('button', { name: /^A card set face down/u }));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    expect(within(lens).getByRole('button', { name: /^\d+ plays? · / })).toHaveAttribute('aria-expanded', 'true');
    await sounded();
    const held = hold();
    await userEvent.click(within(lens).getByRole('button', { name: 'Take back' }));
    expect(await sounded()).toEqual(['btn.secondary']);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(screen.getByText('Elsewhere')).toBeInTheDocument();
    await act(async () => { held.release(); await new Promise((r) => setTimeout(r, 20)); });
    expect(await sounded()).toEqual([]);
  });

  test.each([[false], [true]])('Spin thread from a play closes the Lens for the spin form on the post, and sounds picker.close once (StrictMode %s)', async (strict) => {
    show(strict);
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(await sounded()).toEqual(open);
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    expect(within(lens).getByRole('button', { name: /^\d+ plays? · / })).toHaveAttribute('aria-expanded', 'true');
    heard();
    await userEvent.click(within(lens).getByRole('button', { name: 'Spin thread' }));
    expect(screen.queryByRole('dialog', { name: 'Cards on this post' })).toBeNull();
    expect(within(await screen.findByRole('article', { name: /^Post 2 /u })).getByRole('form', { name: /^Spin a thread from/u })).toBeInTheDocument();
    expect(await sounded()).toEqual(close);
  });

  /* A visit's tab and a form's answer each have a Spin thread of their own, and each closes the Lens by its own handler. */
  test.each([[false], [true]])('Spin thread from a visit\'s story closes the Lens for the spin form and sounds picker.close once (StrictMode %s)', async (strict) => {
    const w = world();
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod', { pronouns: PRONOUN_PRESETS.they });
    const post = w.fake.seed.post(w.thread, w.pipe, 'post 4');
    const visit = w.fake.seed.visit(clerk, post, { at: w.fake.clock.now(), endsInMs: 161 * 60_000, line: 'Routine inspection.' });
    w.fake.seed.visitEnd(visit, { outcome: 'filed', line: 'Stamped, initialed, and filed under D.' });
    w.fake.seed.infraction(visit, { points: 2 });
    const page = <LoadedThread thread={w.thread} />;
    renderIn(w.fake, strict ? <StrictMode>{page}</StrictMode> : page, { path: `/t/${w.thread}`, instance, cards, copy: { modRole: 'A Moderator' }, ...CUE_WORLD });
    const article = await screen.findByRole('article', { name: /^Post 4 /u });
    await userEvent.click(await within(article).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
    const lens = screen.getByRole('dialog', { name: /^Visit/u });
    await waitFor(() => expect(lens.querySelector('.kb-visit')).not.toHaveAttribute('aria-busy'));
    expect(await sounded()).toEqual(open);
    await userEvent.click(await within(lens).findByRole('button', { name: /^How it went/u }));
    const spin = (await within(lens).findAllByRole('button', { name: 'Spin thread' }))[0]!;
    heard();
    await userEvent.click(spin);
    expect(screen.queryByRole('dialog', { name: /^Visit/u })).toBeNull();
    expect(await within(article).findByRole('form', { name: /Spin/u })).toBeInTheDocument();
    expect(await sounded()).toEqual(close);
  });

  test.each([[false], [true]])('Spin thread from a Report form\'s verdict closes the Lens for the spin form and sounds picker.close once (StrictMode %s)', async (strict) => {
    const w = world();
    w.fake.seed.staff('clerk', 'The Clerk', 'mod', { pronouns: PRONOUN_PRESETS.he });
    w.fake.seed.wallet(w.me, 500);
    w.fake.seed.judging({ report: 'dismissed' });
    const page = <LoadedThread thread={w.thread} />;
    renderIn(w.fake, strict ? <StrictMode>{page}</StrictMode> : page, { path: `/t/${w.thread}`, instance, cards, copy: { modRole: 'A Moderator' }, ...CUE_WORLD });
    await userEvent.click(await reportOf(2));
    const panel = await screen.findByRole('dialog', { name: 'Report this post' });
    expect(await sounded()).toEqual(open);
    await userEvent.type(await within(panel).findByRole('textbox'), 'rude');
    await userEvent.click(within(panel).getByRole('button', { name: /^Report ·/u }));
    const spin = await within(panel).findByRole('button', { name: 'Spin thread from The Clerk\'s verdict' });
    heard();
    await userEvent.click(spin);
    expect(screen.queryByRole('dialog', { name: 'Report this post' })).toBeNull();
    expect(await screen.findByRole('form', { name: /Spin/u })).toBeInTheDocument();
    expect(await sounded()).toEqual(close);
  });
});
