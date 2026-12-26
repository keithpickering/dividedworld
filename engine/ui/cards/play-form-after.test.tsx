/**
 * Words typed in a card's form after Play is pressed (issue #2658): kept when that play lands, for the next form of that card on that target. And a form that
 * promises a play won't go through twice, where another tab learns first what came of it (issue #2668, part 3).
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { draftKey } from '../composer/draft.ts';
import type { Act, Answer } from '../data/api.ts';
import { secondTab } from '../test-tabs.ts';
import { leftKey, readLeft, writeLeft } from './left-form.ts';
import { noConditions } from './SetConditions.tsx';
import { open, page, resetKept, restoreKept, settle, shut, type Form, type Page } from './test-kept.tsx';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(resetKept);
afterEach(restoreKept);

const SAFE = "Playing it again is safe: it won't go through twice.";
const SECOND = 'That play landed, so playing this makes a second one.';
const BACK = 'What you filled in last time is back.';

const message = (form: Form) => form.getByRole('textbox', { name: 'Your message' });
const button = (form: Form) => form.getByRole('button', { name: /^(?:Play as|Set face down)/u });
const click = async (p: Page, form: Form) => { await waitFor(() => expect(button(form)).toBeEnabled()); await p.user.click(button(form)); await settle(); };
const came = () => screen.getByRole('status', { name: 'What came of your press' });
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
const online = async () => { await act(async () => { window.dispatchEvent(new Event('online')); }); await settle(); };
const plays = async (p: Page, post = p.theirs) => (await p.fake.postPlays([post])).plays.length;
const key = (p: Page, card = 'note') => leftKey(p.me, p.pipe, card, p.theirs);
const draft = (p: Page) => readLeft(key(p))?.message ?? null;
const notices = () => screen.queryAllByRole('article').map((n) => `${n.querySelector('.kb-toast-line')!.textContent}|${n.querySelector('.kb-toast-detail')?.textContent ?? ''}`);
const words = (text: string, at = 1) => ({ message: text, reply: '', gift: null, when: noConditions, thread: null, faceDown: false, unheard: [], at });

/** The next play is made at once and its answer held: `give` hands it over. */
function hold(p: Page) {
  const real = p.fake.playCard.bind(p.fake) as (...a: unknown[]) => Promise<Answer<Act>>;
  let give!: () => void;
  const gate = new Promise<void>((r) => { give = r; });
  vi.spyOn(p.fake, 'playCard').mockImplementationOnce(((...a: unknown[]) => { const made = real(...a); return gate.then(() => made); }) as never);
  return async () => { await act(async () => { give(); }); await settle(); };
}

/** A Note pressed with `one` in it, its answer held. */
async function pressed(before?: (p: Page) => void) {
  const p = await page();
  before?.(p);
  const form = await open(p, 'note', 'theirs');
  if ((message(form) as HTMLTextAreaElement).value === '') await p.user.type(message(form), 'one');
  const give = hold(p);
  await click(p, form);
  return { p, form, give };
}

describe('words typed after Play, when that play lands', () => {
  test('are back in the next form, which says a second would be made; playing them makes it and clears them', async () => {
    const { p, form, give } = await pressed();
    await p.user.type(message(form), ' two');
    await give();
    await closed();
    expect(await plays(p)).toBe(1);
    expect(draft(p)).toBe('one two');
    expect(notices()).toEqual([]);
    const next = await open(p, 'note', 'theirs');
    expect(message(next)).toHaveValue('one two');
    expect(screen.getByRole('dialog')).toHaveTextContent(BACK);
    expect(came()).toHaveTextContent(SECOND);
    await click(p, next);
    await closed();
    expect(await plays(p)).toBe(2);
    expect(draft(p)).toBeNull();
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('');
  });

  test('so too where the form was left before the answer', async () => {
    const { p, form, give } = await pressed();
    await p.user.type(message(form), ' two');
    await shut(p);
    await give();
    expect(draft(p)).toBe('one two');
    expect(notices()).toEqual([]);
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('one two');
    expect(came()).toHaveTextContent(SECOND);
  });

  test('so too in a form that opened with a draft, and Clear lets them go', async () => {
    const { p, form, give } = await pressed((p) => { writeLeft(key(p), words('one')); });
    expect(message(form)).toHaveValue('one');
    await p.user.type(message(form), ' two');
    await give();
    await closed();
    const next = await open(p, 'note', 'theirs');
    expect(message(next)).toHaveValue('one two');
    expect(came()).toHaveTextContent(SECOND);
    await p.user.click(next.getByRole('button', { name: 'Clear' }));
    expect(draft(p)).toBeNull();
    expect(came()).toHaveTextContent('');
  });

  test('a card\'s own settings changed after Play are kept as its message is', async () => {
    const p = await page();
    const form = await open(p, 'ink', 'theirs');
    const give = hold(p);
    await click(p, form);
    await p.user.type(form.getByRole('textbox', { name: 'Phrase' }), 'later');
    await give();
    await closed();
    expect((await open(p, 'ink', 'theirs')).getByRole('textbox', { name: 'Phrase' })).toHaveValue('later');
  });

  test('a form nobody touched after Play leaves nothing, and neither does one put back to what was played', async () => {
    const { p, form, give } = await pressed();
    await p.user.type(message(form), '!{Backspace}');
    await give();
    await closed();
    expect(draft(p)).toBeNull();
    const ink = await open(p, 'ink', 'theirs');
    await click(p, ink);
    await closed();
    expect(readLeft(key(p, 'ink'))).toBeNull();
    const next = await open(p, 'note', 'theirs');
    expect(message(next)).toHaveValue('');
    expect(came()).toHaveTextContent('');
  });

  /** The page reads the player again before the form closes: held, so the form is still there with its play landed. */
  function closing(p: Page) {
    const real = p.fake.wallet.bind(p.fake);
    let go!: () => void;
    const gate = new Promise<void>((r) => { go = r; });
    vi.spyOn(p.fake, 'wallet').mockImplementationOnce(() => gate.then(() => real()));
    return async () => { await act(async () => { go(); }); await settle(); };
  }

  test('typed while the page reads what the play changed, they are kept too', async () => {
    const { p, form, give } = await pressed();
    const go = closing(p);
    await give();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await p.user.type(message(form), ' late');
    await go();
    await closed();
    expect(draft(p)).toBe('one late');
    await open(p, 'note', 'theirs');
    expect(came()).toHaveTextContent(SECOND);
  });

  test('and are kept from the landing on, so a page closed as it reads loses none of them', async () => {
    const { p, form, give } = await pressed();
    await p.user.type(message(form), ' two');
    closing(p);
    await give();
    expect(readLeft(key(p))).toMatchObject({ message: 'one two', second: true });
    await p.user.type(message(form), '!');
    expect(readLeft(key(p))).toMatchObject({ message: 'one two!', second: true });
  });

  test('put back meanwhile to what was played, nothing is kept', async () => {
    const { p, form, give } = await pressed();
    await p.user.type(message(form), '!');
    const go = closing(p);
    await give();
    await p.user.type(message(form), '{Backspace}');
    await go();
    await closed();
    expect(draft(p)).toBeNull();
  });

  test('where the wallet takes no second one, the form says the play went through and the words are kept', async () => {
    const { p, form, give } = await pressed((p) => { p.fake.seed.wallet(p.me, 30); });
    await p.user.type(message(form), ' two');
    await give();
    await closed();
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('one two');
    expect(came()).toHaveTextContent('Your Note went through. What you filled in is kept.');
  });

  test('where its answer was lost and the page finds it landed, the next form says so of words typed after it', async () => {
    const p = await page();
    const form = await open(p, 'note', 'theirs');
    await p.user.type(message(form), 'one');
    p.fake.seed.loseNextAnswer(true);
    const give = hold(p);
    await click(p, form);
    await p.user.type(message(form), ' two');
    await shut(p);
    await give();
    await online();
    expect(await plays(p)).toBe(1);
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('one two');
    expect(came()).toHaveTextContent(SECOND);
  });

  test('kept as they are typed, so a page closed before the answer loses none of them', async () => {
    const p = await page();
    const form = await open(p, 'note', 'theirs');
    await p.user.type(message(form), 'one');
    p.fake.seed.loseNextAnswer(true);
    hold(p);
    await click(p, form);
    const [at, entry] = Object.entries(localStorage).find(([k]) => k.includes(':press:')) as [string, string];
    await p.user.type(message(form), ' two');
    /* Old enough that the next page takes it to be sent no more, and asks. */
    const old = JSON.parse(entry);
    localStorage.setItem(at, JSON.stringify({ ...old, press: { ...old.press, at: old.press.at - 60_000 } }));
    await p.reload();
    await settle();
    expect(await plays(p)).toBe(1);
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('one two');
    expect(came()).toHaveTextContent(SECOND);
  });

  test('so too once emptied and typed anew, and what was emptied is gone', async () => {
    const { p, form } = await pressed();
    await p.user.type(message(form), ' two');
    await p.user.clear(message(form));
    expect(draft(p)).toBeNull();
    await p.user.type(message(form), 'three');
    expect(draft(p)).toBe('three');
  });

  test('so too under the mask that pressed, where the form still kept a draft for another', async () => {
    const p = await page();
    const form = await open(p, 'note', 'theirs');
    await p.user.type(message(form), 'one');
    vi.spyOn(p.fake, 'playCard').mockResolvedValueOnce({ ok: false, error: 'the server says no' });
    await click(p, form);
    await act(async () => { p.now.player.setHudCharacter(p.lug); });
    hold(p);
    await click(p, form);
    await p.user.type(message(form), ' two');
    expect(draft(p)).toBe('one');
    expect(readLeft(leftKey(p.me, p.lug, 'note', p.theirs))?.message).toBe('one two');
  });

  test('but not of words kept before it, which it did not carry', async () => {
    const p = await page();
    const form = await open(p, 'note', 'theirs');
    await p.user.type(message(form), 'one');
    writeLeft(key(p), words('older'));
    p.fake.seed.loseNextAnswer(true);
    const give = hold(p);
    await click(p, form);
    await shut(p);
    await give();
    await online();
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('older');
    expect(came()).toHaveTextContent('');
  });
});

describe('a form that says playing again is safe, of a press another tab made', () => {
  /** Another tab takes every press off the device. */
  const takenOff = async () => { await act(async () => { for (const k of Object.keys(localStorage)) if (k.includes(':press:')) localStorage.removeItem(k); window.dispatchEvent(new StorageEvent('storage', { key: null })); }); await settle(); };

  /** Another tab's Note got no answer, and a form of it is open here on that. */
  async function promised(went: boolean) {
    const p = await page();
    const form = await open(p, 'note', 'theirs');
    await p.user.type(message(form), 'one');
    p.fake.seed.loseNextAnswer(went);
    await click(p, form);
    const other = secondTab(p.fake, p.me);
    localStorage.removeItem(key(p));
    const real = other.page.settle.bind(other.page);
    /* This page cannot ask yet. */
    let on = false;
    other.page.settle = async (press) => (on ? real(press) : { ok: false, error: 'No answer came back.', uncertain: true });
    await p.draw(other.page);
    await other.loses();
    const here = await open(p, 'note', 'theirs');
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent(SAFE));
    return { p, here, other, answers: () => { on = true; } };
  }

  test('the other tab learns it landed: this one asks as well, and says so', async () => {
    const { p, here, other, answers } = await promised(true);
    answers();
    await other.learns();
    await settle();
    expect(came()).toHaveTextContent(SECOND);
    expect(within(screen.getByRole('dialog')).queryByText(new RegExp(SAFE, 'u'))).toBeNull();
    expect(message(here)).toBeInTheDocument();
    expect(await plays(p)).toBe(1);
  });

  test('so too of what is back in a form opened after a reload', async () => {
    const p = await page();
    const form = await open(p, 'note', 'theirs');
    await p.user.type(message(form), 'one');
    p.fake.seed.loseNextAnswer(false);
    await click(p, form);
    let on = false;
    const real = p.fake.settle.bind(p.fake);
    vi.spyOn(p.fake, 'settle').mockImplementation(async (press) => (on ? real(press) : { ok: false, error: 'No answer came back.', uncertain: true }));
    await p.reload();
    await open(p, 'note', 'theirs');
    expect(screen.getByRole('dialog')).toHaveTextContent(`${BACK} ${SAFE}`);
    on = true;
    await takenOff();
    /* Asked once as the page loaded, and not again for five seconds. */
    await waitFor(() => expect(came()).toHaveTextContent("Your Note didn't go through. What you filled in is kept."), { timeout: 8_000 });
  });

  test('so too of one that was off the device by the time Play asked after it, and got no answer', async () => {
    const p = await page();
    const made = await p.fake.playCard('note', p.pipe, p.theirs, {}, 'theirs');
    if (!made.ok) throw new Error(made.error);
    const press = { request: 'the-other-tabs', action: 'play', at: Date.now() };
    const at = draftKey(p.me, `press:${press.request}`);
    localStorage.setItem(at, JSON.stringify({ press, kind: 'play', about: key(p), said: 'theirs', note: { card: 'note', says: 'theirs' }, out: true }));
    let on = false;
    vi.spyOn(p.fake, 'settle').mockImplementation(async () => (on ? { ok: true, value: { did: 'landed', value: made.value } } : { ok: false, error: 'No answer came back.', uncertain: true }));
    const form = await open(p, 'note', 'theirs');
    expect(screen.getByRole('dialog')).not.toHaveTextContent(SAFE);
    await takenOff();
    await p.user.type(message(form), 'mine');
    await click(p, form);
    expect(screen.getByRole('dialog')).toHaveTextContent(SAFE);
    on = true;
    await new Promise((r) => setTimeout(r, 5_100));
    await online();
    expect(came()).toHaveTextContent(SECOND);
    expect(await plays(p)).toBe(1);
  });

  test('the other tab learns it came to nothing: this one says so', async () => {
    const { p, other, answers } = await promised(false);
    answers();
    await other.learns();
    await settle();
    expect(came()).toHaveTextContent("Your Note didn't go through.");
    expect(await plays(p)).toBe(0);
  });
});
