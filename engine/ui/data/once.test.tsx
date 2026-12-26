/**
 * A plain form's one press (data/once.ts) and the page's one listener for forms that are gone (data/once-page.tsx): docs/plans/2026-12-24-one-press-plan.md, Task 5.
 * The form here is a bare harness over the real provider and the fake; another tab is the device's entries written and a StorageEvent.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { draftKey, readDraft, writeDraft } from '../composer/draft.ts';
import { useKayfa } from '../context.tsx';
import { usePlayer } from '../player.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import { LOST_ANSWER, type Act, type Answer, type Id } from './api.ts';
import type { Fake } from './fake.ts';
import { useOnce, type Landing } from './once.ts';
import { useWordNotices, words, WordsPage } from './once-page.tsx';
import { presses } from './unanswered.ts';

vi.setConfig({ testTimeout: 20_000 });
beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function world() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const mine = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const one = fake.seed.thread('general', spritey, 'One', 'post 1').thread;
  const two = fake.seed.thread('general', spritey, 'Two', 'post 1').thread;
  fake.signInAs(me);
  return { fake, me, other, mine, one, two };
}
type World = ReturnType<typeof world>;
type Got = { readonly value: Act; readonly how: Landing }[];

function Body({ w, thread, account, got, barred }: { w: World; thread: Id; account: Id; got: Got; barred: boolean }) {
  const { api } = useKayfa();
  const key = draftKey(account, thread);
  const [text, setText] = useState(() => readDraft(key)?.text ?? '');
  const [second] = useState(() => readDraft(key)?.second === true);
  const [refusal, setRefusal] = useState('');
  const [hidden, setHidden] = useState(false);
  const once = useOnce<Act>({
    api, account, about: `reply:${thread}`, said: text === '' ? null : text, barred, mark: second ? 'second' : null, refused: (why) => setRefusal(why ?? ''),
    onScreen: !hidden, word: (r) => (r.field === undefined ? r.error : `The ${r.field} ${r.error}`),
    landed: (value, how) => { got.push({ value, how }); if (!how.left && how.clear) setText((now) => (now === how.note.text ? '' : now)); },
  });
  useEffect(() => { writeDraft(key, { text, as: w.mine, ...(once.say === 'second' ? { second: true } : {}) }); }, [key, text, once.say, w.mine]);
  return (
    <form aria-label={`form ${thread}`} onSubmit={(e) => {
      e.preventDefault();
      setRefusal('');
      const note = { draft: key, text, poll: null, words: 'reply' as const, way: { text: 'Go to the thread', to: `/t/${thread}` } };
      void once.press(note, () => api.post(thread, w.mine, note.text, null)).then((why) => { if (why !== null) setRefusal(why.error); });
    }}>
      <input aria-label="words" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="submit" disabled={once.busy}>go</button>
      <button type="button" onClick={() => setHidden(!hidden)}>hide</button>
      <p data-testid="say">{once.say}</p>
      <p data-testid="older">{String(once.older)}</p>
      <p data-testid="refusal">{refusal}</p>
    </form>
  );
}

function Column() {
  const { api } = useKayfa();
  const { notices, dismiss } = useWordNotices(api, usePlayer().session.account);
  return <ul aria-label="notices">{notices.map((n) => <li key={n.id}>{n.line} | {n.detail} | {n.way?.to ?? ''}<button type="button" onClick={() => dismiss(n.id)}>dismiss {n.id}</button></li>)}</ul>;
}

/** The page: its listener, its notices, and a form for each thread that can be opened and left. */
function Page({ w, got, open, barred }: { w: World; got: Got; open: readonly Id[]; barred: boolean }) {
  const { session, loaded } = usePlayer();
  const [shown, setShown] = useState<readonly Id[]>(open);
  return (
    <>
      <WordsPage />
      <Column />
      {[w.one, w.two].map((t, i) => <button key={t} type="button" onClick={() => setShown((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]))}>toggle {i + 1}</button>)}
      {loaded && session.account !== null && shown.map((t) => <Body key={`${session.account}:${t}`} w={w} thread={t} account={session.account!} got={got} barred={barred} />)}
    </>
  );
}

function open(w: World, opts: { api?: Fake; shown?: readonly Id[]; barred?: boolean } = {}) {
  const got: Got = [];
  const view = renderIn(opts.api ?? w.fake, <Page w={w} got={got} open={opts.shown ?? [w.one]} barred={opts.barred ?? false} />);
  return { got, view, user: userEvent.setup() };
}

const form = (thread: Id) => screen.queryByRole('form', { name: `form ${thread}` });
const found = (thread: Id) => screen.findByRole('form', { name: `form ${thread}` });
const box = (thread: Id) => within(form(thread)!).getByRole('textbox', { name: 'words' });
const go = (thread: Id) => within(form(thread)!).getByRole('button', { name: 'go' });
const say = (thread: Id) => within(form(thread)!).getByTestId('say');
const older = (thread: Id) => within(form(thread)!).getByTestId('older');
const refusal = (thread: Id) => within(form(thread)!).getByTestId('refusal');
const toggle = (n: 1 | 2) => screen.getByRole('button', { name: `toggle ${n}` });
const notices = () => within(screen.getByRole('list', { name: 'notices' })).queryAllByRole('listitem').map((li) => li.textContent!.replace(/dismiss words-.*$/u, ''));
const online = () => act(async () => { window.dispatchEvent(new Event('online')); });
const idle = () => act(async () => { await new Promise((r) => { setTimeout(r, 30); }); });
const posts = async (w: World, thread = w.one) => (await w.fake.acts(thread, 2, 30)).filter((a) => a.kind === 'post').map((a) => a.payload.body);
const lost: Answer<never> = { ok: false, error: LOST_ANSWER, uncertain: true };
const DIDNT = "Your reply didn't go through.";

/** The next post waits for `free`; the server has it already, or lost it, as `seed.loseNextAnswer` said. */
function hold(w: World) {
  let free!: () => void;
  const gate = new Promise<void>((r) => { free = r; });
  const real = w.fake.post.bind(w.fake);
  const spy = vi.spyOn(w.fake, 'post').mockImplementationOnce(async (...a: Parameters<typeof real>) => { const answer = real(...a); await gate; return answer; });
  return { spy, free: () => act(async () => { free(); await new Promise((r) => { setTimeout(r, 20); }); }) };
}
function holdSettle(w: World) {
  let free!: () => void;
  const gate = new Promise<void>((r) => { free = r; });
  const real = w.fake.settle.bind(w.fake);
  vi.spyOn(w.fake, 'settle').mockImplementationOnce(async (p) => { await gate; return real(p); });
  return () => act(async () => { free(); await new Promise((r) => { setTimeout(r, 20); }); });
}

async function type(user: ReturnType<typeof userEvent.setup>, thread: Id, words: string) {
  await found(thread);
  await user.type(box(thread), words);
}
/** A press whose answer is lost. */
async function lose(w: World, p: ReturnType<typeof open>, went: boolean, words = 'hello', thread = w.one) {
  await type(p.user, thread, words);
  w.fake.seed.loseNextAnswer(went);
  await p.user.click(go(thread));
  await waitFor(() => expect(say(thread)).toHaveTextContent('unanswered'));
}

describe('a press', () => {
  test('answered, is handed on once with its words clear to go, and nothing is said', async () => {
    const w = world();
    const p = open(w);
    await type(p.user, w.one, 'hello');
    await p.user.click(go(w.one));
    await waitFor(() => expect(box(w.one)).toHaveValue(''));
    expect(p.got.map((g) => [g.value.payload.body, g.how.clear, g.how.second, g.how.quiet, g.how.left])).toEqual([['hello', true, false, false, false]]);
    expect(say(w.one)).toHaveTextContent('none');
  });

  test('with nothing written sends nothing, and a second one while the first is out is not one', async () => {
    const w = world();
    const post = vi.spyOn(w.fake, 'post');
    const { got } = open(w);
    await found(w.one);
    fireEvent.submit(form(w.one)!);
    await idle();
    expect(post).not.toHaveBeenCalled();
    fireEvent.change(box(w.one), { target: { value: 'hello' } });
    fireEvent.submit(form(w.one)!);
    fireEvent.submit(form(w.one)!);
    await waitFor(() => expect(got).toHaveLength(1));
    await idle();
    expect(got).toHaveLength(1);
    expect(await posts(w)).toEqual(['hello']);
  });

  test('refused, gives the refusal back', async () => {
    const w = world();
    const p = open(w);
    vi.spyOn(w.fake, 'post').mockResolvedValueOnce({ ok: false, error: 'slow down' });
    await type(p.user, w.one, 'hello');
    await p.user.click(go(w.one));
    await waitFor(() => expect(refusal(w.one)).toHaveTextContent('slow down'));
    expect(box(w.one)).toHaveValue('hello');
  });

  test('uncertain with no press to ask after, is an ordinary refusal', async () => {
    const w = world();
    const p = open(w);
    vi.spyOn(w.fake, 'post').mockRejectedValueOnce(new Error('network'));
    await type(p.user, w.one, 'hello');
    await p.user.click(go(w.one));
    await waitFor(() => expect(refusal(w.one)).toHaveTextContent(LOST_ANSWER));
    expect(say(w.one)).toHaveTextContent('none');
  });

  test.each([true, false])('with no answer, sent again, is one post (went: %s)', async (went) => {
    const w = world();
    const p = open(w);
    await lose(w, p, went);
    expect(older(w.one)).toHaveTextContent('true');
    await p.user.click(go(w.one));
    await waitFor(() => expect(box(w.one)).toHaveValue(''));
    expect(await posts(w)).toEqual(['hello']);
    expect(say(w.one)).toHaveTextContent('none');
  });

  test('changed, where the first had landed, sends nothing and hands the first on; the next press sends', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, true);
    await p.user.type(box(w.one), ' again');
    await p.user.click(go(w.one));
    await waitFor(() => expect(say(w.one)).toHaveTextContent('second'));
    expect(p.got.map((g) => [g.value.payload.body, g.how.clear, g.how.second, g.how.quiet])).toEqual([['hello', false, true, true]]);
    expect(await posts(w)).toEqual(['hello']);
    await p.user.click(go(w.one));
    await waitFor(() => expect(box(w.one)).toHaveValue(''));
    expect(await posts(w)).toEqual(['hello', 'hello again']);
  });

  test('changed, where the first had not landed, sends the changed words once', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, false);
    await p.user.type(box(w.one), ' again');
    await p.user.click(go(w.one));
    await waitFor(() => expect(box(w.one)).toHaveValue(''));
    expect(await posts(w)).toEqual(['hello again']);
  });

  test('whose asking is lost too sends nothing and stays unanswered', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, false);
    const sent = vi.spyOn(w.fake, 'post');
    vi.spyOn(w.fake, 'settle').mockResolvedValueOnce(lost);
    await p.user.click(go(w.one));
    await idle();
    expect(sent).not.toHaveBeenCalled();
    expect(say(w.one)).toHaveTextContent('unanswered');
    expect(box(w.one)).toHaveValue('hello');
  });

  test('barred, only asks: nothing came of the first, and nothing is sent', async () => {
    const w = world();
    const p = open(w, { barred: true });
    await found(w.one);
    w.fake.seed.loseNextAnswer(false);
    await presses(w.fake).make(w.me, { kind: 'words', about: `reply:${w.one}`, said: 'hello', note: { draft: null, text: 'hello', poll: null, words: 'reply', way: null } }, () => w.fake.post(w.one, w.mine, 'hello', null));
    await p.user.type(box(w.one), 'hello');
    const sent = vi.spyOn(w.fake, 'post');
    await p.user.click(go(w.one));
    await waitFor(() => expect(say(w.one)).toHaveTextContent('nothing'));
    expect(sent).not.toHaveBeenCalled();
  });

  test('`second` and `nothing` go once nothing is written, and do not come back with new words', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, true);
    await p.user.type(box(w.one), ' again');
    await p.user.click(go(w.one));
    await waitFor(() => expect(say(w.one)).toHaveTextContent('second'));
    await p.user.clear(box(w.one));
    expect(say(w.one)).toHaveTextContent('none');
    await p.user.type(box(w.one), 'new');
    expect(say(w.one)).toHaveTextContent('none');
    await p.user.click(go(w.one));
    await waitFor(() => expect(box(w.one)).toHaveValue(''));
    expect(await posts(w)).toEqual(['hello', 'new']);
  });

  test('keeps the words typed while it is out, and says nothing of them', async () => {
    const w = world();
    const p = open(w);
    const held = hold(w);
    await type(p.user, w.one, 'hello');
    await p.user.click(go(w.one));
    await p.user.type(box(w.one), ' more');
    await held.free();
    expect(box(w.one)).toHaveValue('hello more');
    expect(say(w.one)).toHaveTextContent('none');
  });

  test('sends what was pressed on, and keeps the words typed while an older one is asked after', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, false);
    const free = holdSettle(w);
    await p.user.click(go(w.one));
    await p.user.type(box(w.one), ' more');
    await free();
    expect(await posts(w)).toEqual(['hello']);
    expect(box(w.one)).toHaveValue('hello more');
  });

  test('words cleared while it is out do not come back when it lands or when no answer comes', async () => {
    for (const went of [true, false]) {
      const w = world();
      const p = open(w);
      w.fake.seed.loseNextAnswer(went);
      const held = hold(w);
      await type(p.user, w.one, 'hello');
      await p.user.click(go(w.one));
      await p.user.clear(box(w.one));
      await held.free();
      await online();
      await idle();
      expect(box(w.one)).toHaveValue('');
      expect(say(w.one)).toHaveTextContent('none');
      cleanup();
      vi.restoreAllMocks();
    }
  });
});

describe('the page asks on its own', () => {
  test('landed with the words still there: handed on as the page\'s, and they go', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, true);
    await online();
    await waitFor(() => expect(box(w.one)).toHaveValue(''));
    expect(p.got.map((g) => [g.how.clear, g.how.second, g.how.quiet])).toEqual([[true, false, true]]);
    expect(say(w.one)).toHaveTextContent('none');
    expect(notices()).toEqual([]);
  });

  test('landed with other words written: second, and the words stay', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, true);
    await p.user.type(box(w.one), ' again');
    await online();
    await waitFor(() => expect(say(w.one)).toHaveTextContent('second'));
    expect(box(w.one)).toHaveValue('hello again');
    expect(p.got).toHaveLength(1);
  });

  test('landed with nothing written: handed on, nothing said; nothing came of it with nothing written: nothing said', async () => {
    for (const went of [true, false]) {
      const w = world();
      const p = open(w);
      await lose(w, p, went);
      await p.user.clear(box(w.one));
      await online();
      await idle();
      expect(p.got).toHaveLength(went ? 1 : 0);
      expect(say(w.one)).toHaveTextContent('none');
      expect(notices()).toEqual([]);
      cleanup();
    }
  });

  test('nothing came of it: nothing, and no notice with the form open', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, false);
    await online();
    await waitFor(() => expect(say(w.one)).toHaveTextContent('nothing'));
    expect(notices()).toEqual([]);
  });
});

describe('a form left and opened again', () => {
  test.each([true, false])('mid-press, takes in what the press comes to (went: %s)', async (went) => {
    const w = world();
    const p = open(w);
    w.fake.seed.loseNextAnswer(went);
    const held = hold(w);
    await type(p.user, w.one, 'hello');
    await p.user.click(go(w.one));
    await p.user.click(toggle(1));
    await p.user.click(toggle(1));
    await found(w.one);
    expect(box(w.one)).toHaveValue('hello');
    await held.free();
    await online();
    if (went) await waitFor(() => expect(box(w.one)).toHaveValue(''));
    else await waitFor(() => expect(say(w.one)).toHaveTextContent('nothing'));
    expect(notices()).toEqual([]);
  });

  test('a press meanwhile waits for the first and does not post twice', async () => {
    const w = world();
    const p = open(w);
    const held = hold(w);
    await type(p.user, w.one, 'hello');
    await p.user.click(go(w.one));
    await p.user.click(toggle(1));
    await p.user.click(toggle(1));
    await found(w.one);
    await p.user.click(go(w.one));
    await held.free();
    await waitFor(() => expect(box(w.one)).toHaveValue(''));
    expect(await posts(w)).toEqual(['hello']);
    expect(held.spy).toHaveBeenCalledTimes(1);
  });

  test('typed in while the first is out, says second when it lands', async () => {
    const w = world();
    const p = open(w);
    const held = hold(w);
    await type(p.user, w.one, 'hello');
    await p.user.click(go(w.one));
    await p.user.click(toggle(1));
    await p.user.click(toggle(1));
    await found(w.one);
    await p.user.type(box(w.one), ' again');
    await held.free();
    await waitFor(() => expect(say(w.one)).toHaveTextContent('second'));
    expect(box(w.one)).toHaveValue('hello again');
  });

  test('left for good, only the device\'s draft is cleared when the answer comes', async () => {
    const w = world();
    const p = open(w);
    const held = hold(w);
    await type(p.user, w.one, 'hello');
    await p.user.click(go(w.one));
    await p.user.click(toggle(1));
    await held.free();
    expect(p.got.map((g) => g.how.left)).toEqual([true]);
    expect(readDraft(draftKey(w.me, w.one))).toBeNull();
  });
});

describe('the page asking while a press waits its turn', () => {
  test('that settles and drops the older press does not let this one send it again', async () => {
    const w = world();
    const p = open(w);
    await type(p.user, w.one, 'hello');
    /* A form of the thing that was left holds its place; the press it made got no answer. */
    const end = presses(w.fake).wait(w.me, 'words', `reply:${w.one}`);
    await p.user.click(go(w.one));
    w.fake.seed.loseNextAnswer(true);
    /* Kept by another store on this device, so the form does not draw it before the page has settled and dropped it. */
    const elsewhere = { ...w.fake };
    w.fake.seed.loseNextAnswer(true);
    await presses(elsewhere).make(w.me, { kind: 'words', about: `reply:${w.one}`, said: 'hello', note: { draft: null, text: 'hello', poll: null, words: 'reply', way: null } }, () => elsewhere.post(w.one, w.mine, 'hello', null));
    await online();
    await idle();
    expect(Object.keys(localStorage).filter((k) => k.includes(':press:'))).toEqual([]);
    const sent = vi.spyOn(w.fake, 'post');
    await act(async () => { end(null); });
    await waitFor(() => expect(box(w.one)).toHaveValue(''));
    expect(sent).not.toHaveBeenCalled();
  });
});

describe('another tab', () => {
  const tab = (key: string | null) => act(async () => { fireEvent(window, new StorageEvent('storage', { key })); });

  test('that settled the press: the next press still asks after it', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, true);
    const press = Object.keys(localStorage).find((k) => k.includes(':press:'))!;
    localStorage.removeItem(press);
    await tab(press);
    const sent = vi.spyOn(w.fake, 'post');
    await p.user.click(go(w.one));
    await waitFor(() => expect(box(w.one)).toHaveValue(''));
    expect(sent).not.toHaveBeenCalled();
  });

  test('that settled it and took the words: the next press asks once more, says so, and the one after sends', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, true);
    const press = Object.keys(localStorage).find((k) => k.includes(':press:'))!;
    localStorage.removeItem(press);
    await tab(press);
    await p.user.clear(box(w.one));
    await p.user.type(box(w.one), 'new');
    await p.user.click(go(w.one));
    await waitFor(() => expect(say(w.one)).toHaveTextContent('second'));
    await p.user.click(go(w.one));
    await waitFor(() => expect(box(w.one)).toHaveValue(''));
    expect(await posts(w)).toEqual(['hello', 'new']);
  });

  test('that made a press: this one asks after it before sending', async () => {
    const w = world();
    const p = open(w);
    await type(p.user, w.one, 'hello');
    const elsewhere = { ...w.fake };
    w.fake.seed.loseNextAnswer(true);
    await presses(elsewhere).make(w.me, { kind: 'words', about: `reply:${w.one}`, said: 'hello', note: { draft: draftKey(w.me, w.one), text: 'hello', poll: null, words: 'reply', way: null } }, () => elsewhere.post(w.one, w.mine, 'hello', null));
    await tab(null);
    await p.user.click(go(w.one));
    await waitFor(() => expect(box(w.one)).toHaveValue(''));
    expect(await posts(w)).toEqual(['hello']);
  });
});

describe('a sign-out', () => {
  test.each(['the same account', 'another account'])('while a press is out: nothing is kept, cleared or told, then %s signs in', async (who) => {
    const w = world();
    const p = open(w);
    w.fake.seed.loseNextAnswer(false);
    const held = hold(w);
    await type(p.user, w.one, 'hello');
    await p.user.click(go(w.one));
    await act(async () => { w.fake.signInAs(null); });
    await act(async () => { w.fake.signInAs(who === 'the same account' ? w.me : w.other); });
    await held.free();
    await online();
    await idle();
    expect(p.got).toEqual([]);
    expect(notices()).toEqual([]);
    expect(Object.keys(localStorage).filter((k) => k.includes(':press:'))).toEqual([]);
    expect(readDraft(draftKey(w.me, w.one))).toBeNull();
  });

  test('while an older press is asked after: nothing is sent', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, false);
    const free = holdSettle(w);
    const sent = vi.spyOn(w.fake, 'post');
    await p.user.click(go(w.one));
    await act(async () => { w.fake.signInAs(null); });
    await act(async () => { w.fake.signInAs(w.me); });
    await free();
    expect(sent).not.toHaveBeenCalled();
    expect(p.got).toEqual([]);
    expect(notices()).toEqual([]);
  });
});

describe('with no form of the thing on the screen', () => {
  async function leftUnanswered(went: boolean) {
    const w = world();
    const p = open(w);
    await lose(w, p, went);
    await p.user.click(toggle(1));
    return { w, ...p };
  }

  test('landed: the draft that says what was sent is cleared, and nothing is told', async () => {
    const { w } = await leftUnanswered(true);
    await online();
    await waitFor(() => expect(readDraft(draftKey(w.me, w.one))).toBeNull());
    expect(notices()).toEqual([]);
  });

  test('landed: a draft that says something else stays, marked second', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, true);
    await p.user.type(box(w.one), ' again');
    await p.user.click(toggle(1));
    await online();
    await waitFor(() => expect(readDraft(draftKey(w.me, w.one))).toMatchObject({ text: 'hello again', second: true }));
    expect(notices()).toEqual([]);
    await p.user.click(toggle(1));
    await found(w.one);
    expect(say(w.one)).toHaveTextContent('second');
  });

  test('nothing came of it: one notice with the way to the thread; dismissed, it is gone', async () => {
    const { w, user } = await leftUnanswered(false);
    await online();
    await waitFor(() => expect(notices()).toEqual([`${DIDNT} | It is kept. | /t/${w.one}`]));
    await online();
    await idle();
    expect(notices()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /^dismiss/u }));
    expect(notices()).toEqual([]);
    expect(readDraft(draftKey(w.me, w.one))).toMatchObject({ text: 'hello' });
  });

  test('two threads at once: one notice for each, and each goes with its own form', async () => {
    const w = world();
    const p = open(w, { shown: [w.one, w.two] });
    await lose(w, p, false, 'first', w.one);
    await lose(w, p, false, 'second', w.two);
    await p.user.click(toggle(1));
    await p.user.click(toggle(2));
    await online();
    await waitFor(() => expect(notices()).toHaveLength(2));
    await p.user.click(toggle(1));
    await found(w.one);
    await waitFor(() => expect(notices()).toEqual([`${DIDNT} | It is kept. | /t/${w.two}`]));
    /* The form it went for says it instead. */
    expect(say(w.one)).toHaveTextContent('nothing');
  });

  test('a form of the thing open: the form is told and no notice is', async () => {
    const w = world();
    const p = open(w, { shown: [w.one, w.two] });
    await lose(w, p, false, 'first', w.one);
    await online();
    await waitFor(() => expect(say(w.one)).toHaveTextContent('nothing'));
    expect(say(w.two)).toHaveTextContent('none');
    expect(notices()).toEqual([]);
  });

  test('still unanswered: nothing is told, and the draft stays', async () => {
    const { w } = await leftUnanswered(false);
    const asked = vi.spyOn(w.fake, 'settle').mockResolvedValueOnce(lost);
    await online();
    await idle();
    expect(asked).toHaveBeenCalled();
    expect(notices()).toEqual([]);
    expect(readDraft(draftKey(w.me, w.one))).toMatchObject({ text: 'hello' });
  });

  test('the draft gone, the notice goes', async () => {
    const { w } = await leftUnanswered(false);
    await online();
    await waitFor(() => expect(notices()).toHaveLength(1));
    const key = draftKey(w.me, w.one);
    localStorage.removeItem(key);
    await act(async () => { fireEvent(window, new StorageEvent('storage', { key })); });
    expect(notices()).toEqual([]);
  });

  test('no draft left when it is found out: the notice says only that it did not go through', async () => {
    const { w } = await leftUnanswered(false);
    localStorage.removeItem(draftKey(w.me, w.one));
    await online();
    await waitFor(() => expect(notices()).toEqual([`${DIDNT} |  | /t/${w.one}`]));
  });

  test('another tab that settled it first: this one tells nothing', async () => {
    const { w } = await leftUnanswered(false);
    const free = holdSettle(w);
    await online();
    for (const k of Object.keys(localStorage)) if (k.includes(':press:')) localStorage.removeItem(k);
    await free();
    expect(notices()).toEqual([]);
  });

  test('at a sign-out the notice goes, and another account never sees it, nor the same one back', async () => {
    const { w } = await leftUnanswered(false);
    await online();
    await waitFor(() => expect(notices()).toHaveLength(1));
    await act(async () => { w.fake.signInAs(null); });
    expect(notices()).toEqual([]);
    await act(async () => { w.fake.signInAs(w.other); });
    expect(notices()).toEqual([]);
    await act(async () => { w.fake.signInAs(w.me); });
    await idle();
    expect(notices()).toEqual([]);
  });

  test('refused after its form was left: the notice gives the server\'s sentence', async () => {
    const w = world();
    const p = open(w);
    vi.spyOn(w.fake, 'post').mockImplementationOnce(async () => { await new Promise((r) => { setTimeout(r, 50); }); return { ok: false, error: 'this thread is locked' }; });
    await type(p.user, w.one, 'hello');
    await p.user.click(go(w.one));
    await p.user.click(toggle(1));
    await waitFor(() => expect(notices()).toEqual([`${DIDNT} | This thread is locked. It is kept. | /t/${w.one}`]));
  });

  test('a form left while asking finds the older one did not land and sends: no notice says otherwise', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, false);
    const free = holdSettle(w);
    await p.user.click(go(w.one));
    await p.user.click(toggle(1));
    await free();
    expect(await posts(w)).toEqual(['hello']);
    expect(notices()).toEqual([]);
    expect(readDraft(draftKey(w.me, w.one))).toBeNull();
  });

  test('after a reload, the page tells it without the form, and the draft is as it was', async () => {
    const w = world();
    const first = open(w);
    await lose(w, first, false);
    cleanup();
    open(w, { api: { ...w.fake }, shown: [] });
    await waitFor(() => expect(notices()).toEqual([`${DIDNT} | It is kept. | /t/${w.one}`]));
  });
});

/** A press another tab is still sending, as it lands on the server and in the device's store. */
async function otherTabSending(w: World, body: string) {
  let press: { request: string; action: string; at: number } | undefined;
  const off = w.fake.onPress((p) => { press = p; });
  await w.fake.post(w.one, w.mine, body, null);
  off();
  const key = `kb-draft:${w.me}:press:${press!.request}`;
  const note = { draft: draftKey(w.me, w.one), text: body, poll: null, words: 'reply', way: null };
  localStorage.setItem(key, JSON.stringify({ press, kind: 'words', about: `reply:${w.one}`, said: body, note, out: true }));
  await act(async () => { fireEvent(window, new StorageEvent('storage', { key })); });
  return async () => { localStorage.removeItem(key); await act(async () => { fireEvent(window, new StorageEvent('storage', { key })); }); };
}

describe('a press another tab finished', () => {
  test('is forgotten once nothing is written here: new words are sent with no second one said', async () => {
    const w = world();
    const p = open(w);
    await found(w.one);
    const done = await otherTabSending(w, 'from there');
    await done();
    await type(p.user, w.one, 'from here');
    await p.user.click(go(w.one));
    await waitFor(() => expect(box(w.one)).toHaveValue(''));
    expect(say(w.one)).toHaveTextContent('none');
    expect(await posts(w)).toEqual(['from there', 'from here']);
  });
});

describe('a form left while asking', () => {
  async function leftAsking(went: boolean, more: string, answer?: Answer<never>) {
    const w = world();
    const p = open(w);
    await lose(w, p, went);
    let free: () => Promise<void>;
    if (answer === undefined) free = holdSettle(w);
    else {
      let go_!: () => void;
      const gate = new Promise<void>((r) => { go_ = r; });
      vi.spyOn(w.fake, 'settle').mockImplementationOnce(async () => { await gate; return answer; });
      free = () => act(async () => { go_(); await new Promise((r) => { setTimeout(r, 20); }); });
    }
    if (more !== '') await p.user.type(box(w.one), more);
    await p.user.click(go(w.one));
    await p.user.click(toggle(1));
    await free();
    return { w, p };
  }
  const offline: Answer<never> = { ok: false, error: 'you are offline', notSent: true };

  test('with words the older press did not carry, which landed: the notice says these did not go through', async () => {
    const { w } = await leftAsking(true, ' more');
    await waitFor(() => expect(notices()).toEqual([`${DIDNT} | It is kept. | /t/${w.one}`]));
    expect(await posts(w)).toEqual(['hello']);
  });

  test.each([['lost', lost], ['offline', offline]])('with other words and no answer to the asking (%s): told, with no reason', async (_how, answer) => {
    const { w } = await leftAsking(false, ' more', answer);
    await waitFor(() => expect(notices()).toEqual([`${DIDNT} | It is kept. | /t/${w.one}`]));
  });

  test.each([['lost', lost], ['offline', offline]])('with the same words and no answer to the asking (%s): nothing is told', async (_how, answer) => {
    await leftAsking(false, '', answer);
    await idle();
    expect(notices()).toEqual([]);
  });
});

describe('one notice for one thing', () => {
  test('a newer one takes the older one\'s place', async () => {
    const w = world();
    open(w, { shown: [] });
    const note = { draft: null, text: 'x', poll: null, words: 'reply' as const, way: null };
    await act(async () => {
      const hub = words(w.fake, w.me);
      hub.left(`reply:${w.one}`, note, 'first reason');
      hub.left(`reply:${w.two}`, note, 'other reason');
      hub.left(`reply:${w.one}`, note, 'second reason');
    });
    await waitFor(() => expect(notices()).toEqual([`${DIDNT} | Other reason. | `, `${DIDNT} | Second reason. | `]));
  });
});

describe('a form that is mounted and not on the screen', () => {
  const hide = (thread: Id) => within(form(thread)!).getByRole('button', { name: 'hide' });

  test('nothing came of it: a notice tells, and goes when the form comes back, which says so', async () => {
    const w = world();
    const p = open(w);
    await lose(w, p, false);
    await p.user.click(hide(w.one));
    await online();
    await waitFor(() => expect(notices()).toEqual([`${DIDNT} | It is kept. | /t/${w.one}`]));
    await p.user.click(hide(w.one));
    await waitFor(() => expect(notices()).toEqual([]));
    expect(say(w.one)).toHaveTextContent('nothing');
  });

  test('refused while off the screen: the notice gives the reason as the form words it', async () => {
    const w = world();
    const p = open(w);
    let free!: () => void;
    const gate = new Promise<void>((r) => { free = r; });
    vi.spyOn(w.fake, 'post').mockImplementationOnce(async () => { await gate; return { ok: false, error: 'is too long', field: 'body' }; });
    await type(p.user, w.one, 'hello');
    await p.user.click(go(w.one));
    await p.user.click(hide(w.one));
    await act(async () => { free(); await new Promise((r) => { setTimeout(r, 20); }); });
    await waitFor(() => expect(notices()).toEqual([`${DIDNT} | The body is too long. It is kept. | /t/${w.one}`]));
    await p.user.click(hide(w.one));
    await waitFor(() => expect(notices()).toEqual([]));
    expect(refusal(w.one)).toHaveTextContent('is too long');
  });
});
