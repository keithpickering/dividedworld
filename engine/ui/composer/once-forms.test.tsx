/**
 * An edit's, a spun thread's and a started thread's one press (docs/plans/2026-12-24-one-press-plan.md, Task 5), beyond the plan's acceptance:
 * for each form, words typed while a press is out or asked after, a form opened again meanwhile, a reload, words cleared or thrown away,
 * a sign-out, an older press that landed after the words changed, and the page's notice; then what is each form's own.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LOST_ANSWER, type Answer, type Id } from '../data/api.ts';
import type { Fake } from '../data/fake.ts';
import { presses } from '../data/unanswered.ts';
import { Frame } from '../frame/Frame.tsx';
import { LoadedBoard, LoadedThread } from '../loaded.tsx';
import { renderIn } from '../test-world.tsx';
import { SpinForm, useSpinDrafts } from '../spin/SpinForm.tsx';
import { draftKey, readDraft, writeDraft } from './draft.ts';
import { openThread, Swapper, threadWorld } from './support.tsx';

vi.setConfig({ testTimeout: 30_000 });
class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); Element.prototype.scrollIntoView = vi.fn(); window.history.replaceState(null, '', '/'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

type World = ReturnType<typeof threadWorld> & { readonly board: Id };
async function world(): Promise<World> {
  const w = threadWorld();
  return { ...w, board: (await w.fake.board('general'))!.id };
}

interface Kind {
  readonly name: 'edit' | 'spin' | 'start';
  readonly write: 'edit' | 'spin' | 'startThread';
  /** The page the form is on. */
  readonly show: (w: World, api: Fake) => void;
  readonly open: (user: User) => Promise<void>;
  readonly form: () => HTMLElement | null;
  readonly label: string;
  readonly button: RegExp;
  readonly close: (user: User) => Promise<void>;
  /** What the box holds when the form is first opened. */
  readonly blank: string;
  /** What was written on the server, oldest first. */
  readonly written: (w: World) => Promise<string[]>;
  readonly draft: (w: World) => string;
  readonly about: (w: World) => string;
  readonly unanswered: string;
  readonly didNot: string;
  readonly second: string;
  readonly way: string;
  readonly href: (w: World) => string;
}
type User = ReturnType<typeof userEvent.setup>;

const GROUPS = [
  { key: 'members', name: 'Members', color: '#7a7a7a', stripe: false, staff: false },
  { key: 'trialMembers', name: 'Trial Members', badge: 'Trial Member', color: '#d2691e', stripe: true, staff: false },
  { key: 'staff', name: 'Test Cores', color: '#d4a017', stripe: false, staff: true },
];
const article = () => screen.findByRole('article', { name: /^Post 2 /u });
const EDIT: Kind = {
  name: 'edit', write: 'edit', label: 'Your edit', button: /^Save/u, blank: 'post 2',
  show: (w, api) => { openThread({ fake: api, thread: w.thread }); },
  open: async (user) => { await user.click(await within(await article()).findByRole('button', { name: 'Edit' })); },
  form: () => screen.queryByRole('form', { name: /^Edit post 2/u }),
  close: async (user) => { await user.click(within(EDIT.form()!).getByRole('button', { name: 'Cancel' })); },
  written: async (w) => (await w.fake.history(w.ids[1]!)).slice(1).map((v) => v.payload.body as string),
  draft: (w) => draftKey(w.me, `edit:${w.ids[1]}`), about: (w) => `edit:${w.ids[1]}`,
  unanswered: "No answer came back. Your edit is kept. Saving it again is safe: it won't save twice.",
  didNot: "Your edit didn't go through. It is kept.",
  second: 'That edit was saved, so saving this makes a second one.',
  way: 'Go to the post', href: (w) => `/t/${w.thread}?page=1#post-2`,
};
const SPIN: Kind = {
  name: 'spin', write: 'spin', label: 'Thread title', button: /^(Spin|Confirm)/u, blank: '',
  show: (w, api) => { openThread({ fake: api, thread: w.thread }); },
  open: async (user) => { await user.click(within(await article()).getByRole('button', { name: 'Spin thread' })); },
  form: () => screen.queryByRole('form', { name: 'Spin a thread from post 2' }),
  close: async (user) => { await user.click(within(SPIN.form()!).getByRole('button', { name: 'Cancel' })); },
  written: async (w) => (await w.fake.spunFrom(w.ids[1]!)).map((t) => t.title),
  draft: (w) => draftKey(w.me, `spin:${w.ids[1]}`), about: (w) => `spin:${w.ids[1]}`,
  unanswered: "No answer came back. Your thread is kept. Spinning it again is safe: it won't make two threads.",
  didNot: "Your thread didn't go through. It is kept.",
  second: 'That thread was posted, so spinning this makes a second one.',
  way: 'Go to the thread', href: (w) => `/t/${w.thread}?page=1`,
};
const toggle = () => screen.findByRole('button', { name: 'Start a thread' });
const START: Kind = {
  name: 'start', write: 'startThread', label: 'Title', button: /^Start thread/u, blank: '',
  show: (_w, api) => { renderIn(api, <LoadedBoard slug="general" />, { path: '/b/general' }); },
  open: async (user) => { await user.click(await toggle()); await screen.findByRole('form', { name: 'Start a thread' }); },
  form: () => screen.queryByRole('form', { name: 'Start a thread' }),
  close: async (user) => { await user.click(await toggle()); },
  written: async (w) => (await w.fake.threads(w.board, { offset: 0, limit: 20 })).threads.map((t) => t.title).filter((t) => t !== 'A short thread').reverse(),
  draft: (w) => draftKey(w.me, `start:${w.board}`), about: (w) => `start:${w.board}`,
  unanswered: "No answer came back. Your thread is kept. Starting it again is safe: it won't make two threads.",
  didNot: "Your thread didn't go through. It is kept.",
  second: 'That thread was posted, so starting this makes a second one.',
  way: 'Go to General', href: () => '/b/general',
};

const box = (k: Kind) => within(k.form()!).getByRole('textbox', { name: k.label });
const button = (k: Kind) => within(k.form()!).getByRole('button', { name: k.button });
const line = (k: Kind) => k.form()!.querySelector('.kb-composer-once')!;
const says = (k: Kind, words: string) => waitFor(() => expect(line(k)).toHaveTextContent(words));
const gone = (k: Kind) => waitFor(() => expect(k.form()).toBeNull());
const online = () => act(async () => { window.dispatchEvent(new Event('online')); });
const idle = () => act(async () => { await new Promise((r) => { setTimeout(r, 60); }); });
const pressKeys = () => Object.keys(localStorage).filter((s) => s.includes(':press:'));
const where = () => window.location.pathname;

async function setup(k: Kind) {
  const w = await world();
  const user = userEvent.setup();
  k.show(w, w.fake);
  await k.open(user);
  return { ...w, user };
}
type Set_ = Awaited<ReturnType<typeof setup>>;
async function write(k: Kind, s: Set_, words = ' more') {
  /* A thread is not started without a first post. */
  if (k.name === 'start') await s.user.type(within(k.form()!).getByRole('textbox', { name: 'First post' }), 'its words');
  await s.user.type(box(k), words);
  await waitFor(() => expect(button(k)).toBeEnabled());
}
const press = async (k: Kind, s: Set_) => { await waitFor(() => expect(button(k)).toBeEnabled()); await s.user.click(button(k)); };
async function lose(k: Kind, s: Set_, went: boolean) {
  await write(k, s);
  s.fake.seed.loseNextAnswer(went);
  await press(k, s);
  await says(k, k.unanswered);
}
/** The next write waits for `free`; the server has it already, or lost it, as `seed.loseNextAnswer` said. */
function hold(k: Kind, w: World) {
  let free!: () => void;
  const gate = new Promise<void>((r) => { free = r; });
  const real = (w.fake[k.write] as (...a: unknown[]) => Promise<Answer<unknown>>).bind(w.fake);
  const spy = vi.spyOn(w.fake, k.write).mockImplementationOnce((async (...a: unknown[]) => { const answer = real(...a); await gate; return answer; }) as never);
  return { spy, free: () => act(async () => { free(); await new Promise((r) => { setTimeout(r, 60); }); }) };
}
function holdSettle(w: World) {
  let free!: () => void;
  const gate = new Promise<void>((r) => { free = r; });
  const real = w.fake.settle.bind(w.fake);
  const spy = vi.spyOn(w.fake, 'settle').mockImplementationOnce(async (p) => { await gate; return real(p); });
  return { spy, free: () => act(async () => { free(); await new Promise((r) => { setTimeout(r, 60); }); }) };
}
/** A later page life: a backend object of its own, so a store of its own. */
async function reload(k: Kind, s: Set_, api: Fake = { ...s.fake }) {
  cleanup();
  window.history.replaceState(null, '', '/');
  k.show(s, api);
  await k.open(s.user);
}

describe.each([EDIT, SPIN, START])('$name', (k) => {
  const typed = `${k.blank} more`;

  test('never pressed, keeps nothing on the device', async () => {
    const s = await setup(k);
    await write(k, s);
    expect(localStorage.getItem(k.draft(s))).toBeNull();
  });

  test('keeps the words on the device from the first press, as they are typed', async () => {
    const s = await setup(k);
    await lose(k, s, false);
    await s.user.type(box(k), '!');
    expect(localStorage.getItem(k.draft(s))).toContain(`${typed}!`);
  });

  test('words typed while a press is out are kept when it lands, and nobody is moved', async () => {
    const s = await setup(k);
    const held = hold(k, s);
    await write(k, s);
    const at = where();
    await press(k, s);
    await s.user.type(box(k), ' still');
    await held.free();
    await says(k, k.second);
    expect(box(k)).toHaveValue(`${typed} still`);
    expect(where()).toBe(at);
    expect(await k.written(s)).toEqual([typed]);
    expect(readDraft(k.draft(s))?.second).toBe(true);
    await press(k, s);
    await waitFor(async () => expect(await k.written(s)).toEqual([typed, `${typed} still`]));
  });

  test('words typed while the page asks are kept when the older press lands', async () => {
    const s = await setup(k);
    await lose(k, s, true);
    const held = holdSettle(s);
    await online();
    await s.user.type(box(k), ' still');
    await held.free();
    await says(k, k.second);
    expect(box(k)).toHaveValue(`${typed} still`);
    expect(await k.written(s)).toEqual([typed]);
  });

  test('words typed while Send asks: the older press is all that is written', async () => {
    const s = await setup(k);
    await lose(k, s, true);
    const held = holdSettle(s);
    const at = where();
    await press(k, s);
    await s.user.type(box(k), ' still');
    await held.free();
    await says(k, k.second);
    expect(box(k)).toHaveValue(`${typed} still`);
    expect(where()).toBe(at);
    expect(await k.written(s)).toEqual([typed]);
  });

  test('left and opened again while a press is out, a press waits and writes once', async () => {
    const s = await setup(k);
    const held = hold(k, s);
    await write(k, s);
    await press(k, s);
    cleanup();
    k.show(s, s.fake);
    await k.open(s.user);
    expect(box(k)).toHaveValue(typed);
    expect(line(k)).not.toHaveTextContent(k.didNot);
    await press(k, s);
    await held.free();
    await idle();
    expect(await k.written(s)).toEqual([typed]);
    expect(held.spy).toHaveBeenCalledTimes(1);
  });

  test('closed and opened again while asked after, a press writes once', async () => {
    const s = await setup(k);
    await lose(k, s, true);
    const held = holdSettle(s);
    await press(k, s);
    await k.close(s.user);
    await k.open(s.user);
    expect(box(k)).toHaveValue(typed);
    if (k.name !== 'start') await press(k, s);
    await held.free();
    await idle();
    expect(await k.written(s)).toEqual([typed]);
  });

  test('after a reload with the press out (it reached the server), it is written once', async () => {
    const s = await setup(k);
    const held = hold(k, s);
    await write(k, s);
    await press(k, s);
    await reload(k, s);
    await idle();
    if (k.form() !== null) {
      expect([typed, k.blank]).toContain((box(k) as HTMLInputElement).value);
    }
    expect(held.spy).toHaveBeenCalledTimes(1);
    expect(await k.written(s)).toEqual([typed]);
  });

  test('after a reload with a press that came to nothing, the words are there and the line says so', async () => {
    const s = await setup(k);
    await lose(k, s, false);
    await reload(k, s);
    expect(box(k)).toHaveValue(typed);
    await says(k, k.didNot);
    await press(k, s);
    await waitFor(async () => expect(await k.written(s)).toEqual([typed]));
  });

  test('words cleared after a press do not come back', async () => {
    const s = await setup(k);
    await lose(k, s, false);
    await s.user.clear(box(k));
    cleanup();
    k.show(s, s.fake);
    await k.open(s.user);
    expect(box(k)).toHaveValue(k.blank);
  });

  test('words cleared while a press is out do not come back when it lands', async () => {
    const s = await setup(k);
    const held = hold(k, s);
    await write(k, s);
    await press(k, s);
    await s.user.clear(box(k));
    if (k.name === 'start') await s.user.clear(within(k.form()!).getByRole('textbox', { name: 'First post' }));
    await held.free();
    await idle();
    expect(box(k)).toHaveValue('');
    expect(readDraft(k.draft(s))).toBeNull();
  });

  test('a press too old to ask after is said nothing of, though its words are kept: it may have landed', async () => {
    const s = await setup(k);
    await lose(k, s, true);
    cleanup();
    const now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now + 7 * 86_400_000);
    k.show(s, s.fake);
    await k.open(s.user);
    await waitFor(() => expect(pressKeys()).toEqual([]));
    await waitFor(() => expect(line(k)).toBeEmptyDOMElement());
    expect(box(k)).toHaveValue(`${k.blank} more`);
    /* The same with the words changed, the form closed and opened once more. */
    await s.user.type(box(k), '!');
    cleanup();
    k.show(s, s.fake);
    await k.open(s.user);
    await idle();
    expect(box(k)).toHaveValue(`${k.blank} more!`);
    expect(line(k)).toBeEmptyDOMElement();
  });

  test('a press found too old on another page is said nothing of when the form is opened in a later page life', async () => {
    vi.stubGlobal('IntersectionObserver', Observer);
    const s = await setup(k);
    await lose(k, s, true);
    cleanup();
    const now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now + 7 * 86_400_000);
    renderIn(s.fake, <Frame><p>elsewhere</p></Frame>, { path: '/' });
    await waitFor(() => expect(pressKeys()).toEqual([]));
    await idle();
    await reload(k, s);
    await idle();
    expect(box(k)).toHaveValue(`${k.blank} more`);
    expect(line(k)).toBeEmptyDOMElement();
  });

  describe('with other words of the same thing kept by another tab', () => {
    const theirs = `${k.blank} theirs`;
    const kept = (s: Set_) => Object.keys(localStorage).filter((key) => key.startsWith(k.draft(s))).map((key) => readDraft(key)!).map((d) => (k.name === 'edit' ? d.text : d.title));
    /** This form is written in first; the other tab's press then keeps its own words, and this tab hears of it. */
    async function other() {
      const s = await setup(k);
      await write(k, s);
      localStorage.setItem(k.draft(s), JSON.stringify(k.name === 'edit' ? { text: theirs, as: s.pipe } : { title: theirs, text: 'their words', as: s.pipe }));
      act(() => { window.dispatchEvent(new StorageEvent('storage', { key: k.draft(s) })); });
      expect(box(k)).toHaveValue(typed);
      return s;
    }
    const loseIt = async (s: Set_, went: boolean) => { s.fake.seed.loseNextAnswer(went); await press(k, s); await says(k, k.unanswered); };

    test('a press that lands here leaves them on the device', async () => {
      const s = await other();
      await press(k, s);
      await waitFor(async () => expect(await k.written(s)).toEqual([typed]));
      await idle();
      expect(kept(s)).toEqual([theirs]);
      await reload(k, s);
      expect(box(k)).toHaveValue(theirs);
    });

    test('a press with no answer keeps both, and this tab opens again on its own', async () => {
      const s = await other();
      await loseIt(s, false);
      expect(kept(s).sort()).toEqual([typed, theirs]);
      await s.user.type(box(k), '!');
      expect(kept(s).sort()).toEqual([typed + '!', theirs].sort());
      await reload(k, s);
      expect(box(k)).toHaveValue(`${typed}!`);
    });

    test('words kept by a tab that is gone are opened once the others are', async () => {
      const s = await other();
      await loseIt(s, false);
      sessionStorage.clear();
      await reload(k, s);
      expect(box(k)).toHaveValue(theirs);
      cleanup();
      localStorage.removeItem(k.draft(s));
      await reload(k, s);
      expect(box(k)).toHaveValue(typed);
    });

    test.each(['the page asks', 'a press here asks'])('words of a tab that is gone, found landed as %s, are not kept to be sent again', async (how) => {
      const s = await other();
      await loseIt(s, true);
      sessionStorage.clear();
      /* The page asks as it opens, before the form does. */
      vi.spyOn(s.fake, 'settle').mockResolvedValueOnce({ ok: false, error: LOST_ANSWER, uncertain: true });
      await reload(k, s, s.fake);
      expect(box(k)).toHaveValue(theirs);
      await says(k, k.unanswered);
      if (how === 'the page asks') await online(); else await press(k, s);
      await says(k, k.second);
      expect(await k.written(s)).toEqual([typed]);
      expect(box(k)).toHaveValue(theirs);
      expect(kept(s)).toEqual([theirs]);
    });

    test('words of a tab that is gone, found landed with only a form of unpressed words open, go too', async () => {
      const s = await other();
      await loseIt(s, true);
      vi.spyOn(s.fake, 'settle').mockResolvedValue({ ok: false, error: LOST_ANSWER, uncertain: true });
      const own = Object.keys(localStorage).find((key) => key.startsWith(`${k.draft(s)}~`))!;
      /* The form is opened and written in first; then the device holds the words another tab pressed, under the thing's own key. */
      const device = localStorage.getItem(own)!;
      const sent = pressKeys().map((key) => [key, localStorage.getItem(key)!.replace(own, k.draft(s))] as const);
      localStorage.clear();
      sessionStorage.clear();
      cleanup();
      window.history.replaceState(null, '', '/');
      k.show(s, s.fake);
      await k.open(s.user);
      await write(k, s, ' mine');
      const mine = (box(k) as HTMLInputElement).value;
      localStorage.setItem(k.draft(s), device);
      for (const [key, value] of sent) localStorage.setItem(key, value);
      await act(async () => { for (const [key] of sent) window.dispatchEvent(new StorageEvent('storage', { key })); });
      vi.mocked(s.fake.settle).mockRestore();
      await online();
      await says(k, k.second);
      expect(box(k)).toHaveValue(mine);
      expect(kept(s)).toEqual([]);
    });

    test('a form emptied by hand and pressed leaves them there', async () => {
      const s = await other();
      await s.user.clear(box(k));
      if (k.name === 'start') await s.user.clear(within(k.form()!).getByRole('textbox', { name: 'First post' }));
      if (!(button(k) as HTMLButtonElement).disabled) await press(k, s);
      await idle();
      expect(kept(s)).toEqual([theirs]);
    });

    test('both leave the device with the account', async () => {
      const s = await other();
      await loseIt(s, false);
      await act(async () => { await s.fake.signOut(); });
      await waitFor(() => expect(kept(s)).toEqual([]));
      expect(Object.keys(sessionStorage)).toEqual([]);
    });
  });

  test('closed after a refusal, the words are thrown away, the device\'s draft too', async () => {
    const s = await setup(k);
    vi.spyOn(s.fake, k.write).mockResolvedValueOnce({ ok: false, error: 'this thread is locked' });
    await write(k, s);
    await press(k, s);
    await screen.findByRole('alert');
    await k.close(s.user);
    if (k.name === 'start') { expect(localStorage.getItem(k.draft(s))).not.toBeNull(); return; }
    expect(localStorage.getItem(k.draft(s))).toBeNull();
    await k.open(s.user);
    expect(box(k)).toHaveValue(k.blank);
  });

  test('closed with a press unanswered, keeps the words and the press', async () => {
    const s = await setup(k);
    await lose(k, s, true);
    await k.close(s.user);
    await k.open(s.user);
    expect(box(k)).toHaveValue(typed);
    expect(pressKeys()).toHaveLength(1);
    await says(k, k.unanswered);
  });

  test.each(['sending', 'unanswered'])('after a sign-out while %s and signing in again, nothing of it is left', async (stage) => {
    const s = await setup(k);
    let free = async () => {};
    if (stage === 'sending') {
      s.fake.seed.loseNextAnswer(false);
      free = hold(k, s).free;
      await write(k, s);
      await press(k, s);
    } else await lose(k, s, false);
    await act(async () => { s.fake.signInAs(null); });
    await act(async () => { s.fake.signInAs(s.me); });
    await free();
    await online();
    await idle();
    if (k.form() === null) await k.open(s.user);
    await waitFor(() => expect(box(k)).toHaveValue(k.blank));
    expect(line(k)).toBeEmptyDOMElement();
    expect(localStorage.getItem(k.draft(s))).toBeNull();
    expect(pressKeys()).toEqual([]);
  });

  test('after a change of account, the other sees none of it', async () => {
    const s = await setup(k);
    await lose(k, s, false);
    await act(async () => { s.fake.signInAs(s.other); });
    await idle();
    expect(screen.queryByDisplayValue(typed)).toBeNull();
    expect(screen.queryByText(k.unanswered)).toBeNull();
  });

  test('changed, where the older press had landed, found by the page: stays, says so, and nobody is moved', async () => {
    const s = await setup(k);
    await lose(k, s, true);
    await s.user.type(box(k), ' still');
    const at = where();
    await online();
    await says(k, k.second);
    expect(box(k)).toHaveValue(`${typed} still`);
    expect(where()).toBe(at);
    expect(readDraft(k.draft(s))?.second).toBe(true);
    await reload(k, s);
    await says(k, k.second);
  });

  test('changed, where the older press had landed, still says so once another tab\'s press came to nothing', async () => {
    const s = await setup(k);
    await lose(k, s, true);
    await s.user.type(box(k), ' still');
    await online();
    await says(k, k.second);
    const elsewhere = { ...s.fake };
    s.fake.seed.loseNextAnswer(false);
    await presses(elsewhere).make(s.me, { kind: 'words', about: k.about(s), said: 'theirs', note: { draft: `${k.draft(s)}~theirs`, text: 'theirs', poll: null, words: k.name, way: null } }, () => elsewhere.post(s.thread, s.pipe, 'theirs', null));
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: pressKeys()[0]! })); });
    await online();
    await waitFor(() => expect(pressKeys()).toEqual([]));
    await idle();
    expect(line(k)).toHaveTextContent(k.second);
    expect(readDraft(k.draft(s))?.second).toBe(true);
  });

  test('left for good, a press that comes to nothing is told with the way back', async () => {
    vi.stubGlobal('IntersectionObserver', Observer);
    const w = await world();
    const user = userEvent.setup();
    const page = k.name === 'start' ? <LoadedBoard slug="general" /> : <LoadedThread thread={w.thread} />;
    const path = k.name === 'start' ? '/b/general' : `/t/${w.thread}`;
    const view = renderIn(w.fake, <Frame>{page}</Frame>, { path });
    await k.open(user);
    const s = { ...w, user };
    await lose(k, s, false);
    view.unmount();
    window.history.replaceState(null, '', '/');
    renderIn(w.fake, <Frame><p>elsewhere</p></Frame>, { path: '/' });
    const card = (await screen.findByText(k.didNot.replace(' It is kept.', ''))).closest('[data-kb-kind]') as HTMLElement;
    expect(card).toHaveTextContent('It is kept.');
    expect(card).toHaveAttribute('data-kb-kind', 'didNot');
    expect(within(card).getByRole('link', { name: k.way }).getAttribute('href')).toBe(k.href(w));
  });
});

describe('an edit', () => {
  const k = EDIT;

  test('already on the post, with its press unanswered: Save is on, writes nothing and closes', async () => {
    const s = await setup(k);
    await lose(k, s, true);
    /* The page's asking as it loads has no answer. */
    const asked = vi.spyOn(s.fake, 'settle').mockResolvedValue({ ok: false, error: LOST_ANSWER, uncertain: true });
    await reload(k, s, s.fake);
    await idle();
    asked.mockRestore();
    const sent = vi.spyOn(s.fake, 'edit');
    await press(k, s);
    await gone(k);
    expect(sent).not.toHaveBeenCalled();
    expect(await k.written(s)).toEqual(['post 2 more']);
    expect(localStorage.getItem(k.draft(s))).toBeNull();
  });

  test('found by asking, never puts an older version over a newer one', async () => {
    const s = await setup(k);
    await lose(k, s, true);
    await act(async () => { s.fake.seed.edit(s.ids[1]!, s.pipe, 'newer words'); });
    await online();
    await gone(k);
    await idle();
    expect(screen.getByRole('article', { name: /^Post 2 /u })).toHaveTextContent('newer words');
  });

  test('found by the page with the focus elsewhere: closes and leaves it there', async () => {
    const s = await setup(k);
    await lose(k, s, true);
    const reply = screen.getByRole('textbox', { name: 'Your reply' });
    await s.user.click(reply);
    await online();
    await gone(k);
    await idle();
    expect(reply).toHaveFocus();
  });

  test('on a device that keeps nothing, closed with its press unanswered and opened again, shows the words and their press', async () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    const s = await setup(k);
    await lose(k, s, false);
    await k.close(s.user);
    await k.open(s.user);
    expect(box(k)).toHaveValue('post 2 more');
    expect(line(k)).toHaveTextContent(k.unanswered);
    await press(k, s);
    await gone(k);
    expect(await k.written(s)).toEqual(['post 2 more']);
    full.mockRestore();
  });

  test('thrown away in another tab while its press is unanswered, is not said to be kept', async () => {
    const s = await setup(k);
    await lose(k, s, false);
    localStorage.removeItem(k.draft(s));
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: k.draft(s) })); });
    expect(box(k)).toHaveValue('post 2');
    expect(line(k).textContent).toBe('No answer came back.');
  });

  test('left with Cancel while out, the post shows it when it lands', async () => {
    const s = await setup(k);
    const held = hold(k, s);
    await write(k, s);
    await press(k, s);
    await k.close(s.user);
    await held.free();
    await waitFor(() => expect(screen.getByRole('article', { name: /^Post 2 /u })).toHaveTextContent('post 2 more'));
    expect(localStorage.getItem(k.draft(s))).toBeNull();
  });
});

describe('a spun thread', () => {
  test('is not spun without a title', async () => {
    const s = await setup(SPIN);
    await waitFor(() => expect(within(SPIN.form()!).getByRole('combobox', { name: 'Board' })).toBeEnabled());
    expect(button(SPIN)).toBeDisabled();
    await s.user.type(box(SPIN), 'x');
    expect(button(SPIN)).toBeEnabled();
  });

  test('keeps the board picked with the words', async () => {
    const s = await setup(SPIN);
    const boards = await waitFor(() => { const b = within(SPIN.form()!).getByRole('combobox', { name: 'Board' }); expect(b).toBeEnabled(); return b; });
    fireEvent.change(boards, { target: { value: 'general' } });
    await lose(SPIN, s, false);
    expect(readDraft(SPIN.draft(s))?.board).toBe('general');
  });

  test('words never pressed leave the page with their account', async () => {
    const s = await setup(SPIN);
    await write(SPIN, s);
    await act(async () => { s.fake.signInAs(null); });
    await gone(SPIN);
    await act(async () => { s.fake.signInAs(s.me); });
    await waitFor(() => expect(SPIN.form()).not.toBeNull());
    expect(box(SPIN)).toHaveValue('');
  });

  test('words emptied and typed again while its press is unanswered, then emptied and closed, do not come back', async () => {
    const s = await setup(SPIN);
    await lose(SPIN, s, false);
    await s.user.clear(box(SPIN));
    await s.user.type(box(SPIN), 'xy');
    await s.user.clear(box(SPIN));
    await SPIN.close(s.user);
    await SPIN.open(s.user);
    expect(box(SPIN)).toHaveValue('');
  });

  test('left with Cancel while out, lands: the draft is gone, nobody is moved, and the form opens empty', async () => {
    const k = SPIN;
    const s = await setup(k);
    const held = hold(k, s);
    await write(k, s);
    const at = where();
    await press(k, s);
    await k.close(s.user);
    await held.free();
    await idle();
    expect(where()).toBe(at);
    await k.open(s.user);
    expect(box(k)).toHaveValue('');
    expect(line(k)).toBeEmptyDOMElement();
  });
});

describe('spin words never pressed, with the form moved to another Act and back', () => {
  /** A post's own form, moved between two Acts as a post moves it to a card played on it. */
  function Moving({ w }: { w: World }) {
    const drafts = useSpinDrafts();
    const [origin, setOrigin] = useState(w.ids[1]!);
    return (
      <>
        <button type="button" onClick={() => setOrigin(origin === w.ids[1]! ? w.ids[0]! : w.ids[1]!)}>move</button>
        <Swapper />
        <SpinForm key={origin} origin={origin} label="post 2" onClose={() => {}} draft={drafts.get(origin)} onDraft={(d) => drafts.set(origin, d)} />
      </>
    );
  }
  const move = (user: User) => user.click(screen.getByRole('button', { name: 'move' }));
  async function moving() {
    const w = await world();
    const user = userEvent.setup();
    renderIn(w.fake, <Moving w={w} />, { path: '/' });
    await waitFor(() => expect(SPIN.form()).not.toBeNull());
    return { ...w, user };
  }

  test('are not lost to those another tab kept, which stay on the device', async () => {
    const s = await moving();
    await write(SPIN, s, 'mine');
    const theirs = { title: 'theirs', text: '', as: s.pipe };
    writeDraft(SPIN.draft(s), theirs);
    await move(s.user);
    await waitFor(() => expect(box(SPIN)).toHaveValue(''));
    await move(s.user);
    expect(box(SPIN)).toHaveValue('mine');
    s.fake.seed.loseNextAnswer(false);
    await press(SPIN, s);
    await says(SPIN, SPIN.unanswered);
    expect(readDraft(SPIN.draft(s))).toEqual(theirs);
    await move(s.user);
    await move(s.user);
    expect(box(SPIN)).toHaveValue('mine');
  });

  test('ask before they are posted as another mask', async () => {
    const s = await moving();
    await write(SPIN, s, 'mine');
    await move(s.user);
    await s.user.click(await screen.findByRole('button', { name: 'Switch to Zed' }));
    await move(s.user);
    expect(SPIN.form()!.querySelector('.kb-spin-now-region')).toHaveTextContent('now posting as Zed. This was started as Pipewrench.');
    const sent = vi.spyOn(s.fake, 'spin');
    await press(SPIN, s);
    await idle();
    expect(sent).not.toHaveBeenCalled();
    expect(within(SPIN.form()!).getByRole('button', { name: 'Spin thread' })).toBeEnabled();
  });
});

describe('a started thread', () => {
  const k = START;

  test.each(['answer', 'asking'])('with the form closed when the %s finds it, clears the words and moves nobody', async (how) => {
    const s = await setup(k);
    let free = online;
    if (how === 'answer') {
      const held = hold(k, s);
      await write(k, s);
      await press(k, s);
      free = held.free;
    } else await lose(k, s, true);
    await k.close(s.user);
    await free();
    await idle();
    expect(where()).toBe('/b/general');
    expect(localStorage.getItem(k.draft(s))).toBeNull();
    await k.open(s.user);
    expect(box(k)).toHaveValue('');
    expect(line(k)).toBeEmptyDOMElement();
  });

  test('pressed blank, then written in: words never pressed are not put on the device', async () => {
    const s = await setup(k);
    await press(k, s);
    await idle();
    await write(k, s);
    expect(localStorage.getItem(k.draft(s))).toBeNull();
  });

  test('thrown away in another tab, its title, words and poll all go', async () => {
    const s = await setup(k);
    await lose(k, s, false);
    await s.user.click(within(k.form()!).getByRole('button', { name: 'Add a poll' }));
    expect(within(k.form()!).queryByRole('button', { name: 'Add a poll' })).toBeNull();
    localStorage.removeItem(k.draft(s));
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: k.draft(s) })); });
    expect(box(k)).toHaveValue('');
    expect(within(k.form()!).getByRole('textbox', { name: 'First post' })).toHaveValue('');
    expect(within(k.form()!).getByRole('button', { name: 'Add a poll' })).toBeInTheDocument();
  });

  test('a banned mask may press only to ask after an unanswered one', async () => {
    const s = await setup(k);
    await lose(k, s, false);
    const clerk = s.fake.seed.staff('clerk', 'The Clerk', 'mod');
    const visit = s.fake.seed.visit(clerk, s.ids[1]!, { at: s.fake.clock.now() - 3_600_000, endsInMs: 60_000 });
    s.fake.seed.ban(s.pipe, s.fake.clock.now() + 3_600_000, { infraction: s.fake.seed.infraction(visit, { points: 10, band: 'severe' }) });
    vi.spyOn(s.fake, 'settle').mockResolvedValueOnce({ ok: false, error: LOST_ANSWER, uncertain: true });
    await reload(k, s, s.fake);
    await screen.findByText(/is banned until/u);
    const sent = vi.spyOn(s.fake, 'startThread');
    expect(box(k)).toHaveValue(' more');
    await press(k, s);
    await says(k, k.didNot);
    expect(sent).not.toHaveBeenCalled();
    expect(button(k)).toBeDisabled();
  });
});

describe('a thread started as one mask and opened as another', () => {
  const k: Kind = { ...START, show: (_w, api) => { renderIn(api, <><LoadedBoard slug="general" /><Swapper /></>, { path: '/b/general' }); } };
  const swap = async (s: Set_, name: string) => { await s.user.click(await screen.findByRole('button', { name: `Switch to ${name}` })); };
  const by = async (s: Set_) => { const all = (await s.fake.threads(s.board, { offset: 0, limit: 20 })).threads.filter((t) => t.title !== 'A short thread'); return Promise.all(all.map(async (t) => (await s.fake.act(t.firstAct!))!.character)); };
  const confirm = () => within(k.form()!).queryByRole('button', { name: 'Confirm posting as Zed' });
  const now = () => k.form()!.querySelector('.kb-composer-now-region')!;
  /** Pressed as Pipewrench with no answer, then in the HUD as Zed, on this page or a later one. */
  async function asZed(went: boolean, later: boolean) {
    const s = await setup(k);
    await lose(k, s, went);
    const first = pressKeys()[0]!.split(':press:')[1]!;
    /* The page does not learn of the press before the form is pressed again. */
    const settle = s.fake.settle.bind(s.fake);
    const asked = vi.spyOn(s.fake, 'settle').mockResolvedValue({ ok: false, error: LOST_ANSWER, uncertain: true });
    await swap(s, 'Zed');
    if (later) await reload(k, s, s.fake);
    await idle();
    asked.mockClear();
    asked.mockImplementation(settle);
    return { ...s, asked, first };
  }

  describe.each([['on the same page', false], ['after a reload', true]] as const)('%s', (_at, later) => {
    test('one press posts nothing and asks nothing; the next asks after the first mask\'s press and then posts as this one', async () => {
      const s = await asZed(false, later);
      const sent = vi.spyOn(s.fake, 'startThread');
      expect(now()).toHaveTextContent('now posting as Zed. This was started as Pipewrench. Press the button to confirm, then start, or switch back in the HUD.');
      expect(box(k)).toHaveValue(' more');
      await s.user.click(confirm()!);
      await idle();
      expect(sent).not.toHaveBeenCalled();
      expect(s.asked).not.toHaveBeenCalled();
      expect(now()).toBeEmptyDOMElement();
      await press(k, s);
      await waitFor(async () => expect(await by(s)).toEqual([s.zed]));
      expect(s.asked).toHaveBeenCalledTimes(1);
      expect(s.asked.mock.calls[0]![0].request).toBe(s.first);
    });

    test('confirmed, and the first mask\'s had landed: it says so and posts nothing as this one', async () => {
      const s = await asZed(true, later);
      await s.user.click(confirm()!);
      await press(k, s);
      await says(k, k.second);
      expect(await by(s)).toEqual([s.pipe]);
      expect(box(k)).toHaveValue(' more');
    });

    test('back in the HUD as the first, nothing is confirmed and it posts once', async () => {
      const s = await asZed(false, later);
      await swap(s, 'Pipewrench');
      await waitFor(() => expect(confirm()).toBeNull());
      expect(now()).toBeEmptyDOMElement();
      await press(k, s);
      await waitFor(async () => expect(await by(s)).toEqual([s.pipe]));
    });

    test('words that were refused ask as well', async () => {
      const s = await setup(k);
      await write(k, s);
      vi.spyOn(s.fake, 'startThread').mockResolvedValueOnce({ ok: false, error: 'not just now' });
      await press(k, s);
      await waitFor(() => expect(k.form()).toHaveTextContent(/not just now/iu));
      await swap(s, 'Zed');
      if (later) await reload(k, s, s.fake);
      await s.user.click(await waitFor(() => { expect(confirm()).not.toBeNull(); return confirm()!; }));
      await idle();
      expect(await by(s)).toEqual([]);
      await press(k, s);
      await waitFor(async () => expect(await by(s)).toEqual([s.zed]));
    });
  });

  test('a banned mask confirms too, so a ban that ends meanwhile posts nothing as it unasked', async () => {
    const s = await setup(k);
    await lose(k, s, false);
    const clerk = s.fake.seed.staff('clerk', 'The Clerk', 'mod');
    const visit = s.fake.seed.visit(clerk, s.ids[1]!, { at: s.fake.clock.now() - 3_600_000, endsInMs: 60_000 });
    s.fake.seed.ban(s.zed, s.fake.clock.now() + 3_600_000, { infraction: s.fake.seed.infraction(visit, { points: 10, band: 'severe' }) });
    const settle = s.fake.settle.bind(s.fake);
    const asked = vi.spyOn(s.fake, 'settle').mockResolvedValue({ ok: false, error: LOST_ANSWER, uncertain: true });
    await swap(s, 'Zed');
    await reload(k, s, s.fake);
    await screen.findByText(/is banned until/u);
    await idle();
    asked.mockClear();
    asked.mockImplementation(settle);
    expect(now()).toHaveTextContent('now posting as Zed. This was started as Pipewrench.');
    await s.user.click(confirm()!);
    await idle();
    expect(asked).not.toHaveBeenCalled();
    expect(now()).toBeEmptyDOMElement();
    await press(k, s);
    await says(k, k.didNot);
    expect(await by(s)).toEqual([]);
  });

  test('words never pressed ask as well, and with none written the form follows the HUD', async () => {
    const s = await setup(k);
    await swap(s, 'Zed');
    await idle();
    expect(confirm()).toBeNull();
    await swap(s, 'Pipewrench');
    await write(k, s);
    await swap(s, 'Zed');
    await waitFor(() => expect(confirm()).not.toBeNull());
  });

  test('another tab\'s kept words are those of the mask that wrote them', async () => {
    const s = await setup(k);
    localStorage.setItem(k.draft(s), JSON.stringify({ title: 'theirs', text: 'their words', as: s.zed }));
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: k.draft(s) })); });
    expect(now()).toHaveTextContent('now posting as Pipewrench. This was started as Zed.');
  });

  test('words started as a character the player no longer has name no one', async () => {
    const s = await setup(k);
    localStorage.setItem(k.draft(s), JSON.stringify({ title: 'theirs', text: 'their words', as: s.spritey }));
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: k.draft(s) })); });
    expect(now()).toHaveTextContent('now posting as Pipewrench. This was started as another character.');
  });
});

describe('an apology written where a thread would be started', () => {
  test.each(['the page asking', 'its answer'])('with "Start a thread" shut when %s finds it posted, moves nobody', async (how) => {
    const w = threadWorld(2, { groups: GROUPS });
    w.fake.seed.wallet(w.me, 500);
    w.fake.seed.staff('director', 'The Director', 'boss');
    w.fake.seed.groupMove('director', { character: w.pipe, group: 'trialMembers', board: 'general', at: w.fake.clock.now() - 3_600_000, expiresAt: w.fake.clock.now() + 86_400_000 });
    const user = userEvent.setup();
    renderIn(w.fake, <LoadedBoard slug="general" />, { path: '/b/general', settings: { groups: GROUPS } });
    await user.click(await toggle());
    await user.click(await screen.findByRole('button', { name: 'Write an apology' }));
    const form = () => screen.getByRole('form', { name: 'Write an apology' });
    await user.type(within(form()).getByRole('textbox', { name: 'Thread title' }), 'Sorry');
    await user.type(within(form()).getByRole('textbox', { name: 'Your apology' }), 'very');
    const send = within(form()).getByRole('button', { name: 'Send apology' });
    await waitFor(() => expect(send).toBeEnabled());
    let free = online;
    if (how === 'its answer') {
      const real = w.fake.apologize.bind(w.fake);
      let go!: () => void;
      const gate = new Promise<void>((r) => { go = r; });
      vi.spyOn(w.fake, 'apologize').mockImplementationOnce(async (...a) => { const answer = await real(...a); await gate; return answer; });
      free = () => act(async () => { go(); });
    } else w.fake.seed.loseNextAnswer(true);
    await user.click(send);
    if (how !== 'its answer') await waitFor(() => expect(form().querySelector('.kb-composer-once')).toHaveTextContent(/^No answer came back/u));
    await user.click(await toggle());
    await free();
    await idle();
    expect(where()).toBe('/b/general');
    await user.click(await toggle());
    expect(await screen.findByText('An apology is with the Boss.')).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Write an apology' })).toBeNull();
  });
});

describe('an apology that had landed, its words changed', () => {
  test('says it was posted and turns Send apology off while one waits', async () => {
    const w = threadWorld(2, { groups: GROUPS });
    w.fake.seed.wallet(w.me, 500);
    w.fake.seed.staff('director', 'The Director', 'boss');
    w.fake.seed.groupMove('director', { character: w.pipe, group: 'trialMembers', board: 'general', at: w.fake.clock.now() - 3_600_000, expiresAt: w.fake.clock.now() + 86_400_000 });
    const s = { ...w, user: userEvent.setup() };
    openThread(s, undefined, { settings: { groups: GROUPS } });
    await s.user.click(await screen.findByRole('button', { name: 'Write an apology' }));
    const form = () => screen.getByRole('form', { name: 'Write an apology' });
    await s.user.type(within(form()).getByRole('textbox', { name: 'Thread title' }), 'Sorry');
    await s.user.type(within(form()).getByRole('textbox', { name: 'Your apology' }), 'very');
    s.fake.seed.loseNextAnswer(true);
    const send = () => within(form()).getByRole('button', { name: 'Send apology' });
    await waitFor(() => expect(send()).toBeEnabled());
    await s.user.click(send());
    await waitFor(() => expect(form().querySelector('.kb-composer-once')).toHaveTextContent("No answer came back. Your apology is kept. Sending it again is safe: it won't post twice."));
    await s.user.type(within(form()).getByRole('textbox', { name: 'Your apology' }), ' much');
    await s.user.click(send());
    await waitFor(() => expect(form().querySelector('.kb-composer-once')).toHaveTextContent('That apology was posted. What you filled in is kept.'));
    await waitFor(() => expect(send()).toBeDisabled());
    expect(within(form()).getByRole('textbox', { name: 'Your apology' })).toHaveValue('very much');
    expect(await screen.findByText('An apology is with the Boss.')).toBeInTheDocument();
  });

  test.each([['rejected', false], ['returned', true]] as const)('and since %s, the button is on only where another may be written now', async (state, on) => {
    const w = threadWorld(2, { groups: GROUPS });
    w.fake.seed.wallet(w.me, 500);
    w.fake.seed.staff('director', 'The Director', 'boss');
    const move = w.fake.seed.groupMove('director', { character: w.pipe, group: 'trialMembers', board: 'general', at: w.fake.clock.now() - 3_600_000, expiresAt: w.fake.clock.now() + 86_400_000 });
    const user = userEvent.setup();
    openThread(w, undefined, { settings: { groups: GROUPS } });
    await user.click(await screen.findByRole('button', { name: 'Write an apology' }));
    const form = () => screen.getByRole('form', { name: 'Write an apology' });
    const send = () => within(form()).getByRole('button', { name: 'Send apology' });
    await user.type(within(form()).getByRole('textbox', { name: 'Thread title' }), 'Sorry');
    await user.type(within(form()).getByRole('textbox', { name: 'Your apology' }), 'very');
    w.fake.seed.loseNextAnswer(true);
    await waitFor(() => expect(send()).toBeEnabled());
    await user.click(send());
    await waitFor(() => expect(form().querySelector('.kb-composer-once')).toHaveTextContent(/^No answer/u));
    await user.type(within(form()).getByRole('textbox', { name: 'Your apology' }), ' much');
    const now = w.fake.clock.now();
    vi.spyOn(w.fake, 'barState').mockResolvedValue({ appealed: false, apologies: [{ move, state, at: new Date(now).toISOString(), nextAt: state === 'rejected' ? new Date(now + 3_600_000).toISOString() : null }] } as never);
    await user.click(send());
    await screen.findByText(state === 'rejected' ? /^The last apology was turned down/u : /^Your last apology couldn't be judged/u);
    if (on) expect(send()).toBeEnabled(); else expect(send()).toBeDisabled();
  });

  test('keeps the box and the form when the move cannot be read again', async () => {
    const w = threadWorld(2, { groups: GROUPS });
    w.fake.seed.wallet(w.me, 500);
    w.fake.seed.staff('director', 'The Director', 'boss');
    w.fake.seed.groupMove('director', { character: w.pipe, group: 'trialMembers', board: 'general', at: w.fake.clock.now() - 3_600_000, expiresAt: w.fake.clock.now() + 86_400_000 });
    const user = userEvent.setup();
    openThread(w, undefined, { settings: { groups: GROUPS } });
    await user.click(await screen.findByRole('button', { name: 'Write an apology' }));
    const form = () => screen.getByRole('form', { name: 'Write an apology' });
    await user.type(within(form()).getByRole('textbox', { name: 'Thread title' }), 'Sorry');
    await user.type(within(form()).getByRole('textbox', { name: 'Your apology' }), 'very');
    w.fake.seed.loseNextAnswer(true);
    await waitFor(() => expect(within(form()).getByRole('button', { name: 'Send apology' })).toBeEnabled());
    await user.click(within(form()).getByRole('button', { name: 'Send apology' }));
    await waitFor(() => expect(form().querySelector('.kb-composer-once')).toHaveTextContent(/^No answer/u));
    await user.type(within(form()).getByRole('textbox', { name: 'Your apology' }), ' much');
    const read = vi.spyOn(w.fake, 'barState').mockRejectedValue(new Error('down'));
    await online();
    await waitFor(() => expect(read).toHaveBeenCalled());
    await idle();
    expect(within(form()).getByRole('textbox', { name: 'Your apology' })).toHaveValue('very much');
  });
});
