/**
 * What a play form held when it was left and its play then failed (issue #2584) is back in the next form of that card on that target, for the same account and mask, until its play lands or the
 * player clears it. The page is the real Frame; the cards are the engine's own test cards. What fits is asked of `asItFits` in left-form.test.tsx.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act, Answer } from '../data/api.ts';
import { open, page, resetKept, restoreKept, settle, shut, type Form, type Page } from './test-kept.tsx';

vi.setConfig({ testTimeout: 20_000 });
beforeEach(resetKept);
afterEach(restoreKept);

const NO: Answer<Act> = { ok: false, error: 'the server says no' };
type End = 'refused' | 'caught' | 'caught, its answer lost' | 'unanswered' | 'landed';

/** What came of a play asked after finds a trap caught it (issue #2588). */
function caughtUnheard(p: Page) {
  const real = p.fake.settle.bind(p.fake);
  vi.spyOn(p.fake, 'settle').mockImplementation(async (press) => {
    const got = await real(press);
    if (!got.ok || got.value.did !== 'landed') return got;
    const act = got.value.value as Act;
    return { ok: true, value: { did: 'landed', value: { ...act, payload: { ...act.payload, caught: 'a-set' } } } };
  });
}
const online = async () => { await act(async () => { window.dispatchEvent(new Event('online')); }); await settle(); };

/** Presses Play with the answer held, leaves the form, does `between`, and then gives the answer. `unanswered` never reaches the server; the caught one with its answer lost lands. */
async function playAndLeave(p: Page, form: Form, end: End, between?: () => Promise<void>) {
  const button = form.getByRole('button', { name: /^(?:Play|Set face down)/u, description: '' });
  await waitFor(() => expect(button).toBeEnabled());
  const verb = button.textContent!.startsWith('Set') ? 'setCard' : 'playCard';
  const real = p.fake[verb].bind(p.fake) as (...args: unknown[]) => Promise<Answer<Act>>;
  const lost = end === 'caught, its answer lost';
  if (lost) caughtUnheard(p);
  let sent: readonly unknown[] = [];
  let give!: (a: Answer<Act>) => void;
  vi.spyOn(p.fake, verb).mockImplementationOnce(((...args: unknown[]) => {
    sent = args;
    /* A press with no answer is made at once, so the page has its id as it has a real one's. */
    if (end === 'unanswered' || lost) { p.fake.seed.loseNextAnswer(lost); const made = real(...args); return new Promise((yes) => { give = () => yes(made); }); }
    return new Promise((yes) => { give = yes; });
  }) as never);
  await p.user.click(button);
  await shut(p);
  await between?.();
  const made = end === 'landed' || end === 'caught' ? await real(...sent) : NO;
  if (made !== NO) expect(made.ok).toBe(true);
  await act(async () => { give(end === 'caught' && made.ok ? { ...made, value: { ...made.value, payload: { ...made.value.payload, caught: 'a-set' } } } : made); });
  await settle();
}

const message = (form: Form) => form.getByRole('textbox', { name: 'Your message' });
const back = (form: Form) => form.queryByRole('status', { name: 'What is back' })?.textContent ?? null;
const detail = () => screen.queryAllByRole('article').map((n) => n.querySelector('.kb-toast-detail')!.textContent);
const played = () => screen.getByRole('status', { name: 'Playing a card', hidden: true }).textContent;
const drafts = () => Object.keys(localStorage).filter((k) => k.startsWith('kb-draft:') && !k.includes(':press:'));
const BACK = 'What you filled in last time is back.';
const SAFE = "Playing it again is safe: it won't go through twice.";
const BACK_SAFE = `${BACK} ${SAFE}`;
const KEPT = `What you filled in is kept. ${SAFE}`;
const CAUGHT = 'It did nothing, and it cost you the card. Your reply was not posted, but what you filled in is kept.';

const press = (p: Page, form: Form) => p.user.click(form.getByRole('button', { name: /^Play as/u }));
const said = (form: Form) => form.getByRole('status', { name: 'What came of your press' }).textContent;
const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
describe('what a left form held is back in the next one', () => {
  test('refused: the message, in one line with its Clear, read out with the form, and the notice says it is kept', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    expect(back(first)).toBeNull();
    await p.user.type(message(first), 'nice try');
    await playAndLeave(p, first, 'refused');
    expect(detail()).toEqual(['You still have the card. The server says no. What you filled in is kept.']);
    const next = await open(p, 'note', 'theirs');
    expect(message(next)).toHaveValue('nice try');
    expect(back(next)).toBe(BACK);
    expect(screen.getByRole('dialog', { name: 'Note' })).toHaveAccessibleDescription(BACK);
  });

  test.each<End>(['caught', 'caught, its answer lost'])('%s: the reply', async (end) => {
    const p = await page();
    const first = await open(p, 'cutter', 'theirs');
    await p.user.type(first.getByRole('textbox', { name: 'Your reply' }), 'Excuse me.');
    await playAndLeave(p, first, end);
    if (end !== 'caught') { expect(detail()).toEqual([KEPT]); await online(); }
    expect(detail()).toEqual([CAUGHT]);
    expect(played()).not.toMatch(/Played/u);
    const next = await open(p, 'cutter', 'theirs');
    expect(next.getByRole('textbox', { name: 'Your reply' })).toHaveValue('Excuse me.');
    expect(back(next)).toBe(BACK);
  });

  test.each<End>(['caught', 'caught, its answer lost'])('a reply that was back is played again and %s: it is still kept', async (end) => {
    const p = await page();
    const first = await open(p, 'cutter', 'theirs');
    await p.user.type(first.getByRole('textbox', { name: 'Your reply' }), 'Excuse me.');
    await playAndLeave(p, first, 'refused');
    await playAndLeave(p, await open(p, 'cutter', 'theirs'), end);
    if (end !== 'caught') await online();
    expect(detail().at(-1)).toBe(CAUGHT);
    const next = await open(p, 'cutter', 'theirs');
    expect(next.getByRole('textbox', { name: 'Your reply' })).toHaveValue('Excuse me.');
    expect(back(next)).toBe(BACK);
  });

  test('caught, its answer lost, and the form still open: playing again says a trap caught it, and what was back is still kept', async () => {
    const p = await page();
    const first = await open(p, 'cutter', 'theirs');
    await p.user.type(first.getByRole('textbox', { name: 'Your reply' }), 'Excuse me.');
    await playAndLeave(p, first, 'refused');
    const next = await open(p, 'cutter', 'theirs');
    caughtUnheard(p);
    p.fake.seed.loseNextAnswer(true);
    await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
    await settle();
    await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
    await next.findByText(/Your reply was not posted\./u);
    expect(next.getByRole('textbox', { name: 'Your reply' })).toHaveValue('Excuse me.');
    expect(played()).not.toMatch(/Played/u);
    expect(drafts()).toHaveLength(1);
  });

  test('never answered: the words, with the word that playing again is safe in the notice and in the form', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'nice try');
    await playAndLeave(p, first, 'unanswered');
    expect(detail()).toEqual([KEPT]);
    const next = await open(p, 'note', 'theirs');
    expect(message(next)).toHaveValue('nice try');
    expect(back(next)).toBe(BACK_SAFE);
  });

  test('the card\'s own settings, whatever its form holds itself', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(first.getByRole('textbox', { name: 'Phrase' }), 'the first');
    await p.user.click(first.getByRole('button', { name: 'Blue' }));
    await playAndLeave(p, first, 'refused');
    const next = await open(p, 'ink', 'theirs');
    expect(next.getByRole('textbox', { name: 'Phrase' })).toHaveValue('the first');
    expect(next.getByRole('button', { name: 'Blue' })).toHaveAttribute('aria-pressed', 'true');
    /* And they are what is played. */
    const sent = vi.spyOn(p.fake, 'playCard');
    await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent.mock.calls[0]![3]).toEqual({ color: 'blue', phrase: 'the first' });
  });

  test('a Set\'s conditions, set face down again, though another mask of the player\'s is in the HUD by then', async () => {
    const p = await page();
    const first = await open(p, 'note', 'mine', true);
    await p.user.click(first.getByRole('button', { name: /^Only when/u }));
    await p.user.type(first.getByRole('textbox', { name: /They say/u }), 'nice try');
    await playAndLeave(p, first, 'refused');
    await act(async () => { p.now.player.setHudCharacter(p.lug); p.now.play.arm(null); });
    const next = await open(p, 'note', 'mine');
    expect(next.getByRole('button', { name: 'Set face down as Pipewrench' })).toBeInTheDocument();
    expect(p.now.play.faceDown).toBe(true);
    await p.user.click(next.getByRole('button', { name: /^Only when/u }));
    expect(next.getByRole('textbox', { name: /They say/u })).toHaveValue('nice try');
  });

  test('a board card\'s thread and message, less a thread that has left the board', async () => {
    const p = await page();
    const first = await open(p, 'rumble', 'board');
    await p.user.type(first.getByRole('combobox', { name: 'Thread' }), 'a thread');
    await p.user.click(await first.findByRole('option', { name: /a thread/u }));
    await p.user.type(message(first), 'nice try');
    await playAndLeave(p, first, 'refused');
    const next = await open(p, 'rumble', 'board');
    await settle();
    expect(next.getByRole('combobox', { name: 'Thread' })).toHaveValue('a thread');
    expect(next.getByRole('button', { name: 'Play as Pipewrench' })).toBeEnabled();
    await shut(p);
    vi.spyOn(p.fake, 'thread').mockResolvedValue(null);
    const last = await open(p, 'rumble', 'board');
    await settle();
    expect(last.getByRole('combobox', { name: 'Thread' })).toHaveValue('');
    expect(last.getByRole('button', { name: 'Play as Pipewrench' })).toBeDisabled();
    expect(message(last)).toHaveValue('nice try');
  });

  test.each([[1, 'hat'], [0, 'none']])('a gear, while a copy is free (%i free), whatever other gear is', async (free, shown) => {
    const p = await page();
    const wardrobe = vi.spyOn(p.fake, 'wardrobe').mockResolvedValue({ ok: true, value: [{ gear: 'hat', held: 1, wornBy: [] }] } as never);
    const first = await open(p, 'box', 'theirs');
    await settle();
    await p.user.click(first.getByRole('button', { name: 'Hat' }));
    await playAndLeave(p, first, 'refused');
    wardrobe.mockResolvedValue({ ok: true, value: [{ gear: 'hat', held: free, wornBy: [] }, { gear: 'cap', held: 1, wornBy: [] }] } as never);
    const next = await open(p, 'box', 'theirs');
    await settle();
    expect(next.getByTestId('gift')).toHaveTextContent(shown);
    expect(back(next)).toBe(shown === 'none' ? null : BACK);
  });

  test('a character named that is no longer on the board is left out', async () => {
    const p = await page();
    const first = await open(p, 'note', 'mine', true);
    await p.user.click(first.getByRole('button', { name: /^Only when/u }));
    await p.user.click(first.getByRole('radio', { name: 'Only these' }).closest('label')!);
    for (const name of ['Gloomba', 'Lugnut']) {
      await p.user.type(first.getByRole('combobox', { name: /character/iu }), name);
      await p.user.click(await first.findByRole('option', { name }));
    }
    await playAndLeave(p, first, 'refused');
    const real = p.fake.characters.bind(p.fake);
    vi.spyOn(p.fake, 'characters').mockImplementation(async (ids) => (await real(ids)).filter((c) => c.id !== p.gloomba));
    const next = await open(p, 'note', 'mine');
    await settle();
    await p.user.click(next.getByRole('button', { name: /^Only when/u }));
    expect(next.getByRole('button', { name: /Lugnut/u })).toBeInTheDocument();
    expect(next.queryByRole('button', { name: /Gloomba/u })).toBeNull();
  });

  test('after a reload, and not on another target, for another card, for another mask or for another account', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'nice try');
    await playAndLeave(p, first, 'refused');
    await p.reload();
    const empty = async (key: string, where: keyof Page['targets']) => { const f = await open(p, key, where); expect(message(f)).toHaveValue(''); expect(back(f)).toBeNull(); await shut(p); };
    await empty('note', 'last');
    await empty('ink', 'theirs');
    await act(async () => { p.now.player.setHudCharacter(p.lug); });
    await empty('note', 'theirs');
    await act(async () => { p.now.player.setHudCharacter(p.pipe); });
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('nice try');
    await shut(p);
    await act(async () => { p.fake.signInAs(p.fake.seed.account('third')); });
    expect(drafts()).toEqual([]);
  });

  test('nothing is kept for an account that is no longer signed in when the answer comes', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'nice try');
    let give!: (a: Answer<Act>) => void;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce(() => new Promise((r) => { give = r; }));
    await p.user.click(first.getByRole('button', { name: 'Play as Pipewrench' }));
    await act(async () => { p.fake.signInAs(p.fake.seed.account('third')); });
    await act(async () => { give(NO); });
    await settle();
    expect(drafts()).toEqual([]);
  });
});

describe('nothing is kept', () => {
  test.each(['note', 'ink'])('of a form with nothing filled in, whatever settings it opened with (%s)', async (key) => {
    const p = await page();
    await playAndLeave(p, await open(p, key, 'theirs'), 'refused');
    expect(detail()).toEqual(['You still have the card. The server says no.']);
    expect(back(await open(p, key, 'theirs'))).toBeNull();
    expect(drafts()).toEqual([]);
  });

  test('of a play that landed, or of a form left before Play', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'nice try');
    await playAndLeave(p, first, 'landed');
    const next = await open(p, 'note', 'theirs');
    expect(message(next)).toHaveValue('');
    await p.user.type(message(next), 'never played');
    await shut(p);
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('');
    expect(drafts()).toEqual([]);
  });

  test('where the device keeps nothing, and the notice does not say it is', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'nice try');
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    await playAndLeave(p, first, 'refused');
    set.mockRestore();
    expect(detail()).toEqual(['You still have the card. The server says no.']);
  });
});

describe('its ways out', () => {
  async function left(end: End = 'refused') {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    await p.user.type(first.getByRole('textbox', { name: 'Phrase' }), 'the first');
    await playAndLeave(p, first, end);
    return { p };
  }

  test('Clear empties the form, takes focus to it, and the notice no longer says it is kept', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    await p.user.click(next.getByRole('button', { name: 'Clear' }));
    expect(message(next)).toHaveValue('');
    expect(next.getByRole('textbox', { name: 'Phrase' })).toHaveValue('');
    expect(next.getByRole('textbox', { name: 'Phrase' })).toHaveFocus();
    expect(back(next)).toBeNull();
    expect(drafts()).toEqual([]);
    /* It is a form as any other from here: what is typed and left before Play is not kept. */
    await p.user.type(message(next), 'other words');
    await shut(p);
    expect(detail()).toEqual(['You still have the card. The server says no.']);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('');
  });

  test('left again before Play it stays, as the player changed it; emptied by hand it goes', async () => {
    const { p } = await left();
    await p.user.type(message(await open(p, 'ink', 'theirs')), ' again');
    await shut(p);
    const next = await open(p, 'ink', 'theirs');
    expect(message(next)).toHaveValue('nice try again');
    await p.user.clear(message(next));
    expect(back(next)).toBe(BACK);
    await p.user.clear(next.getByRole('textbox', { name: 'Phrase' }));
    expect(back(next)).toBeNull();
    expect(drafts()).toEqual([]);
    await shut(p);
    expect(detail()).toEqual(['You still have the card. The server says no.']);
  });

  test('once emptied by hand it is over: what is typed after is this form\'s own, not said to be back, and not kept if the form is left before Play', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    await p.user.clear(message(next));
    await p.user.clear(next.getByRole('textbox', { name: 'Phrase' }));
    await p.user.type(message(next), 'other words');
    expect(back(next)).toBeNull();
    expect(drafts()).toEqual([]);
    await p.user.clear(message(next));
    /* The color it opened with is still no choice of the player's. */
    await playAndLeave(p, next, 'refused');
    expect(drafts()).toEqual([]);
  });

  test('Clear on a form that asks how to play it takes focus to a field it emptied, not to that choice', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'mine', true);
    await p.user.type(first.getByRole('textbox', { name: 'Phrase' }), 'the first');
    await playAndLeave(p, first, 'refused');
    const next = await open(p, 'ink', 'mine');
    expect(next.getByRole('radio', { name: 'Set face down' })).toBeChecked();
    await p.user.click(next.getByRole('button', { name: 'Clear' }));
    expect(next.getByRole('radio', { name: 'Set face down' })).toBeChecked();
    expect(next.getByRole('textbox', { name: 'Phrase' })).toHaveFocus();
  });

  test('let go in another tab, it is not written again by a change here', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    localStorage.removeItem(drafts()[0]!);
    await p.user.type(message(next), ' again');
    expect(message(next)).toHaveValue('nice try again');
    expect(drafts()).toEqual([]);
    await shut(p);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('');
  });

  test('nor by playing it here', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    localStorage.removeItem(drafts()[0]!);
    vi.spyOn(p.fake, 'playCard').mockResolvedValueOnce(NO);
    await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
    expect(await next.findByText(/the server says no/iu)).toBeVisible();
    expect(message(next)).toHaveValue('nice try');
    expect(drafts()).toEqual([]);
  });

  test.each([false, true])('its play lands (the form left before the answer: %s)', async (leave) => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    if (leave) await playAndLeave(p, next, 'landed');
    else { await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' })); await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull()); }
    expect(drafts()).toEqual([]);
    expect(detail()).toEqual(['You still have the card. The server says no.']);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('');
  });

  test('its play lands with its answer lost: it is kept until playing again finds it landed', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    p.fake.seed.loseNextAnswer(true);
    await press(p, next);
    await settle();
    expect(message(next)).toHaveValue('nice try');
    expect(drafts()).toHaveLength(1);
    await press(p, next);
    await gone();
    expect(played()).toMatch(/^Played Ink/u);
    expect(drafts()).toEqual([]);
  });

  test.each(['Clear', 'by hand'])('nor is it a trap: it can be let go in the form (%s)', async (how) => {
    const { p } = await left('unanswered');
    const next = await open(p, 'ink', 'theirs');
    if (how === 'Clear') await p.user.click(next.getByRole('button', { name: 'Clear' })); else { await p.user.clear(message(next)); await p.user.clear(next.getByRole('textbox', { name: 'Phrase' })); }
    expect(back(next)).toBeNull();
    expect(drafts()).toEqual([]);
    await shut(p);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('');
  });

  test('a form with nothing in it, left, its play there and its answer lost: the notice does not say anything is kept', async () => {
    const p = await page();
    const form = await open(p, 'note', 'theirs');
    p.fake.seed.loseNextAnswer(true);
    await press(p, form);
    await settle();
    await shut(p);
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('');
    expect(drafts()).toEqual([]);
  });

  test('Clear takes a refusal of what it empties with it', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    vi.spyOn(p.fake, 'playCard').mockResolvedValueOnce(NO);
    await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
    expect(await next.findByText('The server says no.')).toBeVisible();
    await p.user.click(next.getByRole('button', { name: 'Clear' }));
    expect(next.queryByText('The server says no.')).toBeNull();
  });

  test('lost after it landed, changed in the next form, and that press refused: the changed words are kept', async () => {
    const { p } = await left();
    const first = await open(p, 'ink', 'theirs');
    p.fake.seed.loseNextAnswer(true);
    await press(p, first);
    await settle();
    await p.user.type(message(first), ' and more');
    await press(p, first);
    await settle();
    expect(said(first)).toBe('That play landed, so playing this makes a second one.');
    vi.spyOn(p.fake, 'playCard').mockResolvedValueOnce(NO);
    await press(p, first);
    await first.findByRole('alert');
    await shut(p);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('nice try and more');
  });

  /* The final review's F2. */
  test('an empty form of the card there, refused after it, does not take the words away', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'a long message');
    let second!: Form;
    await playAndLeave(p, first, 'refused', async () => { second = await open(p, 'ink', 'theirs'); });
    await playAndLeave(p, second, 'refused');
    expect(detail()).toEqual(['You still have the card. The server says no. What you filled in is kept.', 'You still have the card. The server says no.']);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('a long message');
  });

  test('a later form\'s own words are put back first, and theirs once those are cleared: each notice says its own are kept until they are', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'first words');
    let second!: Form;
    await playAndLeave(p, first, 'refused', async () => { second = await open(p, 'ink', 'theirs'); });
    await p.user.type(message(second), 'second words');
    await playAndLeave(p, second, 'refused');
    const kept = 'You still have the card. The server says no. What you filled in is kept.';
    expect(detail()).toEqual([kept, kept]);
    const next = await open(p, 'ink', 'theirs');
    expect(message(next)).toHaveValue('second words');
    await p.user.click(next.getByRole('button', { name: 'Clear' }));
    await shut(p);
    expect(detail()).toEqual([kept, 'You still have the card. The server says no.']);
    const last = await open(p, 'ink', 'theirs');
    expect(message(last)).toHaveValue('first words');
    await p.user.click(last.getByRole('button', { name: 'Clear' }));
    await shut(p);
    expect(detail()).toEqual(['You still have the card. The server says no.', 'You still have the card. The server says no.']);
  });

  /** A play held at the server: `land` makes it there, `answer` gives its answer, `lose` loses it. */
  function holdNext(p: Page) {
    const real = p.fake.playCard.bind(p.fake);
    let sent!: Parameters<typeof real>;
    let give!: (a: Answer<Act>) => void;
    let fail!: (e: Error) => void;
    let made: Answer<Act>;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce((...args) => { sent = args; return new Promise((yes, no) => { give = yes; fail = no; }); });
    return { lose: async () => { await act(async () => { fail(new Error('lost')); }); await settle(); }, land: async () => { made = await real(...sent); if (!made.ok) throw new Error(made.error); return made.value; }, answer: async () => { await act(async () => { give(made); }); await settle(); } };
  }

  test('it landed unheard, and the player added to the words: playing them says the first landed, and they are kept', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    p.fake.seed.loseNextAnswer(true);
    await press(p, first);
    await settle();
    await shut(p);
    const next = await open(p, 'ink', 'theirs');
    await p.user.type(message(next), ' and more');
    await press(p, next);
    await settle();
    expect(said(next)).toBe('That play landed, so playing this makes a second one.');
    await shut(p);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('nice try and more');
  });

  test.each([['answered by then', true], ['not answered yet', false]])('two forms played one after the other, the second lost: the first one\'s play, %s, is not taken for it', async (_how, heard) => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    const one = holdNext(p);
    await press(p, first);
    await shut(p);
    const second = await open(p, 'ink', 'theirs');
    await p.user.type(message(second), 'other words');
    let lose!: () => void;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce(() => new Promise((_yes, no) => { lose = () => no(new Error('lost')); }));
    await press(p, second);
    await shut(p);
    await one.land();
    if (heard) await one.answer();
    await act(async () => { lose(); });
    await settle();
    if (!heard) await one.answer();
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('other words');
  });

  /* D3 and D4: the same words in two forms. */
  test('the same words played from a second form once the first one\'s answer was lost after it landed: one play in all', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    p.fake.seed.loseNextAnswer(true);
    await press(p, first);
    await settle();
    await shut(p);
    await press(p, await open(p, 'ink', 'theirs'));
    await gone();
    expect((await p.fake.postPlays([p.theirs])).plays).toHaveLength(1);
    expect(drafts()).toEqual([]);
  });

  /** The next play goes out and is never answered: the page has its id, and the server does or does not have it (`went`). */
  function neverAnswered(p: Page, went: boolean) {
    const real = p.fake.playCard.bind(p.fake);
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce((...args) => { p.fake.seed.loseNextAnswer(went); void real(...args); return new Promise(() => {}); });
  }

  /* #2614, its third gap. */
  test('the same words sent from a second form, and the page left before the answer: they come back with the word that playing again is safe', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    let second!: Form;
    await playAndLeave(p, first, 'refused', async () => { second = await open(p, 'ink', 'theirs'); });
    await p.user.type(message(second), 'nice try');
    neverAnswered(p, false);
    await press(p, second);
    await p.reload();
    const third = await open(p, 'ink', 'theirs');
    expect(message(third)).toHaveValue('nice try');
    expect(back(third)).toBe(BACK_SAFE);
  });

  test('the same words landing from a second form are kept no longer', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    let second!: Form;
    await playAndLeave(p, first, 'refused', async () => { second = await open(p, 'ink', 'theirs'); });
    await p.user.type(message(second), 'nice try');
    await press(p, second);
    await gone();
    expect(detail()).toEqual(['You still have the card. The server says no.']);
    expect(drafts()).toEqual([]);
  });

  /* What was back is played again and left, then opened and changed before the answer. */
  test.each<End>(['refused', 'landed'])('a change made while it is being played again is kept, %s', async (end) => {
    const { p } = await left();
    await playAndLeave(p, await open(p, 'ink', 'theirs'), end, async () => {
      await p.user.type(message(await open(p, 'ink', 'theirs')), ' and more');
      await shut(p);
    });
    const third = await open(p, 'ink', 'theirs');
    expect(message(third)).toHaveValue('nice try and more');
    expect(back(third)).toBe(BACK);
  });

  test.each<[string, string, End]>([['changed, the first refused', ' and more', 'refused'], ['the same, the first refused', '', 'refused'], ['changed, the first unanswered', ' and more', 'unanswered']])('played twice more, %s: the last is back with its words after a reload', async (_how, more, end) => {
    const { p } = await left();
    await playAndLeave(p, await open(p, 'ink', 'theirs'), end, async () => {
      const next = await open(p, 'ink', 'theirs');
      if (more) await p.user.type(message(next), more);
      neverAnswered(p, false);
      await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
      await shut(p);
    });
    await p.reload();
    const last = await open(p, 'ink', 'theirs');
    expect(message(last)).toHaveValue(`nice try${more}`);
    expect(back(last)).toBe(BACK_SAFE);
  });

  test('changed in another tab while it is being played again, and never answered: the other tab\'s words stay', async () => {
    const { p } = await left();
    await playAndLeave(p, await open(p, 'ink', 'theirs'), 'unanswered', async () => {
      const [key] = drafts();
      localStorage.setItem(key!, JSON.stringify({ ...JSON.parse(localStorage.getItem(key!)!), message: 'nice try, there' }));
    });
    const next = await open(p, 'ink', 'theirs');
    expect(message(next)).toHaveValue('nice try, there');
    expect(back(next)).toBe(BACK_SAFE);
  });

  test('cleared while it is being played again, it does not come back with the refusal', async () => {
    const { p } = await left();
    await playAndLeave(p, await open(p, 'ink', 'theirs'), 'refused', async () => {
      await p.user.click((await open(p, 'ink', 'theirs')).getByRole('button', { name: 'Clear' }));
      await shut(p);
    });
    expect(detail().at(-1)).toBe('You still have the card. The server says no.');
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('');
  });

  test('a play of the same card there with words of its own does not take them', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    /* The other form is open before the first one's answer fails to come, so it never held them. */
    let other!: Form;
    await playAndLeave(p, first, 'unanswered', async () => { other = await open(p, 'ink', 'theirs'); await p.user.type(message(other), 'other words'); });
    expect(message(other)).toHaveValue('other words');
    await p.user.click(other.getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('nice try');
  });

  test('played again and the page left before the answer, it says playing again is safe, and playing it there finds that play landed', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    neverAnswered(p, true);
    await press(p, next);
    await shut(p);
    await p.reload();
    const last = await open(p, 'ink', 'theirs');
    expect(back(last)).toBe(BACK_SAFE);
    await press(p, last);
    await gone();
    expect((await p.fake.postPlays([p.theirs])).plays).toHaveLength(1);
    expect(drafts()).toEqual([]);
  });

  test('a form opened with it while it is being played again says no more than that it is back, and once that play lands it is kept no longer', async () => {
    const { p } = await left();
    let next!: Form;
    await playAndLeave(p, await open(p, 'ink', 'theirs'), 'landed', async () => {
      next = await open(p, 'ink', 'theirs');
      expect(back(next)).toBe(BACK);
    });
    await p.user.type(message(next), ' again');
    expect(drafts()).toEqual([]);
  });

  test('a form opened with it while it is being played again, and changed once that play was refused: nothing of it is unanswered', async () => {
    const { p } = await left();
    let next!: Form;
    await playAndLeave(p, await open(p, 'ink', 'theirs'), 'refused', async () => { next = await open(p, 'ink', 'theirs'); });
    await p.user.type(message(next), ' again');
    await shut(p);
    const last = await open(p, 'ink', 'theirs');
    expect(message(last)).toHaveValue('nice try again');
    expect(back(last)).toBe(BACK);
  });

  test('played again in the open form and refused, it says no more than that it is back', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    vi.spyOn(p.fake, 'playCard').mockResolvedValueOnce(NO as never);
    await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
    await next.findByRole('alert');
    await settle();
    await shut(p);
    expect(back(await open(p, 'ink', 'theirs'))).toBe(BACK);
  });

  test('one mask\'s Set is not played now as another: its words are put aside, and are back for that mask', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'mine', true);
    await p.user.type(first.getByRole('textbox', { name: 'Phrase' }), 'the first');
    await playAndLeave(p, first, 'refused');
    await act(async () => { p.now.player.setHudCharacter(p.lug); });
    const next = await open(p, 'ink', 'mine');
    expect(next.getByRole('textbox', { name: 'Phrase' })).toHaveValue('the first');
    await p.user.click(next.getByRole('radio', { name: 'Play it now' }).closest('label')!);
    expect(next.getByRole('button', { name: 'Play as Lugnut' })).toBeInTheDocument();
    expect(next.getByRole('textbox', { name: 'Phrase' })).toHaveValue('');
    /* Emptied by the change and not by Clear, so focus stays on the choice just pressed. */
    expect(next.getByRole('radio', { name: 'Play it now' })).toHaveFocus();
    expect(back(next)).toBeNull();
    await shut(p);
    await act(async () => { p.now.play.choose(false); });
    expect((await open(p, 'ink', 'mine')).getByRole('textbox', { name: 'Phrase' })).toHaveValue('the first');
  });

  test('another card set there since takes nothing of a Set that was never answered', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'mine', true);
    await p.user.type(first.getByRole('textbox', { name: 'Phrase' }), 'the first');
    await playAndLeave(p, first, 'unanswered');
    const other = await open(p, 'note', 'mine', true);
    await p.user.click(other.getByRole('button', { name: 'Set face down as Pipewrench' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await open(p, 'ink', 'mine')).getByRole('textbox', { name: 'Phrase' })).toHaveValue('the first');
  });

  test('played again in the open form with no answer, it says so, and that playing again is safe', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    p.fake.seed.loseNextAnswer(false);
    await press(p, next);
    await settle();
    expect(said(next)).toBe(`No answer came back for your Ink. ${KEPT}`);
    await shut(p);
    expect(back(await open(p, 'ink', 'theirs'))).toBe(BACK_SAFE);
  });

});
