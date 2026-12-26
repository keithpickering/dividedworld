/**
 * A reply's one press (docs/plans/2026-12-24-one-press-plan.md, Task 5), beyond the plan's acceptance: the line's words, a reload, two tabs,
 * a swap of the mask, a quote, a poll, a sign-out, a bar, where focus and the page stay, one post for each Act, and the Frame's notice.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LOST_ANSWER, type Answer, type Id } from '../data/api.ts';
import type { Fake } from '../data/fake.ts';
import { Frame } from '../frame/Frame.tsx';
import { LoadedThread } from '../loaded.tsx';
import { renderIn } from '../test-world.tsx';
import { clearDrafts, draftKey, readDraft, writeDraft } from './draft.ts';
import { openThread, replyBox, threadWorld } from './support.tsx';

vi.setConfig({ testTimeout: 30_000 });
class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
beforeEach(() => { localStorage.clear(); Element.prototype.scrollIntoView = vi.fn(); window.history.replaceState(null, '', '/'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

type World = ReturnType<typeof threadWorld>;
const KEPT_SAFE = "No answer came back. Your reply is kept. Sending it again is safe: it won't post twice.";
const DIDNT = "Your reply didn't go through. It is kept.";
const SECOND = 'That reply was posted, so sending this makes a second one.';

const box = () => screen.getByRole('textbox', { name: 'Your reply' });
const form = () => box().closest('form')!;
const send = () => within(form()).getByRole('button', { name: /^(Send|Confirm)/u });
/** What the form's own status line says, which is there though it says nothing. */
const line = () => form().querySelector('.kb-composer-once')!;
const replies = async (w: World) => (await w.fake.acts(w.thread, 3, 40)).filter((a) => a.kind === 'post').map((a) => a.payload.body);
const post = (seq: number) => document.getElementById(`post-${seq}`);
const shownTimes = (words: string) => screen.queryAllByRole('article').filter((a) => a.textContent!.includes(words)).length;
const online = () => act(async () => { window.dispatchEvent(new Event('online')); });
const idle = () => act(async () => { await new Promise((r) => { setTimeout(r, 40); }); });
const draft = (w: World) => readDraft(draftKey(w.me, w.thread));
const tab = (key: string | null) => act(async () => { fireEvent(window, new StorageEvent('storage', { key })); });
const pressKeys = () => Object.keys(localStorage).filter((k) => k.includes(':press:'));
const lost: Answer<never> = { ok: false, error: LOST_ANSWER, uncertain: true };

function setup(posts = 2) {
  const w = threadWorld(posts);
  openThread(w);
  return { ...w, user: userEvent.setup() };
}
type Set_ = ReturnType<typeof setup>;
/** A thread that can be left while the page stays. */
function Leavable({ thread }: { readonly thread: Id }) {
  const [there, setThere] = useState(true);
  return <><button type="button" onClick={() => setThere(false)}>leave</button>{there && <LoadedThread thread={thread} />}</>;
}
async function write(w: Set_, words: string) {
  await replyBox();
  await w.user.type(box(), words);
}
async function lose(w: Set_, went: boolean, words = 'first words') {
  await write(w, words);
  w.fake.seed.loseNextAnswer(went);
  await waitFor(() => expect(send()).toBeEnabled());
  await w.user.click(send());
  await waitFor(() => expect(line()).toHaveTextContent(KEPT_SAFE));
}
function hold(w: World) {
  let free!: () => void;
  const gate = new Promise<void>((r) => { free = r; });
  const real = w.fake.post.bind(w.fake);
  const spy = vi.spyOn(w.fake, 'post').mockImplementationOnce(async (...a: Parameters<typeof real>) => { const answer = real(...a); await gate; return answer; });
  return { spy, free: () => act(async () => { free(); await new Promise((r) => { setTimeout(r, 40); }); }) };
}
/** The same backend as a later page life has it. */
async function reload(w: World, api: Fake = { ...w.fake }) {
  cleanup();
  openThread({ fake: api, thread: w.thread });
  await replyBox();
}

describe('the line', () => {
  test('is a status region that is always there, and not an alert', async () => {
    const w = setup();
    await replyBox();
    expect(line()).toHaveAttribute('role', 'status');
    expect(line()).toBeEmptyDOMElement();
    await lose(w, false);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('with nothing in the box says only that no answer came back', async () => {
    const w = setup();
    await lose(w, false);
    await w.user.clear(box());
    expect(line().textContent).toBe('No answer came back.');
  });

  test('a call that threw, with no press to ask after, is an ordinary refusal in the server\'s words', async () => {
    const w = setup();
    vi.spyOn(w.fake, 'post').mockRejectedValueOnce(new Error('network'));
    await write(w, 'Thrown.');
    await w.user.click(send());
    expect(await screen.findByRole('alert')).toHaveTextContent(/No answer came back, so this may have gone through/u);
    expect(send()).toHaveAccessibleName('Send');
    expect(box()).toHaveValue('Thrown.');
  });

  test('a press whose asking is lost sends nothing and keeps the line', async () => {
    const w = setup();
    await lose(w, false);
    const sent = vi.spyOn(w.fake, 'post');
    vi.spyOn(w.fake, 'settle').mockResolvedValueOnce(lost);
    await w.user.click(send());
    await idle();
    expect(sent).not.toHaveBeenCalled();
    expect(line()).toHaveTextContent(KEPT_SAFE);
    expect(box()).toHaveValue('first words');
  });
});

describe('a reload', () => {
  test('of an unanswered reply that had landed leaves the box empty and the post shown once', async () => {
    const w = setup();
    await lose(w, true);
    await reload(w);
    await waitFor(() => expect(box()).toHaveValue(''));
    await waitFor(() => expect(post(3)).toHaveTextContent('first words'));
    expect(shownTimes('first words')).toBe(1);
  });

  test('of one that had not landed keeps the words and says it did not go through', async () => {
    const w = setup();
    await lose(w, false);
    await reload(w);
    await waitFor(() => expect(line()).toHaveTextContent(DIDNT));
    expect(box()).toHaveValue('first words');
    expect(await replies(w)).toEqual([]);
  });

  test('keeps that sending makes a second one while the words stand, until the next Send posts them', async () => {
    const w = setup();
    await lose(w, true);
    await w.user.type(box(), ' more');
    await w.user.click(send());
    await waitFor(() => expect(line()).toHaveTextContent(SECOND));
    await reload(w);
    expect(line()).toHaveTextContent(SECOND);
    await w.user.click(send());
    await waitFor(() => expect(box()).toHaveValue(''));
    expect(await replies(w)).toEqual(['first words', 'first words more']);
    expect(draft(w)).toBeNull();
  });

  test('in the middle of a press that reached the server: the next Send asks, and posts nothing twice', async () => {
    const w = setup();
    const held = hold(w);
    await write(w, 'first words');
    await w.user.click(send());
    /* The later page life has a backend object of its own, so a store of its own. */
    const later = { ...w.fake };
    cleanup();
    openThread({ fake: later, thread: w.thread });
    await replyBox();
    await w.user.click(send());
    await waitFor(() => expect(box()).toHaveValue(''));
    expect(held.spy).toHaveBeenCalledTimes(1);
    expect(await replies(w)).toEqual(['first words']);
  });
});

describe('a box left and opened again while a press is out', () => {
  test('a Send meanwhile waits, and the reply is posted once', async () => {
    const w = setup();
    const held = hold(w);
    await write(w, 'first words');
    await w.user.click(send());
    cleanup();
    openThread(w);
    await replyBox();
    expect(box()).toHaveValue('first words');
    await w.user.click(send());
    await held.free();
    await waitFor(() => expect(box()).toHaveValue(''));
    expect(await replies(w)).toEqual(['first words']);
    expect(held.spy).toHaveBeenCalledTimes(1);
  });

  test('left for good, the device\'s draft is cleared when it lands', async () => {
    const w = threadWorld();
    renderIn(w.fake, <Leavable thread={w.thread} />);
    const s = { ...w, user: userEvent.setup() };
    const held = hold(w);
    await write(s, 'first words');
    await s.user.click(send());
    await s.user.click(screen.getByRole('button', { name: 'leave' }));
    await held.free();
    expect(draft(w)).toBeNull();
  });
});

describe('two tabs', () => {
  test('one takes the words: the line says only what is left to say', async () => {
    const w = setup();
    await lose(w, false);
    const key = draftKey(w.me, w.thread);
    localStorage.removeItem(key);
    await tab(key);
    expect(box()).toHaveValue('');
    expect(line().textContent).toBe('No answer came back.');
  });

  test('one says the words make a second post: this one says it too, and no longer when the words go', async () => {
    const w = setup();
    await write(w, 'typed');
    const key = draftKey(w.me, w.thread);
    localStorage.setItem(key, JSON.stringify({ text: 'typed', as: w.pipe, second: true }));
    await tab(key);
    expect(line()).toHaveTextContent(SECOND);
    localStorage.removeItem(key);
    await tab(key);
    expect(line()).toBeEmptyDOMElement();
  });

  test('one settled the press: the next Send here asks after it and posts nothing twice', async () => {
    const w = setup();
    await lose(w, true);
    for (const k of pressKeys()) { localStorage.removeItem(k); await tab(k); }
    const sent = vi.spyOn(w.fake, 'post');
    await w.user.click(send());
    await waitFor(() => expect(box()).toHaveValue(''));
    expect(sent).not.toHaveBeenCalled();
  });
});

describe('what a press carries', () => {
  test('the mask: after a swap, the first reply that landed is said before the other mask posts it', async () => {
    const w = setup();
    await lose(w, true);
    await w.user.click(screen.getByRole('button', { name: 'Switch to Zed' }));
    await w.user.click(send());
    await w.user.click(send());
    await waitFor(() => expect(line()).toHaveTextContent(SECOND));
    expect(await replies(w)).toEqual(['first words']);
    await w.user.click(send());
    await waitFor(() => expect(box()).toHaveValue(''));
    expect(await replies(w)).toEqual(['first words', 'first words']);
    expect((await w.fake.acts(w.thread, 3, 9)).map((a) => a.character)).toEqual([w.pipe, w.zed]);
  });

  test('a quote added is a change: the next Send after the first landed says so', async () => {
    const w = setup();
    await lose(w, true);
    await w.user.click(within(form()).getByRole('button', { name: 'Quote the last post shown' }));
    await w.user.click(send());
    await waitFor(() => expect(line()).toHaveTextContent(SECOND));
    expect(await replies(w)).toEqual(['first words']);
  });

  test('a poll: sent again unchanged is one post with one poll; a poll changed is said first', async () => {
    const w = setup();
    await write(w, 'with a poll');
    await w.user.click(within(form()).getByRole('button', { name: 'Add a poll' }));
    await w.user.type(within(form()).getByRole('textbox', { name: 'Question' }), 'Best?');
    await w.user.type(within(form()).getByRole('textbox', { name: 'Option 1' }), 'Yes');
    await w.user.type(within(form()).getByRole('textbox', { name: 'Option 2' }), 'No');
    w.fake.seed.loseNextAnswer(true);
    await w.user.click(send());
    await waitFor(() => expect(line()).toHaveTextContent(KEPT_SAFE));
    await w.user.type(within(form()).getByRole('textbox', { name: 'Question' }), '!');
    await w.user.click(send());
    await waitFor(() => expect(line()).toHaveTextContent(SECOND));
    expect(within(form()).getByRole('textbox', { name: 'Question' })).toHaveValue('Best?!');
    expect(box()).toHaveValue('with a poll');
    expect(await replies(w)).toEqual(['with a poll']);
    await w.user.click(send());
    await waitFor(() => expect(box()).toHaveValue(''));
    expect(within(form()).queryByRole('textbox', { name: 'Question' })).toBeNull();
    expect(await replies(w)).toEqual(['with a poll', 'with a poll']);
  });
});

describe('a sign-out and signing in again', () => {
  test.each(['sending', 'asking'])('while %s: nothing is kept, sent or told, and the box comes back empty', async (stage) => {
    const w = setup();
    let free: () => Promise<void>;
    let sent: { readonly mock: { readonly calls: readonly unknown[] } };
    let before = 0;
    if (stage === 'sending') {
      w.fake.seed.loseNextAnswer(false);
      const held = hold(w);
      sent = held.spy;
      before = 1;
      await write(w, 'first words');
      await w.user.click(send());
      free = held.free;
    } else {
      await lose(w, false);
      let go!: () => void;
      const gate = new Promise<void>((r) => { go = r; });
      const real = w.fake.settle.bind(w.fake);
      vi.spyOn(w.fake, 'settle').mockImplementationOnce(async (p) => { await gate; return real(p); });
      sent = vi.spyOn(w.fake, 'post');
      await w.user.click(send());
      free = () => act(async () => { go(); await new Promise((r) => { setTimeout(r, 40); }); });
    }
    await act(async () => { w.fake.signInAs(null); });
    await act(async () => { w.fake.signInAs(w.me); });
    await replyBox();
    await free();
    await online();
    await idle();
    expect(box()).toHaveValue('');
    expect(line()).toBeEmptyDOMElement();
    expect(sent.mock.calls).toHaveLength(before);
    expect(draft(w)).toBeNull();
    expect(pressKeys()).toEqual([]);
  });

  test('another account is told nothing', async () => {
    const w = setup();
    w.fake.seed.loseNextAnswer(true);
    const held = hold(w);
    await write(w, 'first words');
    await w.user.click(send());
    await act(async () => { w.fake.signInAs(w.other); });
    await replyBox();
    await held.free();
    await online();
    await idle();
    expect(box()).toHaveValue('');
    expect(line()).toBeEmptyDOMElement();
  });
});

describe('a barred mask', () => {
  test('can press Send only to ask after an unanswered reply, and nothing is sent', async () => {
    const w = setup();
    await lose(w, false);
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod');
    const visit = w.fake.seed.visit(clerk, w.ids[1]!, { at: w.fake.clock.now() - 3_600_000, endsInMs: 60_000 });
    w.fake.seed.ban(w.pipe, w.fake.clock.now() + 3_600_000, { infraction: w.fake.seed.infraction(visit, { points: 10, band: 'severe' }) });
    await reload(w, w.fake);
    await screen.findByText(/is banned until/u);
    const sent = vi.spyOn(w.fake, 'post');
    /* The page asked as the box opened; the press it left has its answer. */
    await waitFor(() => expect(line()).toHaveTextContent(DIDNT));
    expect(send()).toBeDisabled();
    cleanup();
    localStorage.clear();
    openThread(w);
    await replyBox();
    await w.user.type(box(), 'x');
    expect(send()).toBeDisabled();
    expect(sent).not.toHaveBeenCalled();
  });

  test('with an unanswered press the page has not asked after, Send is on, and only asks', async () => {
    const w = setup();
    await lose(w, false);
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod');
    const visit = w.fake.seed.visit(clerk, w.ids[1]!, { at: w.fake.clock.now() - 3_600_000, endsInMs: 60_000 });
    w.fake.seed.ban(w.pipe, w.fake.clock.now() + 3_600_000, { infraction: w.fake.seed.infraction(visit, { points: 10, band: 'severe' }) });
    const asked = vi.spyOn(w.fake, 'settle').mockResolvedValueOnce(lost);
    await reload(w, w.fake);
    await screen.findByText(/is banned until/u);
    await waitFor(() => expect(asked).toHaveBeenCalled());
    const sent = vi.spyOn(w.fake, 'post');
    await waitFor(() => expect(send()).toBeEnabled());
    await w.user.click(send());
    await waitFor(() => expect(line()).toHaveTextContent(DIDNT));
    expect(sent).not.toHaveBeenCalled();
    expect(send()).toBeDisabled();
  });
});

describe('a landing the page found', () => {
  test('puts the reply in the thread and leaves the focus where it was', async () => {
    const w = setup();
    await lose(w, true);
    await w.user.click(box());
    await online();
    await waitFor(() => expect(post(3)).toHaveTextContent('first words'));
    await idle();
    expect(box()).toHaveFocus();
  });

  test('on a thread whose last page is not loaded does not move to it', async () => {
    const w = threadWorld(5, { postsPerPage: 2 });
    openThread(w, `/t/${w.thread}`, { settings: { postsPerPage: 2 } });
    const s = { ...w, user: userEvent.setup() };
    await replyBox();
    expect(post(1)).not.toBeNull();
    expect(post(6)).toBeNull();
    await lose(s, true);
    expect(post(6)).toBeNull();
    const at = window.location.pathname + window.location.search;
    await online();
    await waitFor(() => expect(box()).toHaveValue(''));
    await idle();
    expect(window.location.pathname + window.location.search).toBe(at);
    expect(post(6)).toBeNull();
  });

  test('is said once, whether or not the thread has the reply yet, and moves nothing', async () => {
    const w = setup();
    await write(w, 'first words');
    w.fake.broadcast.hold();
    w.fake.seed.loseNextAnswer(true);
    await w.user.click(send());
    await waitFor(() => expect(line()).toHaveTextContent(KEPT_SAFE));
    await w.user.click(box());
    await online();
    await waitFor(() => expect(screen.getAllByText('Reply posted')).toHaveLength(1));
    await waitFor(() => expect(post(3)).toHaveTextContent('first words'));
    await idle();
    expect(box()).toHaveFocus();
  });
});

describe('a reply answered as it is sent', () => {
  test('takes the focus to it', async () => {
    const w = setup();
    await write(w, 'first words');
    await w.user.click(send());
    await waitFor(() => expect(post(3)!.contains(document.activeElement)).toBe(true));
  });
});

describe('words a device refuses', () => {
  test('leave with their own account and no other', () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    writeDraft('kb-draft:one:t', { text: 'mine', as: null });
    writeDraft('kb-draft:two:t', { text: 'theirs', as: null });
    clearDrafts('one');
    expect(readDraft('kb-draft:one:t')).toBeNull();
    expect(readDraft('kb-draft:two:t')?.text).toBe('theirs');
    clearDrafts('two');
    expect(readDraft('kb-draft:two:t')).toBeNull();
    full.mockRestore();
  });
});

describe('one post for each Act', () => {
  test('when the broadcast comes before the answer', async () => {
    const w = setup();
    const held = hold(w);
    await write(w, 'first words');
    await w.user.click(send());
    await waitFor(() => expect(post(3)).toHaveTextContent('first words'));
    await held.free();
    await waitFor(() => expect(box()).toHaveValue(''));
    expect(shownTimes('first words')).toBe(1);
  });

  test.each(['answer', 'settle'])('when the broadcast comes after the %s', async (how) => {
    const w = setup();
    await write(w, 'first words');
    w.fake.broadcast.hold();
    if (how === 'settle') w.fake.seed.loseNextAnswer(true);
    await w.user.click(send());
    if (how === 'settle') {
      await waitFor(() => expect(line()).toHaveTextContent(KEPT_SAFE));
      await online();
    }
    await waitFor(() => expect(post(3)).toHaveTextContent('first words'));
    await act(async () => { w.fake.broadcast.flush({ twice: true }); });
    await idle();
    expect(shownTimes('first words')).toBe(1);
  });

  test('when it was read with the page before the settle found it', async () => {
    const w = setup();
    await lose(w, true);
    await reload(w);
    await waitFor(() => expect(box()).toHaveValue(''));
    await idle();
    expect(shownTimes('first words')).toBe(1);
  });
});

describe('the page\'s notice', () => {
  test('stands in the toasts\' column once the thread is left, with the way back, which dismisses it', async () => {
    vi.stubGlobal('IntersectionObserver', Observer);
    const w = threadWorld();
    const view = renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}` });
    const user = userEvent.setup();
    await replyBox();
    await user.type(box(), 'first words');
    w.fake.seed.loseNextAnswer(false);
    await user.click(send());
    await waitFor(() => expect(line()).toHaveTextContent(KEPT_SAFE));
    view.unmount();
    renderIn(w.fake, <Frame><p>elsewhere</p></Frame>, { path: '/' });
    const notice = await screen.findByText("Your reply didn't go through.");
    const card = notice.closest('[data-kb-kind]') as HTMLElement;
    expect(card).toHaveTextContent('It is kept.');
    expect(card).toHaveAttribute('data-kb-kind', 'didNot');
    const way = within(card).getByRole('link', { name: 'Go to the thread' });
    expect(way).toHaveAttribute('href', `/t/${w.thread}`);
    await user.click(way);
    await waitFor(() => expect(screen.queryByText("Your reply didn't go through.")).toBeNull());
  });

  /** The thread in its frame, its reply sent and the answer, a refusal, held. */
  async function sentInFrame() {
    vi.stubGlobal('IntersectionObserver', Observer);
    const w = { ...threadWorld(), user: userEvent.setup() };
    renderIn(w.fake, <Frame><Leavable thread={w.thread} /></Frame>, { path: `/t/${w.thread}` });
    await write(w, 'first words');
    let refuse!: () => void;
    const gate = new Promise<void>((r) => { refuse = r; });
    vi.spyOn(w.fake, 'post').mockImplementationOnce(async () => { await gate; return { ok: false, error: 'this thread is locked' }; });
    await w.user.click(send());
    return { w, leave: () => w.user.click(screen.getByRole('button', { name: 'leave' })), refuse: () => act(async () => { refuse(); await new Promise((r) => { setTimeout(r, 40); }); }) };
  }
  const signOutAndIn = async (w: Awaited<ReturnType<typeof sentInFrame>>['w']) => {
    await act(async () => { w.fake.signInAs(null); });
    await act(async () => { w.fake.signInAs(w.me); });
    await screen.findByRole('button', { name: 'leave' });
  };

  test('is not made for a press refused after its account signed out, though it is back', async () => {
    const { w, leave, refuse } = await sentInFrame();
    await leave();
    await signOutAndIn(w);
    await refuse();
    await idle();
    expect(screen.queryByText("Your reply didn't go through.")).toBeNull();
  });

  test('goes with its account, though its words were cleared before', async () => {
    const { w, leave, refuse } = await sentInFrame();
    await w.user.clear(box());
    await leave();
    await refuse();
    expect(await screen.findByText("Your reply didn't go through.")).toBeInTheDocument();
    await signOutAndIn(w);
    await idle();
    expect(screen.queryByText("Your reply didn't go through.")).toBeNull();
  });

  test.each(['kept', 'cleared'])('is not made for a press too old to ask after, its words %s', async (words) => {
    vi.stubGlobal('IntersectionObserver', Observer);
    const w = setup();
    await lose(w, true);
    cleanup();
    if (words === 'cleared') localStorage.removeItem(draftKey(w.me, w.thread));
    const now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now + 7 * 86_400_000);
    renderIn(w.fake, <Frame><p>elsewhere</p></Frame>, { path: '/' });
    await waitFor(() => expect(pressKeys()).toEqual([]));
    await idle();
    expect(screen.queryByText("Your reply didn't go through.")).toBeNull();
    expect(localStorage.getItem(draftKey(w.me, w.thread)) === null).toBe(words === 'cleared');
  });
});

