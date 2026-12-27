/**
 * A card's form whose play got no answer (docs/plans/2026-12-24-one-press-plan.md, Task 4): what it keeps, what the next press does, and what the page
 * says once it has asked what came of it. The words must never be lost, and a press must never be played twice unwarned.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act, Answer, Session } from '../data/api.ts';
import { clearLeft, leftKey, readLeft, saysOf, writeLeft } from './left-form.ts';
import { open, page, resetKept, restoreKept, settle, shut, type Form, type Page } from './test-kept.tsx';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(resetKept);
afterEach(restoreKept);

const SAFE = "Playing it again is safe: it won't go through twice.";
const NOANSWER = 'No answer came back for your Note.';
const KEPT = 'What you filled in is kept.';
const SECOND = 'That play landed, so playing this makes a second one.';
const DIDNT = "Your Note didn't go through.";
const BACK = 'What you filled in last time is back.';

const message = (form: Form) => form.getByRole('textbox', { name: 'Your message' });
const button = (form: Form) => form.getByRole('button', { name: /^(?:Play as|Set face down)/u });
const click = async (p: Page, form: Form) => { await waitFor(() => expect(button(form)).toBeEnabled()); await p.user.click(button(form)); await settle(); };
const dialog = () => screen.getByRole('dialog');
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
const notices = () => screen.queryAllByRole('article').map((n) => `${n.querySelector('.kb-toast-line')!.textContent}|${n.querySelector('.kb-toast-detail')?.textContent ?? ''}`);
const online = async () => { await act(async () => { window.dispatchEvent(new Event('online')); }); await settle(); };
const plays = async (p: Page, post = p.theirs) => (await p.fake.postPlays([post])).plays.length;
const key = (p: Page, mask = p.pipe, card = 'note', target = p.theirs) => leftKey(p.me, mask, card, target);
const draft = (p: Page, k = key(p)) => readLeft(k)?.message ?? null;
const entries = () => Object.keys(localStorage).filter((k) => k.includes(':press:'));

/** A Note on the other's post with `words`, whose answer is lost; its form stays open. */
async function lost(went: boolean, words = 'typed words', before?: (p: Page) => Promise<void> | void) {
  const p = await page();
  await before?.(p);
  const form = await open(p, 'note', 'theirs');
  if (words !== '') await p.user.type(message(form), words);
  p.fake.seed.loseNextAnswer(went);
  await click(p, form);
  await waitFor(() => expect(dialog()).toHaveTextContent(NOANSWER));
  return { p, form };
}

/** The next playCard is made at once and its answer held: `give` hands it over. */
function hold(p: Page) {
  const real = p.fake.playCard.bind(p.fake) as (...a: unknown[]) => Promise<Answer<Act>>;
  let give!: () => void;
  const gate = new Promise<void>((r) => { give = r; });
  vi.spyOn(p.fake, 'playCard').mockImplementationOnce(((...a: unknown[]) => { const made = real(...a); return gate.then(() => made); }) as never);
  return async () => { await act(async () => { give(); }); await settle(); };
}

/** A Note whose form is left while its answer is out, then lost. */
async function left(went: boolean, words = 'typed words') {
  const p = await page();
  const form = await open(p, 'note', 'theirs');
  if (words !== '') await p.user.type(message(form), words);
  p.fake.seed.loseNextAnswer(went);
  const give = hold(p);
  await click(p, form);
  await shut(p);
  await give();
  return p;
}

/** Reloads the page in the middle of a press with `typed words`, made `age` ms ago. */
async function reloaded(p: Page, went: boolean, age: number) {
  const form = await open(p, 'note', 'theirs');
  await p.user.type(message(form), 'typed words');
  const real = p.fake.playCard.bind(p.fake) as (...a: unknown[]) => Promise<Answer<Act>>;
  p.fake.seed.loseNextAnswer(went);
  vi.spyOn(p.fake, 'playCard').mockImplementationOnce(((...a: unknown[]) => { void real(...a); return new Promise(() => {}); }) as never);
  await click(p, form);
  for (const k of entries()) {
    const entry = JSON.parse(localStorage.getItem(k)!);
    localStorage.setItem(k, JSON.stringify({ ...entry, press: { ...entry.press, at: entry.press.at - age } }));
  }
  expect(draft(p)).toBeNull();
  await p.reload();
  await settle();
  return p;
}

/** A card that replies, its form filled in: its next answer is lost, and asking finds that a trap caught it. */
async function caughtLost(p: Page) {
  const real = p.fake.settle.bind(p.fake);
  vi.spyOn(p.fake, 'settle').mockImplementation(async (press) => {
    const a = await real(press);
    if (!a.ok || a.value.did !== 'landed') return a;
    const act = a.value.value as Act;
    return { ok: true, value: { did: 'landed', value: { ...act, payload: { ...act.payload, caught: 'a-set' } } } };
  });
  const form = await open(p, 'cutter', 'theirs');
  await p.user.type(form.getByRole('textbox', { name: 'Your reply' }), 'Excuse me.');
  p.fake.seed.loseNextAnswer(true);
  return form;
}

/** What the page hears of the session from here on, by hand: `away` signed in with no account, `back` as it was. */
async function sessions(p: Page) {
  const heard = new Set<(s: Session) => void>();
  p.fake.onSession = (fn) => { heard.add(fn); return () => { heard.delete(fn); }; };
  const was = await p.fake.session();
  const say = async (s: Session) => { await act(async () => { for (const fn of [...heard]) fn(s); }); await settle(); };
  return { away: () => say({ signedIn: true, account: null, bar: null, conductAccepted: true }), back: () => say(was) };
}

describe('the form that got no answer', () => {
  test('says so, keeps its words as the draft, follows them, and they are back after it is closed', async () => {
    const { p, form } = await lost(false);
    expect(dialog()).toHaveTextContent(`${NOANSWER} ${KEPT} ${SAFE}`);
    expect(draft(p)).toBe('typed words');
    await p.user.type(message(form), '!');
    expect(draft(p)).toBe('typed words!');
    await shut(p);
    const next = await open(p, 'note', 'theirs');
    expect(message(next)).toHaveValue('typed words!');
    expect(dialog()).toHaveTextContent(`${BACK} ${SAFE}`);
    expect(dialog()).not.toHaveTextContent(NOANSWER);
  });

  test('with nothing filled in, a form opened again says there was no answer, without saying anything is kept', async () => {
    const { p } = await lost(false, '');
    await shut(p);
    await open(p, 'note', 'theirs');
    expect(dialog()).toHaveTextContent(`${NOANSWER} ${SAFE}`);
    expect(dialog()).not.toHaveTextContent(KEPT);
  });

  test('the line never stands for another mask', async () => {
    const { p } = await lost(false);
    await act(async () => { p.now.player.setHudCharacter(p.lug); });
    expect(dialog()).not.toHaveTextContent(NOANSWER);
    expect(dialog()).not.toHaveTextContent(SAFE);
    await act(async () => { p.now.player.setHudCharacter(p.pipe); });
    expect(dialog()).toHaveTextContent(NOANSWER);
  });

  test.each([['the last of the wallet', (p: Page) => { p.fake.seed.wallet(p.me, 25); }], ['the last copy', (p: Page) => { p.fake.seed.cards(p.me, { note: 1 }); }]] as const)(
    'a play that took %s and landed is settled by pressing again, and plays once', async (_what, seed) => {
      const { p, form } = await lost(true, 'typed words', async (p) => { seed(p); await act(async () => { await p.now.player.refresh(); }); });
      await act(async () => { await p.now.player.refresh(); });
      await click(p, form);
      await closed();
      expect(await plays(p)).toBe(1);
      expect(entries()).toEqual([]);
      expect(draft(p)).toBeNull();
    });

  test('a play the wallet no longer covers, and that did not land, says it did not go through and sends nothing', async () => {
    const { p, form } = await lost(false);
    p.fake.seed.wallet(p.me, 0);
    await act(async () => { await p.now.player.refresh(); });
    const sent = vi.spyOn(p.fake, 'playCard');
    await click(p, form);
    expect(dialog()).toHaveTextContent(`${DIDNT} ${KEPT}`);
    expect(sent).not.toHaveBeenCalled();
    expect(message(form)).toHaveValue('typed words');
    expect(draft(p)).toBe('typed words');
  });

  test('one found not to have landed is asked after once, though the play sent then is refused', async () => {
    const { p, form } = await lost(false);
    const asked = vi.spyOn(p.fake, 'settle');
    vi.spyOn(p.fake, 'playCard').mockResolvedValueOnce({ ok: false, error: 'Not just now.' });
    await click(p, form);
    await waitFor(() => expect(dialog()).toHaveTextContent('Not just now.'));
    await click(p, form);
    await closed();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(await plays(p)).toBe(1);
  });

  test('two unanswered presses with the same words, one of which landed: the words stay for the other', async () => {
    const { p } = await lost(true);
    await shut(p);
    const k = entries()[0]!;
    const entry = JSON.parse(localStorage.getItem(k)!);
    localStorage.setItem(`${k}-twin`, JSON.stringify({ ...entry, press: { ...entry.press, request: `${entry.press.request}-twin`, at: entry.press.at + 1 }, out: true }));
    await online();
    expect(draft(p)).toBe('typed words');
  });

  test('words changed in another tab are not cleared when the press lands', async () => {
    const { p } = await lost(true);
    await shut(p);
    writeLeft(key(p), { ...readLeft(key(p))!, message: 'other tab words' });
    await online();
    expect(draft(p)).toBe('other tab words');
    expect(notices()).toContain('Your Note went through|');
  });

  test('switching to set face down after a loss is a change: nothing is set, and it says the play landed', async () => {
    const p = await page();
    const form = await open(p, 'note', 'mine');
    await p.user.type(message(form), 'typed words');
    p.fake.seed.loseNextAnswer(true);
    await click(p, form);
    await p.user.click(form.getByRole('radio', { name: 'Set face down' }).closest('label')!);
    const set = vi.spyOn(p.fake, 'setCard');
    await click(p, form);
    expect(dialog()).toHaveTextContent(SECOND);
    expect(set).not.toHaveBeenCalled();
    await click(p, form);
    expect(set).toHaveBeenCalledTimes(1);
  });

  test('words typed while the older press is being settled are not taken by the play: it carries what was there at the press, and they stay', async () => {
    const { p, form } = await lost(false);
    const give = holdSettling(p);
    const sent = vi.spyOn(p.fake, 'playCard');
    await click(p, form);
    await p.user.type(message(form), ' and more');
    await give();
    expect(sent).toHaveBeenCalledTimes(1);
    expect(sent.mock.calls[0]![4]).toBe('typed words');
    expect(await plays(p)).toBe(1);
    expect(draft(p)).toBe('typed words and more');
  });

  test('two older presses, the first found to have come to nothing and the second not answered, the form left meanwhile: the notice is the second\'s, and goes when that one is answered', async () => {
    const { p, form } = await lost(true);
    const k = entries()[0]!;
    const entry = JSON.parse(localStorage.getItem(k)!);
    await act(async () => {
      localStorage.setItem(`${k}-twin`, JSON.stringify({ ...entry, press: { ...entry.press, request: `${entry.press.request}-twin`, at: entry.press.at - 1 } }));
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });
    let give!: () => void;
    const gate = new Promise<void>((r) => { give = r; });
    const real = p.fake.settle.bind(p.fake);
    const asked = vi.spyOn(p.fake, 'settle')
      .mockImplementationOnce((press) => real(press))
      .mockImplementationOnce(async () => { await gate; throw new Error('lost'); });
    await click(p, form);
    expect(asked.mock.calls.map(([press]) => press.request)).toEqual([`${entry.press.request}-twin`, entry.press.request]);
    await shut(p);
    await act(async () => { give(); });
    await settle();
    expect(notices()).toEqual([`No answer came back for your Note|${KEPT} ${SAFE}`]);
    await online();
    await waitFor(() => expect(notices()).toEqual(['Your Note went through|']));
  });

  test('offline, nothing is sent, the refusal says so, and the unanswered words stand', async () => {
    const { p, form } = await lost(false);
    vi.spyOn(p.fake, 'settle').mockResolvedValue({ ok: false, error: "You're offline, so this was not sent.", notSent: true });
    const sent = vi.spyOn(p.fake, 'playCard');
    await click(p, form);
    expect(within(dialog()).getByRole('alert')).toHaveTextContent("You're offline, so this was not sent.");
    expect(dialog()).toHaveTextContent(NOANSWER);
    expect(sent).not.toHaveBeenCalled();
    expect(draft(p)).toBe('typed words');
  });

  test('no answer to the settling either: nothing is sent', async () => {
    const { p, form } = await lost(false);
    vi.spyOn(p.fake, 'settle').mockRejectedValue(new Error('lost'));
    const sent = vi.spyOn(p.fake, 'playCard');
    await click(p, form);
    expect(sent).not.toHaveBeenCalled();
    expect(dialog()).toHaveTextContent(NOANSWER);
    expect(message(form)).toHaveValue('typed words');
  });

  test('playing the kept words clears them, and so does Clear', async () => {
    const { p } = await lost(false);
    await shut(p);
    const next = await open(p, 'note', 'theirs');
    await p.user.click(next.getByRole('button', { name: 'Clear' }));
    expect(draft(p)).toBeNull();
    await shut(p);
    const again = await lostAgain(p);
    await click(p, again);
    await closed();
    expect(draft(p)).toBeNull();
  });
});

const reopened = async (p: Page) => { await shut(p); return open(p, 'note', 'theirs'); };
async function lostAgain(p: Page) {
  const form = await open(p, 'note', 'theirs');
  await p.user.type(message(form), 'more words');
  p.fake.seed.loseNextAnswer(false);
  await click(p, form);
  return form;
}

describe('a refused play', () => {
  test('keeps its words when the form is closed, and playing them clears them', async () => {
    const p = await page();
    const form = await open(p, 'note', 'theirs');
    await p.user.type(message(form), 'typed words');
    vi.spyOn(p.fake, 'playCard').mockResolvedValueOnce({ ok: false, error: 'the server says no' });
    await click(p, form);
    expect(draft(p)).toBe('typed words');
    await shut(p);
    const next = await open(p, 'note', 'theirs');
    expect(message(next)).toHaveValue('typed words');
    await click(p, next);
    await closed();
    expect(draft(p)).toBeNull();
  });
});

describe('when the page asks by itself, with a form open on the press', () => {
  test('one that landed, unchanged: the form closes as for a play, and the notice says it went through', async () => {
    const { p } = await lost(true);
    await online();
    await closed();
    await waitFor(() => expect(notices()).toEqual(['Your Note went through|']));
    expect(screen.getByRole('status', { name: 'Playing a card', hidden: true }).textContent).toMatch(/^Played Note/u);
    expect(draft(p)).toBeNull();
    expect(await plays(p)).toBe(1);
  });

  test('one that landed, the words changed since: it says so, gives no notice, and the next press plays them', async () => {
    const { p, form } = await lost(true);
    await p.user.type(message(form), ' and more');
    await online();
    expect(dialog()).toHaveTextContent(SECOND);
    expect(draft(p)).toBe('typed words and more');
    await click(p, form);
    await closed();
    expect(await plays(p)).toBe(2);
    expect(notices()).toEqual([]);
  });

  test('one that did not land: it says so, and that the words are kept', async () => {
    const { p, form } = await lost(false);
    await online();
    expect(dialog()).toHaveTextContent(`${DIDNT} ${KEPT}`);
    expect(dialog()).not.toHaveTextContent(SAFE);
    expect(message(form)).toHaveValue('typed words');
    expect(draft(p)).toBe('typed words');
    await shut(p);
    expect(notices()).toEqual([]);
  });

  test('a form left before, opened again: the landed notice takes the unanswered one\'s place', async () => {
    const p = await left(true);
    expect(notices()).toEqual([`No answer came back for your Note|${KEPT} ${SAFE}`]);
    await open(p, 'note', 'theirs');
    await online();
    await closed();
    await waitFor(() => expect(notices()).toEqual(['Your Note went through|']));
  });
});

describe('a press another tab settled', () => {
  const otherTabSettles = async () => { await act(async () => { for (const k of entries()) localStorage.removeItem(k); window.dispatchEvent(new StorageEvent('storage', { key: null })); }); await settle(); };
  /* This page asks as it hears of that, and gets no answer: the next press is what asks. */
  const unheardHere = (p: Page) => vi.spyOn(p.fake, 'settle').mockResolvedValueOnce({ ok: false, error: 'No answer came back.', uncertain: true });

  test('is asked after here at once: one that landed, unchanged, closes the form as for a play', async () => {
    const { p } = await lost(true);
    await otherTabSettles();
    await closed();
    expect(notices()).toEqual(['Your Note went through|']);
    expect(await plays(p)).toBe(1);
  });

  test('is still asked after by the form that showed it, and is not played twice', async () => {
    const { p, form } = await lost(true);
    const asked = unheardHere(p);
    await otherTabSettles();
    expect(asked).toHaveBeenCalledTimes(1);
    await click(p, form);
    await closed();
    expect(await plays(p)).toBe(1);
  });

  test('with words changed since, says it landed first', async () => {
    const { p, form } = await lost(true);
    unheardHere(p);
    await otherTabSettles();
    await p.user.type(message(form), ' and more');
    await click(p, form);
    expect(dialog()).toHaveTextContent(SECOND);
    expect(await plays(p)).toBe(1);
  });
});

describe('two forms of one card on one target, the older still being sent when the newer is played', () => {
  test.each([['had landed', true], ['had not landed', false]] as const)('the older is settled in its own time, when it %s', async (_how, went) => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'older words');
    p.fake.seed.loseNextAnswer(went);
    const give = hold(p);
    await click(p, first);
    await shut(p);
    const second = await open(p, 'note', 'theirs');
    await p.user.type(message(second), 'newer words');
    const asked = vi.spyOn(p.fake, 'settle');
    await click(p, second);
    await closed();
    expect(asked).not.toHaveBeenCalled();
    await give();
    expect(notices()).toEqual([`No answer came back for your Note|${KEPT} ${SAFE}`]);
    await online();
    expect(notices()).toEqual([went ? 'Your Note went through|' : `${DIDNT.slice(0, -1)}|${KEPT}`]);
    expect(await plays(p)).toBe(went ? 2 : 1);
    expect(draft(p)).toBe(went ? null : 'older words');
  });
});

describe('two presses with other words, the newer given up on first', () => {
  test.each([['had landed', true], ['had not landed', false]] as const)('the older one, which %s, takes nothing of the newer words', async (_how, went) => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'older words');
    p.fake.seed.loseNextAnswer(went);
    const give = hold(p);
    await click(p, first);
    await shut(p);
    const second = await open(p, 'note', 'theirs');
    await p.user.type(message(second), 'newer words');
    p.fake.seed.loseNextAnswer(false);
    await click(p, second);
    await shut(p);
    await give();
    expect(draft(p)).toBe('newer words');
    await online();
    await online();
    expect(draft(p)).toBe('newer words');
  });

  test('the older words come back where nothing newer stands in their place', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'older words');
    p.fake.seed.loseNextAnswer(false);
    const give = hold(p);
    await click(p, first);
    await shut(p);
    const second = await open(p, 'note', 'theirs');
    await p.user.type(message(second), 'newer words');
    await click(p, second);
    await closed();
    await give();
    await online();
    expect(draft(p)).toBe('older words');
  });
});

describe('a card that replies, caught by a trap, found by settling', () => {
  test('with the form open, says a trap caught it and keeps the reply', async () => {
    const p = await page();
    const form = await caughtLost(p);
    await p.user.click(form.getByRole('button', { name: 'Play as Pipewrench' }));
    await settle();
    await online();
    expect(dialog()).toHaveTextContent('Your reply was not posted.');
    expect(readLeft(key(p, p.pipe, 'cutter'))?.reply).toBe('Excuse me.');
  });

  test('with the form left, the notice says a trap caught it, and the reply is kept', async () => {
    const p = await page();
    const form = await caughtLost(p);
    const give = hold(p);
    await p.user.click(form.getByRole('button', { name: 'Play as Pipewrench' }));
    await shut(p);
    await give();
    await online();
    expect(notices()).toEqual(['Your Cutter was caught by a trap|It did nothing, and it cost you the card. Your reply was not posted, but what you filled in is kept.']);
    expect(readLeft(key(p, p.pipe, 'cutter'))?.reply).toBe('Excuse me.');
  });
});

describe('a card that replies, changed after a play a trap caught', () => {
  const CAUGHT = 'Caught by a trap. It did nothing. Your reply was not posted.';
  const reply = (form: Form) => form.getByRole('textbox', { name: 'Your reply' });
  const kept = (p: Page) => readLeft(key(p, p.pipe, 'cutter'))?.reply ?? null;
  const ask = async (p: Page, form: Form, by: string) => { if (by === 'the page asks') await online(); else await click(p, form); };

  test.each(['the page asks', 'Play is pressed'])('says a trap caught it, never that it landed, and the next press plays the new reply: %s', async (by) => {
    const p = await page();
    const form = await caughtLost(p);
    await click(p, form);
    await p.user.type(reply(form), ' Again.');
    const sent = vi.spyOn(p.fake, 'playCard');
    await ask(p, form, by);
    expect(dialog()).toHaveTextContent(CAUGHT);
    expect(dialog()).not.toHaveTextContent('landed');
    expect(sent).not.toHaveBeenCalled();
    expect(kept(p)).toBe('Excuse me. Again.');
    await click(p, form);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  test.each(['the page asks', 'Play is pressed'])('the reply it did not post is kept beside other words in a form opened since: %s', async (by) => {
    const p = await page();
    const first = await caughtLost(p);
    const give = hold(p);
    await click(p, first);
    await shut(p);
    const form = await open(p, 'cutter', 'theirs');
    await p.user.clear(reply(form));
    await p.user.type(reply(form), 'Other words.');
    await give();
    await ask(p, form, by);
    expect(dialog()).toHaveTextContent(CAUGHT);
    expect(dialog()).not.toHaveTextContent('landed');
    expect(kept(p)).toBe('Other words.');
    /* Once those are gone, the reply that waits under them is the draft. */
    const k = key(p, p.pipe, 'cutter');
    clearLeft(k, saysOf(readLeft(k)!));
    expect(kept(p)).toBe('Excuse me.');
  });
});

describe('a session read with no account for a moment, as an answer comes', () => {
  test('to the asking after a page reloaded mid-press: the words are kept, and the notice comes once the account is back', async () => {
    const p = await page();
    const now = await sessions(p);
    const give = holdSettling(p);
    await reloaded(p, false, 60_000);
    await now.away();
    await give();
    expect(entries()).toHaveLength(1);
    await now.back();
    await waitFor(() => expect(notices()).toEqual([`Your Note didn't go through|${KEPT}`]), { timeout: 8_000 });
    expect(draft(p)).toBe('typed words');
  });

  describe.each(['away as the answer comes', 'away and back before it'])('%s', (when) => {
    test.each([
      ['refused', `Your Note didn't go through|${KEPT}`, 'typed words'],
      ['landed', 'Your Note went through|', null],
      ['lost', 'Your Note went through|', null],
      ['caught', 'Your Cutter was caught by a trap|It did nothing, and it cost you the card. Your reply was not posted, but what you filled in is kept.', 'Excuse me.'],
    ] as const)('to the press itself, %s: it is asked after, and no words are lost', async (how, said, words) => {
      const p = await page();
      const now = await sessions(p);
      await p.reload();
      await settle();
      const api = p.now.api;
      const real = api.playCard.bind(api) as (...a: unknown[]) => Promise<Answer<Act>>;
      let give!: () => void;
      const gate = new Promise<void>((r) => { give = r; });
      vi.spyOn(api, 'playCard').mockImplementationOnce((async (...a: unknown[]) => {
        /* Sent, and its request known; the answer the page gets is the one the case names. */
        p.fake.seed.loseNextAnswer(how !== 'refused');
        const lostAnswer = await real(...a);
        await gate;
        if (how === 'refused') return { ok: false, error: 'the server says no' };
        if (how === 'lost') return lostAnswer;
        const made = (await p.fake.postPlays([p.theirs])).plays.at(-1)!;
        return { ok: true, value: how === 'caught' ? { ...made, payload: { ...made.payload, caught: 'a-set' } } : made };
      }) as never);
      const form = how === 'caught' ? await caughtLost({ ...p, fake: api } as Page) : await open(p, 'note', 'theirs');
      if (how !== 'caught') await p.user.type(message(form), 'typed words');
      await click(p, form);
      await now.away();
      if (when === 'away and back before it') await now.back();
      await act(async () => { give(); });
      await settle();
      if (when === 'away as the answer comes') await now.back();
      await waitFor(() => expect(notices()).toEqual([said]), { timeout: 8_000 });
      const left = readLeft(key(p, p.pipe, how === 'caught' ? 'cutter' : 'note'));
      expect((how === 'caught' ? left?.reply : left?.message) ?? null).toBe(words);
      expect(entries()).toEqual([]);
    });
  });
});

describe('Play pressed on other words while an older play is asked after', () => {
  const older = {
    /* The older play said nothing, so nothing was kept of it. */
    'an older play with no words, its form opened again': async (p: Page) => {
      const form = await open(p, 'note', 'theirs');
      p.fake.seed.loseNextAnswer(false);
      await click(p, form);
      await shut(p);
      return open(p, 'note', 'theirs');
    },
    'words cleared from the box, its form opened again': async (p: Page) => {
      const form = await open(p, 'note', 'theirs');
      await p.user.type(message(form), 'typed words');
      p.fake.seed.loseNextAnswer(false);
      await click(p, form);
      await shut(p);
      const again = await open(p, 'note', 'theirs');
      await p.user.clear(message(again));
      return again;
    },
    'words cleared from the box of the same form': async (p: Page) => {
      const form = await open(p, 'note', 'theirs');
      await p.user.type(message(form), 'typed words');
      p.fake.seed.loseNextAnswer(false);
      await click(p, form);
      await p.user.clear(message(form));
      return form;
    },
    'a draft let go in another tab': async (p: Page) => {
      const form = await open(p, 'note', 'theirs');
      await p.user.type(message(form), 'typed words');
      p.fake.seed.loseNextAnswer(false);
      await click(p, form);
      clearLeft(key(p), saysOf(readLeft(key(p))!));
      return form;
    },
  };

  test.each(Object.keys(older) as (keyof typeof older)[])('a page reloaded meanwhile has them back: %s', async (how) => {
    const p = await page();
    const form = await older[how](p);
    await p.user.type(message(form), 'NEW');
    const said = (message(form) as HTMLTextAreaElement).value;
    holdSettling(p);
    await click(p, form);
    expect(draft(p)).toBe(said);
    await p.reload();
    await settle();
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue(said);
  });

  test('a page reloaded meanwhile has the same words back, though another tab let go of the draft', async () => {
    const p = await page();
    const form = await older['a draft let go in another tab'](p);
    holdSettling(p);
    await click(p, form);
    await p.reload();
    await settle();
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('typed words');
  });

  test('an account gone for a moment meanwhile leaves them kept', async () => {
    const p = await page();
    const now = await sessions(p);
    await p.reload();
    await settle();
    const here = { ...p, fake: p.now.api } as Page;
    const form = await older['an older play with no words, its form opened again'](p);
    await p.user.type(message(form), 'NEW');
    const give = holdSettling(here);
    await click(p, form);
    await now.away();
    await now.back();
    await give();
    expect(draft(p)).toBe('NEW');
  });

  test('once they are played, nothing of them is kept', async () => {
    const p = await page();
    const form = await older['an older play with no words, its form opened again'](p);
    await p.user.type(message(form), 'NEW');
    await click(p, form);
    await closed();
    expect(await plays(p)).toBe(1);
    expect(draft(p)).toBeNull();
    expect(entries()).toEqual([]);
  });
});

describe('a form opened again and played while the first one waits on an older play', () => {
  /** `old` unanswered and not landed, then `words` played, its form left while the older one is asked after and opened again; `give` lets the asking go on. */
  async function waiting(words = 'NEW', p?: Page) {
    const on = p ?? await page();
    const first = await open(on, 'note', 'theirs');
    await on.user.type(message(first), 'old');
    on.fake.seed.loseNextAnswer(false);
    await click(on, first);
    await on.user.clear(message(first));
    await on.user.type(message(first), words);
    const give = holdSettling(on);
    const sent = vi.spyOn(on.fake, 'playCard');
    await click(on, first);
    await shut(on);
    const form = await open(on, 'note', 'theirs');
    expect(message(form)).toHaveValue(words);
    return { p: on, form, give, sent };
  }

  test('the same words: one play is made, and both are over', async () => {
    const { p, form, give, sent } = await waiting();
    await click(p, form);
    expect(sent).not.toHaveBeenCalled();
    await give();
    await closed();
    expect(sent).toHaveBeenCalledTimes(1);
    expect(await plays(p)).toBe(1);
    expect(draft(p)).toBeNull();
    expect(entries()).toEqual([]);
    expect(notices()).toEqual([]);
  });

  test('played once the older one is settled and the first is on its way: still one', async () => {
    const { p, form, give } = await waiting();
    const land = hold(p);
    await give();
    await click(p, form);
    await land();
    await closed();
    expect(await plays(p)).toBe(1);
  });

  test('other words: the first is played, and the form says another press makes a second one', async () => {
    const { p, form, give } = await waiting();
    await p.user.type(message(form), ' more');
    await click(p, form);
    await give();
    expect(await plays(p)).toBe(1);
    expect(dialog()).toHaveTextContent(SECOND);
    expect(draft(p)).toBe('NEW more');
    await click(p, form);
    await closed();
    expect(await plays(p)).toBe(2);
  });

  test('the first refused: the second is played, once', async () => {
    const { p, form, give, sent } = await waiting();
    sent.mockImplementationOnce(async () => ({ ok: false, error: 'the server says no' }));
    await click(p, form);
    await give();
    await closed();
    expect(sent).toHaveBeenCalledTimes(2);
    expect(await plays(p)).toBe(1);
  });

  test.each([true, false])('the first with no answer, landed %s: it is asked after, and there is one play', async (went) => {
    const { p, form, give } = await waiting();
    p.fake.seed.loseNextAnswer(went);
    await click(p, form);
    await give();
    await closed();
    expect(await plays(p)).toBe(1);
    expect(entries()).toEqual([]);
  });

  test('a third form waits on the second', async () => {
    const { p, form, give } = await waiting();
    await click(p, form);
    await shut(p);
    const third = await open(p, 'note', 'theirs');
    await click(p, third);
    await give();
    await closed();
    expect(await plays(p)).toBe(1);
  });

  describe('a Set of the same words went first, which carries none', () => {
    async function setFirst() {
      const p = await page();
      const first = await open(p, 'note', 'mine');
      await p.user.type(message(first), 'old');
      p.fake.seed.loseNextAnswer(false);
      await click(p, first);
      await p.user.clear(message(first));
      await p.user.type(message(first), 'NEW');
      await p.user.click(first.getByRole('radio', { name: 'Set face down' }).closest('label')!);
      const give = holdSettling(p);
      await click(p, first);
      await shut(p);
      const form = await open(p, 'note', 'mine');
      await p.user.click(form.getByRole('radio', { name: 'Play it now' }).closest('label')!);
      expect(message(form)).toHaveValue('NEW');
      await click(p, form);
      return { p, give, k: key(p, p.pipe, 'note', p.mine) };
    }

    test('the words are kept, with the form open and once it is closed', async () => {
      const { p, give, k } = await setFirst();
      await give();
      expect(await plays(p, p.mine)).toBe(1);
      expect(dialog()).toHaveTextContent(SECOND);
      expect(draft(p, k)).toBe('NEW');
      await shut(p);
      expect(message(await open(p, 'note', 'mine'))).toHaveValue('NEW');
    });

    test('the words are kept where the form was left', async () => {
      const { p, give, k } = await setFirst();
      await shut(p);
      await give();
      expect(await plays(p, p.mine)).toBe(1);
      expect(draft(p, k)).toBe('NEW');
      expect(notices()).toEqual([`Your Note went through|${KEPT}`]);
    });
  });

  describe('the older play had landed', () => {
    async function landedFirst() {
      const p = await page();
      const first = await open(p, 'note', 'theirs');
      await p.user.type(message(first), 'old');
      p.fake.seed.loseNextAnswer(true);
      await click(p, first);
      await p.user.clear(message(first));
      await p.user.type(message(first), 'NEW');
      const give = holdSettling(p);
      await click(p, first);
      await shut(p);
      const form = await open(p, 'note', 'theirs');
      await click(p, form);
      return { p, form, give };
    }

    test('the form says so, and the next press plays', async () => {
      const { p, form, give } = await landedFirst();
      await give();
      expect(await plays(p)).toBe(1);
      expect(dialog()).toHaveTextContent(SECOND);
      await click(p, form);
      await closed();
      expect(await plays(p)).toBe(2);
    });

    test('the older words put back play again too, as the form said', async () => {
      const { p, form, give } = await landedFirst();
      await give();
      await p.user.clear(message(form));
      await p.user.type(message(form), 'old');
      await click(p, form);
      await closed();
      expect(await plays(p)).toBe(2);
    });

    test('both forms left: one notice for the one play', async () => {
      const { p, give } = await landedFirst();
      await shut(p);
      await give();
      expect(await plays(p)).toBe(1);
      expect(notices()).toEqual([`Your Note went through|${KEPT}`]);
    });
  });

  test('signed out while a form waits, and in again: its play is not sent, and nothing is kept or told', async () => {
    const { p, form, give, sent } = await waiting();
    let refuse!: () => void;
    sent.mockImplementationOnce(() => new Promise((r) => { refuse = () => r({ ok: false, error: 'the server says no' }); }));
    await click(p, form);
    await shut(p);
    await give();
    expect(sent).toHaveBeenCalledTimes(1);
    await act(async () => { p.fake.signInAs(null); });
    await act(async () => { p.fake.signInAs(p.me); });
    await act(async () => { refuse(); });
    await settle();
    expect(sent).toHaveBeenCalledTimes(1);
    expect(notices()).toEqual([]);
    expect(Object.keys(localStorage).filter((k) => k.startsWith('kb-draft:'))).toEqual([]);
  });

  test('signed out while a form waits with other words, and in again, then the first lands: its words are not kept, and nothing is told', async () => {
    const { p, form, give } = await waiting();
    await p.user.type(message(form), ' more');
    await click(p, form);
    await shut(p);
    const land = hold(p);
    await give();
    await act(async () => { p.fake.signInAs(null); });
    await act(async () => { p.fake.signInAs(p.me); });
    await land();
    expect(notices()).toEqual([]);
    expect(Object.keys(localStorage).filter((k) => k.startsWith('kb-draft:'))).toEqual([]);
  });

  test('signed out while the older play is asked after, both forms left: nothing is sent, kept or told', async () => {
    const { p, form, give, sent } = await waiting();
    await click(p, form);
    await shut(p);
    await act(async () => { p.fake.signInAs(null); });
    await give();
    expect(sent).not.toHaveBeenCalled();
    expect(notices()).toEqual([]);
    expect(Object.keys(localStorage).filter((k) => k.startsWith('kb-draft:'))).toEqual([]);
  });

  test('a third form with the words of the first hears that they were played, past a second with others', async () => {
    const { p, form, give } = await waiting();
    await p.user.type(message(form), ' more');
    await click(p, form);
    await shut(p);
    const third = await open(p, 'note', 'theirs');
    await p.user.clear(message(third));
    await p.user.type(message(third), 'NEW');
    await click(p, third);
    await give();
    await closed();
    expect(await plays(p)).toBe(1);
    /* Play was pressed on these and they were not sent. */
    expect(draft(p)).toBe('NEW more');
  });

  test('a page reloaded meanwhile keeps the words, and has no press of them to ask after', async () => {
    const { p, form } = await waiting();
    await click(p, form);
    expect(entries()).toHaveLength(1);
    await p.reload();
    await settle();
    const again = await open(p, 'note', 'theirs');
    expect(message(again)).toHaveValue('NEW');
    await click(p, again);
    await closed();
    expect(await plays(p)).toBe(1);
  });

  test('a form of another post waits on nothing', async () => {
    const { p, give } = await waiting();
    await shut(p);
    const other = await open(p, 'note', 'mine');
    await click(p, other);
    await closed();
    expect(await plays(p, p.mine)).toBe(1);
    await give();
    expect(await plays(p)).toBe(1);
  });
});

describe('a page reloaded mid-press', () => {
  const midPress = async (went: boolean, age: number) => reloaded(await page(), went, age);

  test.each([['had landed', true], ['had not landed', false]] as const)('a form opened at once has the words back, and says playing again is safe (%s)', async (_how, went) => {
    const p = await midPress(went, 0);
    const form = await open(p, 'note', 'theirs');
    expect(message(form)).toHaveValue('typed words');
    expect(dialog()).toHaveTextContent(`${BACK} ${SAFE}`);
    await click(p, form);
    await closed();
    expect(await plays(p)).toBe(1);
    expect(draft(p)).toBeNull();
  });

  test.each([['had landed', true, 'Your Note went through|'], ['had not landed', false, `Your Note didn't go through|${KEPT}`]] as const)(
    'the page asks and a notice says what came of it (%s)', async (_how, went, said) => {
      const p = await midPress(went, 60_000);
      await waitFor(() => expect(notices()).toEqual([said]));
      expect(draft(p)).toBe(went ? null : 'typed words');
    });
});

describe('an older play refused after a newer one', () => {
  test('does not take the place of the newer words, and its own come back once those are played', async () => {
    const p = await page();
    let first!: (a: Answer<Act>) => void;
    vi.spyOn(p.fake, 'playCard')
      .mockImplementationOnce((() => new Promise((r) => { first = r as typeof first; })) as never)
      .mockResolvedValueOnce({ ok: false, error: 'the server says no' });
    const older = await open(p, 'note', 'theirs');
    await p.user.type(message(older), 'first words');
    await click(p, older);
    await shut(p);
    const newer = await open(p, 'note', 'theirs');
    await p.user.type(message(newer), 'second words');
    await click(p, newer);
    await shut(p);
    await act(async () => { first({ ok: false, error: 'the server says no' }); });
    await settle();
    expect(draft(p)).toBe('second words');
    expect(notices()).toEqual([`${DIDNT.slice(0, -1)}|You still have the card. The server says no. ${KEPT}`]);
    const form = await open(p, 'note', 'theirs');
    expect(message(form)).toHaveValue('second words');
    await click(p, form);
    await closed();
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('first words');
  });
});

describe('what the page finds, where the open form is not the one to say it', () => {
  test('a form open on another post says nothing of it: a notice does, and the play lands on its own post', async () => {
    const { p } = await lost(true);
    await shut(p);
    const add = vi.spyOn(p.plays, 'add');
    const form = await open(p, 'note', 'mine');
    await online();
    expect(dialog()).not.toHaveTextContent('went through');
    expect(dialog()).not.toHaveTextContent(SECOND);
    expect(message(form)).toHaveValue('');
    await shut(p);
    expect(notices()).toEqual(['Your Note went through|']);
    /* Told as one that arrived live, so it lands as a play just made does. */
    expect(add.mock.calls).toEqual([[[expect.objectContaining({ kind: 'card' })], { arrived: true }]]);
  });

  test('a form in the middle of its own press says nothing of an older one: a notice does', async () => {
    const p = await page();
    const form = await open(p, 'note', 'theirs');
    await p.user.type(message(form), 'words here');
    const give = hold(p);
    await click(p, form);
    const k = entries()[0]!;
    const entry = JSON.parse(localStorage.getItem(k)!);
    const says = JSON.stringify({ message: 'words there' });
    await act(async () => {
      localStorage.setItem(`${k}-tab`, JSON.stringify({ ...entry, said: says, note: { card: 'note', says }, press: { ...entry.press, request: `${entry.press.request}-tab` }, out: false }));
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });
    await online();
    expect(dialog()).not.toHaveTextContent(DIDNT);
    await give();
    await closed();
    expect(notices()).toEqual([`${DIDNT.slice(0, -1)}|`]);
    expect(await plays(p)).toBe(1);
  });
});

describe('a press another tab was closed on, with a form of the same open here', () => {
  test.each([['the page asks by itself', false], ['the form asks by its own Play', true]] as const)('its words are kept when it did not land: %s', async (_how, pressed) => {
    const { p, form } = await lost(false, 'words here');
    const k = entries()[0]!;
    const entry = JSON.parse(localStorage.getItem(k)!);
    const says = JSON.stringify({ message: 'words there' });
    const held = { ...readLeft(key(p))!, message: 'words there', at: 1 };
    await act(async () => {
      localStorage.setItem(`${k}-tab`, JSON.stringify({ ...entry, said: says, note: { ...entry.note, says, held }, press: { ...entry.press, request: `${entry.press.request}-tab`, at: entry.press.at - 60_000 }, out: true }));
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });
    if (pressed) { await click(p, form); await closed(); } else { await online(); await online(); await shut(p); }
    const next = await open(p, 'note', 'theirs');
    if (!pressed) {
      expect(message(next)).toHaveValue('words here');
      await p.user.click(next.getByRole('button', { name: 'Clear' }));
      await shut(p);
      await open(p, 'note', 'theirs');
    }
    expect(screen.getByRole('textbox', { name: 'Your message' })).toHaveValue('words there');
    expect(entries()).toEqual([]);
  });
});

describe('two refused plays that were out together', () => {
  /** Both forms left with their plays out: `refuse(n)` answers one. */
  async function twoOut() {
    const p = await page();
    const answers: ((a: Answer<Act>) => void)[] = [];
    const out = (() => new Promise((r) => { answers.push(r as never); })) as never;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce(out).mockImplementationOnce(out);
    for (const words of ['words one', 'words two']) {
      const form = await open(p, 'note', 'theirs');
      await p.user.type(message(form), words);
      await click(p, form);
      await shut(p);
    }
    return { p, refuse: async (n: number) => { await act(async () => { answers[n]!({ ok: false, error: 'the server says no' }); }); await settle(); } };
  }
  const refused = (kept: boolean) => `${DIDNT.slice(0, -1)}|You still have the card. The server says no.${kept ? ` ${KEPT}` : ''}`;

  test('the second refused with a form open on the first\'s words: a change there takes nothing of the second\'s, and the first\'s do not come back once played', async () => {
    const { p, refuse } = await twoOut();
    await refuse(0);
    const form = await open(p, 'note', 'theirs');
    expect(message(form)).toHaveValue('words one');
    await refuse(1);
    await p.user.type(message(form), '!');
    await click(p, form);
    await closed();
    const next = await open(p, 'note', 'theirs');
    expect(message(next)).toHaveValue('words two');
    await click(p, next);
    await closed();
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('');
  });

  test('played again and cleared while that play is out: its notice does not say they are kept, though others are', async () => {
    const { p, refuse } = await twoOut();
    await refuse(0);
    await refuse(1);
    let answer!: (a: Answer<Act>) => void;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce((() => new Promise((r) => { answer = r as typeof answer; })) as never);
    await click(p, await open(p, 'note', 'theirs'));
    await shut(p);
    const form = await open(p, 'note', 'theirs');
    await p.user.click(form.getByRole('button', { name: 'Clear' }));
    await shut(p);
    await act(async () => { answer({ ok: false, error: 'the server says no' }); });
    await settle();
    expect(notices()).toEqual([refused(true), refused(false), refused(false)]);
    expect(draft(p)).toBe('words one');
  });

  test('words another tab cleared, changed here: what waited under them is still kept', async () => {
    const { p, refuse } = await twoOut();
    await refuse(0);
    await refuse(1);
    const form = await open(p, 'note', 'theirs');
    expect(message(form)).toHaveValue('words two');
    clearLeft(key(p), saysOf(readLeft(key(p))!));
    expect(draft(p)).toBe('words one');
    await p.user.type(message(form), '!');
    await click(p, form);
    await closed();
    expect(draft(p)).toBe('words one');
  });

  test('a notice stops saying its words are kept once they are played, and the other\'s still does', async () => {
    const { p, refuse } = await twoOut();
    await refuse(0);
    await refuse(1);
    expect(notices()).toEqual([refused(true), refused(true)]);
    const form = await open(p, 'note', 'theirs');
    await click(p, form);
    await closed();
    expect(notices()).toEqual([refused(true), refused(false)]);
  });
});

describe('words kept by the build before', () => {
  test('still say to look first, and go when a play of them lands', async () => {
    const p = await page();
    writeLeft(key(p), { message: 'old words', reply: '', gift: null, when: { says: '', passage: '', mode: 'anyone', who: [] }, thread: null, faceDown: false, unheard: ['0.5'] });
    const form = await open(p, 'note', 'theirs');
    expect(dialog()).toHaveTextContent(`${BACK} Look on Gloomba's post #1 first: that play may have landed.`);
    await click(p, form);
    await closed();
    expect(draft(p)).toBeNull();
  });
});

describe('a notice that says the words are kept', () => {
  test('stops saying it when they are cleared or played in another tab', async () => {
    const p = await left(false);
    expect(notices()).toEqual([`No answer came back for your Note|${KEPT} ${SAFE}`]);
    await act(async () => { localStorage.removeItem(key(p)); window.dispatchEvent(new StorageEvent('storage', { key: key(p), newValue: null })); });
    expect(notices()).toEqual([`No answer came back for your Note|${SAFE}`]);
  });
});

describe('two older plays, the first landed and the second still with no answer', () => {
  async function both() {
    const { p } = await lost(true, 'first');
    await shut(p);
    const [k] = entries();
    const entry = JSON.parse(localStorage.getItem(k!)!);
    const other = { ...entry, press: { ...entry.press, request: `${entry.press.request}-b`, at: entry.press.at + 1 }, said: 'other', note: { ...entry.note, says: 'other' } };
    localStorage.setItem(`${k}-b`, JSON.stringify(other));
    const real = p.fake.settle.bind(p.fake);
    vi.spyOn(p.fake, 'settle').mockImplementation(async (press) => { if (press.request === other.press.request) throw new Error('lost'); return real(press); });
    const form = await open(p, 'note', 'theirs');
    await p.user.clear(message(form));
    await p.user.type(message(form), 'NEW');
    return { p, form };
  }

  test('the form says the first landed, plays nothing and keeps the words', async () => {
    const { p, form } = await both();
    await click(p, form);
    expect(await plays(p)).toBe(1);
    expect(dialog()).toHaveTextContent(SECOND);
    expect(draft(p)).toBe('NEW');
    expect(entries()).toHaveLength(1);
  });

  test('its form left, a notice says each', async () => {
    const { p, form } = await both();
    const give = holdSettling(p);
    await click(p, form);
    await shut(p);
    await give();
    const said = notices();
    expect(said).toContain(`Your Note went through|${KEPT}`);
    expect(said).toContain(`No answer came back for your Note|${KEPT} ${SAFE}`);
    expect(draft(p)).toBe('NEW');
  });

  test('its form left, then signed out while the page reads the one that landed: nothing is kept or told', async () => {
    const { p, form } = await both();
    const give = holdSettling(p);
    await click(p, form);
    await shut(p);
    let read!: () => void;
    const reading = new Promise<void>((r) => { read = r; });
    const wallet = p.fake.wallet.bind(p.fake);
    vi.spyOn(p.fake, 'wallet').mockImplementation(async () => { await reading; return wallet(); });
    await give();
    await act(async () => { p.fake.signInAs(null); });
    await act(async () => { p.fake.signInAs(p.me); });
    await act(async () => { read(); });
    await settle();
    expect(notices()).toEqual([]);
    expect(Object.keys(localStorage).filter((k) => k.startsWith('kb-draft:'))).toEqual([]);
  });
});

describe('the account changes while the page waits', () => {
  test.each([true, false])('for the press itself, gone through %s: nothing is told or written for either account', async (went) => {
    const p = await page();
    const form = await open(p, 'note', 'theirs');
    await p.user.type(message(form), 'typed words');
    p.fake.seed.loseNextAnswer(went);
    const give = hold(p);
    await click(p, form);
    await act(async () => { p.fake.signInAs(p.fake.seed.account('third')); });
    await give();
    expect(notices()).toEqual([]);
    /* The change of account dropped the old one's drafts and presses; the late answer brings none back. */
    expect(Object.keys(localStorage).filter((k) => k.startsWith('kb-draft:'))).toEqual([]);
  });

  test.each(['signed out', 'signed out and in again'])('for a play whose form was left, then refused: nothing is told or kept (%s)', async (how) => {
    const p = await page();
    const form = await open(p, 'note', 'theirs');
    await p.user.type(message(form), 'typed words');
    let refuse!: () => void;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce(() => new Promise((r) => { refuse = () => r({ ok: false, error: 'the server says no' }); }));
    await click(p, form);
    await shut(p);
    await act(async () => { p.fake.signInAs(null); });
    if (how === 'signed out and in again') await act(async () => { p.fake.signInAs(p.me); });
    await act(async () => { refuse(); });
    await settle();
    expect(notices()).toEqual([]);
    expect(Object.keys(localStorage).filter((k) => k.startsWith('kb-draft:'))).toEqual([]);
  });

  test.each(['refused', 'caught'])('for what a left form still reads once its play is %s: nothing is told or kept', async (how) => {
    const p = await page();
    const form = await open(p, how === 'caught' ? 'cutter' : 'note', 'theirs');
    await p.user.type(how === 'caught' ? form.getByRole('textbox', { name: 'Your reply' }) : message(form), 'typed words');
    const real = p.fake.playCard.bind(p.fake) as (...a: unknown[]) => Promise<Answer<Act>>;
    let answer!: () => void;
    const gate = new Promise<void>((r) => { answer = r; });
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce((async (...a: unknown[]) => {
      if (how === 'refused') { await gate; return { ok: false, error: 'the server says no' }; }
      const made = await real(...a);
      await gate;
      return made.ok ? { ok: true, value: { ...made.value, payload: { ...made.value.payload, caught: 'a-set' } } } : made;
    }) as never);
    await click(p, form);
    await shut(p);
    let read!: () => void;
    const reading = new Promise<void>((r) => { read = r; });
    const wallet = p.fake.wallet.bind(p.fake);
    vi.spyOn(p.fake, 'wallet').mockImplementation(async () => { await reading; return wallet(); });
    await act(async () => { answer(); });
    await settle();
    await act(async () => { p.fake.signInAs(null); });
    await act(async () => { p.fake.signInAs(p.me); });
    await act(async () => { read(); });
    await settle();
    expect(notices()).toEqual([]);
    expect(Object.keys(localStorage).filter((k) => k.startsWith('kb-draft:'))).toEqual([]);
  });

  test('for a settling a press asked for: nothing is sent, told or kept', async () => {
    const { p, form } = await lost(true);
    const give = holdSettling(p);
    const sent = vi.spyOn(p.fake, 'playCard');
    await click(p, form);
    await act(async () => { p.fake.signInAs(p.fake.seed.account('third')); });
    await give();
    expect(sent).not.toHaveBeenCalled();
    expect(notices()).toEqual([]);
    expect(Object.keys(localStorage).filter((k) => k.startsWith('kb-draft:'))).toEqual([]);
  });

  test('for a settling the page asked for: nothing is told or kept', async () => {
    const p = await left(false);
    const give = holdSettling(p);
    await online();
    await act(async () => { p.fake.signInAs(p.fake.seed.account('third')); });
    await give();
    expect(notices()).toEqual([]);
    expect(Object.keys(localStorage).filter((k) => k.startsWith('kb-draft:'))).toEqual([]);
  });
});

/** The next settling waits for what this returns, and then goes on, or is lost too. */
function holdSettling(p: Page, answered = true) {
  let give!: () => void;
  const gate = new Promise<void>((r) => { give = r; });
  const real = p.fake.settle.bind(p.fake);
  vi.spyOn(p.fake, 'settle').mockImplementationOnce(async (press) => { await gate; if (!answered) throw new Error('lost'); return real(press); });
  return async () => { await act(async () => { give(); }); await settle(); };
}

describe('a Set by the post\'s mask with no answer, then played now by the mask in the HUD', () => {
  async function setLost(p: Page) {
    const form = await open(p, 'note', 'mine', true);
    p.fake.seed.loseNextAnswer(true);
    await click(p, form);
    await waitFor(() => expect(dialog()).toHaveTextContent(NOANSWER));
    return form;
  }

  test.each([['in the same form', false], ['in a form opened again', true]] as const)('%s: the Set is asked after first, and nothing is played unwarned', async (_how, again) => {
    const p = await page();
    await act(async () => { p.now.player.setHudCharacter(p.lug); });
    let form = await setLost(p);
    if (again) { await shut(p); form = await open(p, 'note', 'mine'); } else await p.user.click(form.getByRole('radio', { name: 'Play it now' }).closest('label')!);
    const sent = vi.spyOn(p.fake, 'playCard');
    await click(p, form);
    expect(dialog()).toHaveTextContent(SECOND);
    expect(sent).not.toHaveBeenCalled();
    await click(p, form);
    expect(sent).toHaveBeenCalledTimes(1);
  });
});

describe('words typed after a press that carried none', () => {
  test('are kept when the form is closed', async () => {
    const { p, form } = await lost(false, '');
    await p.user.type(message(form), 'new words');
    expect(dialog()).toHaveTextContent(`${NOANSWER} ${KEPT} ${SAFE}`);
    await shut(p);
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('new words');
  });

  test('do not take the place of an older press\'s, kept meanwhile: those come back once these are played', async () => {
    const p = await page();
    const older = await open(p, 'note', 'theirs');
    await p.user.type(message(older), 'older words');
    p.fake.seed.loseNextAnswer(false);
    const give = hold(p);
    await click(p, older);
    await shut(p);
    const form = await open(p, 'note', 'theirs');
    p.fake.seed.loseNextAnswer(false);
    await click(p, form);
    await waitFor(() => expect(dialog()).toHaveTextContent(NOANSWER));
    await give();
    expect(draft(p)).toBe('older words');
    await p.user.type(message(form), 'new words');
    expect(draft(p)).toBe('new words');
    await click(p, form);
    await closed();
    expect(await plays(p)).toBe(1);
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('older words');
  });

  test('do not lose what another tab kept meanwhile', async () => {
    const { p, form } = await lost(false, '');
    writeLeft(key(p), { message: 'other tab words', reply: '', gift: null, when: { says: '', passage: '', mode: 'anyone', who: [] }, thread: null, faceDown: false, unheard: [] });
    await p.user.type(message(form), 'x');
    expect(draft(p)).toBe('x');
    await p.user.click((await reopened(p)).getByRole('button', { name: 'Clear' }));
    expect(message(await reopened(p))).toHaveValue('other tab words');
  });

  test('are kept when the first play is found to have landed, and so are those typed after that', async () => {
    const { p, form } = await lost(true, '');
    await p.user.type(message(form), 'new words');
    await click(p, form);
    expect(dialog()).toHaveTextContent(SECOND);
    await p.user.type(message(form), '!');
    await shut(p);
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('new words!');
  });
});

describe('a page closed mid-press, with other words kept since that press', () => {
  test('the later words stay', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'older words');
    const real = p.fake.playCard.bind(p.fake) as (...a: unknown[]) => Promise<Answer<Act>>;
    vi.spyOn(p.fake, 'playCard')
      .mockImplementationOnce(((...a: unknown[]) => { void real(...a); return new Promise(() => {}); }) as never)
      .mockResolvedValueOnce({ ok: false, error: 'the server says no' });
    await click(p, first);
    await shut(p);
    const second = await open(p, 'note', 'theirs');
    await p.user.type(message(second), 'newer words');
    await click(p, second);
    expect(draft(p)).toBe('newer words');
    await shut(p);
    await p.reload();
    await settle();
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('newer words');
  });

  /** Two plays are out, the older one's form left first; `first` answers the older one, and the newer is never answered. */
  async function bothOut() {
    const p = await page();
    const real = p.fake.playCard.bind(p.fake) as (...a: unknown[]) => Promise<Answer<Act>>;
    let first!: (a: Answer<Act>) => void;
    vi.spyOn(p.fake, 'playCard')
      .mockImplementationOnce((() => new Promise((r) => { first = r as typeof first; })) as never)
      .mockImplementationOnce(((...a: unknown[]) => { p.fake.seed.loseNextAnswer(false); void real(...a).catch(() => {}); return new Promise(() => {}); }) as never);
    const older = await open(p, 'note', 'theirs');
    await p.user.type(message(older), 'first words');
    await click(p, older);
    await shut(p);
    const newer = await open(p, 'note', 'theirs');
    await p.user.type(message(newer), 'second words');
    await click(p, newer);
    return { p, refuse: async () => { await act(async () => { first({ ok: false, error: 'the server says no' }); }); await settle(); } };
  }

  test('an older play refused after them does not take their place', async () => {
    const { p, refuse } = await bothOut();
    await refuse();
    await p.reload();
    await settle();
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('second words');
  });

  test('words kept before the press give way to those it carried', async () => {
    const p = await page();
    writeLeft(key(p), { message: 'before', reply: '', gift: null, when: { says: '', passage: '', mode: 'anyone', who: [] }, thread: null, faceDown: false, unheard: [] });
    const form = await open(p, 'note', 'theirs');
    await act(async () => { localStorage.setItem(key(p), JSON.stringify({ ...readLeft(key(p))!, message: 'before, in another tab' })); });
    const real = p.fake.playCard.bind(p.fake) as (...a: unknown[]) => Promise<Answer<Act>>;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce(((...a: unknown[]) => { void real(...a); return new Promise(() => {}); }) as never);
    await click(p, form);
    await p.reload();
    await settle();
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('before');
  });
});

describe('a press that cannot be made any more', () => {
  test('with the words changed, still asks: the play that took the last of the wallet landed', async () => {
    const { p, form } = await lost(true, 'typed words', async (p) => { p.fake.seed.wallet(p.me, 25); await act(async () => { await p.now.player.refresh(); }); });
    await act(async () => { await p.now.player.refresh(); });
    await p.user.type(message(form), ' and more');
    await click(p, form);
    /* No second one can be made here, so the form does not say that playing makes one; it still says why Play is off. */
    expect(within(dialog()).getByRole('status', { name: 'What came of your press' }).textContent).toBe(`Your Note went through. ${KEPT}`);
    expect(within(dialog()).getByRole('status', { name: 'Cost' })).toHaveTextContent('your wallet holds');
    expect(await plays(p)).toBe(1);
    expect(button(form)).toBeDisabled();
    p.fake.seed.wallet(p.me, 462);
    await act(async () => { await p.now.player.refresh(); });
    expect(dialog()).toHaveTextContent(SECOND);
    await shut(p);
    await open(p, 'note', 'theirs');
    expect(screen.getByRole('button', { name: 'Clear' })).toBeEnabled();
  });
});

describe('a form opened again, whose asking gets no answer either', () => {
  test('says so', async () => {
    const { p } = await lost(false);
    await shut(p);
    const form = await open(p, 'note', 'theirs');
    expect(dialog()).not.toHaveTextContent(NOANSWER);
    vi.spyOn(p.fake, 'settle').mockRejectedValueOnce(new Error('lost'));
    await click(p, form);
    expect(within(dialog()).getByRole('status', { name: 'What came of your press' })).toHaveTextContent(`${NOANSWER} ${KEPT} ${SAFE}`);
  });
});

describe('a form left while a changed press asks after the one before', () => {
  test('a notice says the first went through, and that the changed words are kept', async () => {
    const { p, form } = await lost(true);
    await p.user.type(message(form), ' and more');
    const give = holdSettling(p);
    await click(p, form);
    await shut(p);
    await give();
    expect(notices()).toEqual([`Your Note went through|${KEPT}`]);
    expect(draft(p)).toBe('typed words and more');
    expect(await plays(p)).toBe(1);
    /* The notice alone could be read as the changed play: the form says which it was, until the words are played. */
    await open(p, 'note', 'theirs');
    expect(dialog()).toHaveTextContent(BACK);
    expect(dialog()).toHaveTextContent(SECOND);
    await shut(p);
    const again = await open(p, 'note', 'theirs');
    expect(dialog()).toHaveTextContent(SECOND);
    await p.user.type(message(again), '!');
    await shut(p);
    const last = await open(p, 'note', 'theirs');
    expect(dialog()).toHaveTextContent(SECOND);
    vi.spyOn(p.fake, 'playCard').mockResolvedValueOnce({ ok: false, error: 'the server says no' });
    await click(p, last);
    expect(dialog()).not.toHaveTextContent(SECOND);
    await shut(p);
    await open(p, 'note', 'theirs');
    expect(dialog()).toHaveTextContent(BACK);
    expect(dialog()).not.toHaveTextContent(SECOND);
  });

  test('the form still says which play landed after a reload', async () => {
    const { p, form } = await lost(true);
    await p.user.type(message(form), ' and more');
    await click(p, form);
    expect(dialog()).toHaveTextContent(SECOND);
    await shut(p);
    await p.reload();
    await open(p, 'note', 'theirs');
    expect(dialog()).toHaveTextContent(SECOND);
  });
});

describe('a press another tab is still sending', () => {
  test('is not said to have no answer until it is old enough to be asked after', async () => {
    const { p } = await lost(false, '');
    await shut(p);
    const k = entries()[0]!;
    const entry = JSON.parse(localStorage.getItem(k)!);
    localStorage.removeItem(k);
    await p.reload();
    const at = (age: number) => act(async () => {
      localStorage.setItem(k, JSON.stringify({ ...entry, press: { ...entry.press, at: Date.now() - age }, out: true }));
      window.dispatchEvent(new StorageEvent('storage', { key: k }));
    });
    vi.spyOn(p.fake, 'settle').mockRejectedValue(new Error('lost'));
    await at(1000);
    await open(p, 'note', 'theirs');
    expect(dialog()).not.toHaveTextContent(NOANSWER);
    await at(50_000);
    expect(dialog()).toHaveTextContent(`${NOANSWER} ${SAFE}`);
  });
});
