/**
 * The Pound on My characters, New character and Edit profile (docs/plans/2026-12-21-the-pound-plan.md, Task 13; 2026-12-23-pound-waits-plan.md, Task 3): what the laid tests
 * leave to the builder. Each wait and the file's close land by themselves on a page left open.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LOST_ANSWER } from '../data/api.ts';
import { LoadedCharacters } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { NewCharacter } from './NewCharacter.tsx';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const DAY = 86_400_000;
const norm = (s: string | null | undefined) => (s ?? '').replace(/[‘’]/gu, "'").replace(/\s+/gu, ' ').trim();
const date = (at: number) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const time = (at: number) => norm(new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));
type Span = { readonly unit: 'day'; readonly count: number };
type Waits = { readonly takeBack?: Span; readonly giveUp?: Span };
const BOTH: Waits = { takeBack: { unit: 'day', count: 3 }, giveUp: { unit: 'day', count: 7 } };

function world(waits?: Waits, per = 3) {
  const poundWaits = waits === undefined ? {} : { poundWaits: waits };
  const instance = { ...testInstance, settings: { ...testInstance.settings, ...poundWaits } };
  const settings = { charactersPerPlayer: per, systemEnabled: true, ...poundWaits };
  const fake = buildWorld(settings, instance);
  vi.useFakeTimers({ shouldAdvanceTime: true, now: fake.clock.now() });
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  fake.seed.wallet(other, 500);
  const spritey = fake.seed.character(me, 'Spritey', 'face');
  const hoolie = fake.seed.character(me, 'Mrs. Hooligan', 'heel');
  fake.signInAs(me);
  return { fake, me, other, spritey, hoolie, settings, instance, per };
}
type World = ReturnType<typeof world>;
const open = (w: World) => renderIn(w.fake, <LoadedCharacters />, { path: '/characters', settings: w.settings, instance: w.instance });
const panel = async (name = 'Spritey') => {
  const roster = await screen.findByRole('tablist', { name: /^Roster, /u });
  await userEvent.click(await within(roster).findByRole('tab', { name: new RegExp(name.replace(/\./gu, '\\.'), 'u') }));
  return screen.getByRole('tabpanel', { name });
};
const said = () => norm(screen.getByRole('tabpanel', { name: 'Spritey' }).textContent);
const button = (name: RegExp) => within(screen.getByRole('tabpanel', { name: 'Spritey' })).queryByRole('button', { name });
const shown = (words: string) => within(screen.getByRole('tabpanel', { name: 'Spritey' })).queryAllByRole('button').find((b) => norm(b.textContent) === words);
/** The page left open while time passes: the fake's clock and the browser's move together. */
const wait = async (w: World, ms: number) => { await act(async () => { w.fake.clock.advance(ms); await vi.advanceTimersByTimeAsync(ms); }); };
const letter = async (w: World) => {
  w.fake.signInAs(w.other);
  expect((await w.fake.writeLetter(w.spritey, 'heel', 'I would look after it.')).ok).toBe(true);
  w.fake.signInAs(w.me);
};
/** A ban as a full bar writes it. */
const ban = (w: World, who: string) => {
  const clerk = w.fake.seed.staff(`clerk-${who}`, `Clerk ${who === w.spritey ? 'One' : 'Two'}`, 'mod');
  const post = w.fake.seed.thread('general', who, 'A thread', 'Hello').act;
  const visit = w.fake.seed.visit(clerk, post, { at: w.fake.clock.now() - 3_600_000, endsInMs: 60_000 });
  w.fake.seed.ban(who, w.fake.clock.now() + 3 * DAY, { days: 3, infraction: w.fake.seed.infraction(visit, { points: 10, band: 'severe' }) });
};
const give = async (w: World) => { expect((await w.fake.giveUp(w.spritey)).ok).toBe(true); return w.fake.clock.now(); };

describe('a waiting panel and card', () => {
  test('says since when, keeps the facts and the log, and offers nothing of a live character', async () => {
    const w = world();
    const at = await give(w);
    open(w);
    await panel();
    expect(said()).toContain(`In the Pound since ${date(at)}. Another player can adopt it.`);
    expect(said()).toContain('Class');
    expect(said()).toContain('Posts');
    expect(said()).not.toContain('Pip style');
    expect(said()).not.toContain('Online status');
    expect(said()).not.toContain('a file is open');
    expect(said()).not.toContain("Once it's back");
    expect(button(/Reveal|Turn|Edit profile|Dress up|Give up/u)).toBeNull();
    expect(screen.getByRole('link', { name: "Spritey's log" })).toBeInTheDocument();
    expect(shown('Take it back')).toBeEnabled();
    expect(norm(screen.getByRole('tab', { name: /Spritey/u }).textContent)).toContain('In the Pound');
    expect(screen.getByRole('tablist', { name: 'Roster, 1 of 3 slots used' })).toBeInTheDocument();
  });

  test('a banned waiting character keeps the note without an Appeal; a live one has it', async () => {
    const w = world();
    ban(w, w.spritey);
    ban(w, w.hoolie);
    await give(w);
    open(w);
    expect(within(await panel('Mrs. Hooligan')).getByRole('button', { name: /appeal/iu })).toBeInTheDocument();
    await panel();
    expect(said()).toContain('Spritey is banned until');
    expect(said()).not.toContain('your other characters can post');
    expect(button(/appeal/iu)).toBeNull();
  });

  test('a waiting character is not one of the others that can post', async () => {
    const w = world();
    ban(w, w.hoolie);
    await give(w);
    open(w);
    await panel('Mrs. Hooligan');
    expect(norm(screen.getByRole('tabpanel', { name: 'Mrs. Hooligan' }).textContent)).not.toContain('your other characters can post');
  });

  test('an announced Turn still shows while it waits, with no buttons of its own', async () => {
    const w = world();
    const thread = w.fake.seed.thread('general', w.hoolie, 'The tea thread', 'Hello');
    w.fake.seed.turn(w.spritey, 'heel', { loudness: 'announced', thread: thread.thread });
    await give(w);
    open(w);
    await panel();
    expect(said()).toContain('Turn announced');
    expect(said()).toContain('In the Pound since');
    expect(button(/Change|Withdraw|Announce/u)).toBeNull();
    expect(norm(screen.getByRole('tab', { name: /Spritey/u }).textContent)).toContain('In the Pound');
  });

  test('the take-back wait ends by itself', async () => {
    const w = world(BOTH);
    const at = await give(w);
    w.fake.clock.advance(3 * DAY - 5000);
    vi.setSystemTime(w.fake.clock.now());
    open(w);
    await panel();
    expect(shown(`Take it back · opens ${date(at + 3 * DAY)}`)).toBeDisabled();
    expect(shown(`Take it back · opens ${date(at + 3 * DAY)}`)).toHaveAccessibleDescription(`Opens in 1 day. You can take Spritey back from ${time(at + 3 * DAY)}, unless somebody adopts it first.`);
    await wait(w, 5000);
    expect(shown('Take it back')).toBeEnabled();
    expect(said()).not.toContain('You can take Spritey back from');
  });

  test('the file\'s close shows by itself, with a take-back asked and without', async () => {
    const w = world();
    await give(w);
    await letter(w);
    const closes = Date.parse((await w.fake.myCharacters()).find((c) => c.id === w.spritey)!.fileClosesAt!);
    expect((await w.fake.reclaim(w.spritey)).ok).toBe(true);
    w.fake.clock.advance(closes - w.fake.clock.now() - 5000);
    vi.setSystemTime(w.fake.clock.now());
    open(w);
    await panel();
    expect(said()).toContain(`Somebody wrote a letter for it, so a file is open. The file closes ${time(closes)}.`);
    expect(said()).toContain(`You get it back if nobody is chosen when the file closes, ${time(closes)}. Keep a slot free until then, or it stays in the Pound.`);
    expect(button(/Take/u)).toBeNull();
    await wait(w, 5000);
    expect(said()).toContain(`The file closed ${time(closes)}. The ruling is on its way.`);
    expect(said()).toContain('You get it back if nobody is chosen. Keep a slot free until the ruling, or it stays in the Pound.');
    expect(said()).not.toContain('a file is open');
  });

  test('taken back, it says so and focus stays in the panel', async () => {
    const w = world(BOTH);
    await give(w);
    w.fake.clock.advance(3 * DAY);
    vi.setSystemTime(w.fake.clock.now());
    open(w);
    await panel();
    await userEvent.click(shown('Take it back')!);
    await waitFor(() => expect(screen.getByText('Spritey is back.')).toBeInTheDocument());
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Turn Spritey'));
    expect(screen.getByRole('tablist', { name: 'Roster, 2 of 3 slots used' })).toBeInTheDocument();
  });

  test('asked back under a file, it says so and focus goes to the log', async () => {
    const w = world();
    await give(w);
    await letter(w);
    open(w);
    await panel();
    await userEvent.click(shown('Take it back if nobody is chosen')!);
    await waitFor(() => expect(screen.getByText('You asked for Spritey back.')).toBeInTheDocument());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: "Spritey's log" })));
  });

  test('a take-back that landed with its answer lost shows the character back', async () => {
    const w = world();
    await give(w);
    const real = w.fake.reclaim.bind(w.fake);
    vi.spyOn(w.fake, 'reclaim').mockImplementation(async (c) => { await real(c); return { ok: false, error: LOST_ANSWER, uncertain: true }; });
    open(w);
    await panel();
    await userEvent.click(shown('Take it back')!);
    await waitFor(() => expect(said()).not.toContain('In the Pound since'));
    expect(shown('Give up…')).toBeEnabled();
    expect(screen.getByRole('tablist', { name: 'Roster, 2 of 3 slots used' })).toBeInTheDocument();
  });

  test('a refused take-back reads the page again: a character adopted meanwhile goes, and the refusal is still said', async () => {
    const w = world();
    await give(w);
    open(w);
    await panel();
    await letter(w);
    w.fake.closeFile(w.spritey, 'placed', w.other);
    await userEvent.click(shown('Take it back')!);
    await waitFor(() => expect(screen.queryByRole('tab', { name: /Spritey/u })).toBeNull());
    expect(await screen.findByRole('alert')).toHaveTextContent('That character is not yours to take back.');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  test('a give up refused because the character has gone says so on the page, and keeps focus there', async () => {
    const w = world();
    open(w);
    await panel();
    await userEvent.click(shown('Give up…')!);
    const send = await screen.findByRole('button', { name: 'Give it up' });
    /* Given up in another tab and adopted, all while this dialog stood open. */
    await w.fake.giveUp(w.spritey);
    await letter(w);
    w.fake.closeFile(w.spritey, 'placed', w.other);
    await userEvent.click(send);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await screen.findByRole('alert')).textContent).not.toBe('');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  test('a take-back whose answer was lost before it landed says so, by the button', async () => {
    const w = world();
    await give(w);
    vi.spyOn(w.fake, 'reclaim').mockResolvedValue({ ok: false, error: LOST_ANSWER, uncertain: true });
    open(w);
    await panel();
    await userEvent.click(shown('Take it back')!);
    expect((await screen.findByRole('alert')).textContent?.toLowerCase()).toContain(LOST_ANSWER);
    expect(shown('Take it back')).toBeEnabled();
  });

  test('a lost connection says the house words by the button', async () => {
    const w = world();
    await give(w);
    vi.spyOn(w.fake, 'reclaim').mockRejectedValue(new Error('offline'));
    open(w);
    await panel();
    await userEvent.click(shown('Take it back')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('That could not be sent. Check your connection and try again.');
    expect(shown('Take it back')).toBeEnabled();
  });
});

describe('Give up', () => {
  test('its wait ends by itself on a page left open', async () => {
    const w = world(BOTH);
    await give(w);
    w.fake.clock.advance(3 * DAY);
    expect((await w.fake.reclaim(w.spritey)).ok).toBe(true);
    w.fake.clock.advance(7 * DAY - 5000);
    vi.setSystemTime(w.fake.clock.now());
    open(w);
    await panel();
    expect(button(/^Give up Spritey$/u)).toBeDisabled();
    await wait(w, 5000);
    expect(shown('Give up…')).toBeEnabled();
    expect(said()).not.toContain('came out of the Pound');
  });

  test('given up, it says so and focus goes to the panel', async () => {
    const w = world();
    open(w);
    await panel();
    await userEvent.click(shown('Give up…')!);
    await userEvent.click(await screen.findByRole('button', { name: 'Give it up' }));
    await waitFor(() => expect(screen.getByText('Spritey is in the Pound.')).toBeInTheDocument());
    await waitFor(() => expect(document.activeElement).toBe(shown('Take it back')));
  });

  test('the dialog says what giving up takes away: worn things, and a silent Turn that waits', async () => {
    const w = world();
    open(w);
    await panel();
    await userEvent.click(shown('Give up…')!);
    expect(norm((await screen.findByRole('dialog')).textContent)).toContain('Anything it wears goes back to your wardrobe.');
    expect(norm(screen.getByRole('dialog').textContent)).not.toContain('Turn');
    cleanup();
    w.fake.seed.turn(w.spritey, 'heel', { loudness: 'silent' });
    open(w);
    await panel();
    await userEvent.click(shown('Give up…')!);
    expect(norm((await screen.findByRole('dialog')).textContent)).toContain('Its waiting Turn is withdrawn, and anything it wears goes back to your wardrobe.');
  });

  test('a refusal goes while the next try is out', async () => {
    const w = world();
    vi.spyOn(w.fake, 'giveUp').mockResolvedValueOnce({ ok: false, error: 'not now' }).mockReturnValue(new Promise(() => {}));
    open(w);
    await panel();
    await userEvent.click(shown('Give up…')!);
    await userEvent.click(await screen.findByRole('button', { name: 'Give it up' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not now.');
    await userEvent.click(screen.getByRole('button', { name: 'Give it up' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('while the send is out it is sent once, and neither Escape, Close nor Keep it ends the dialog', async () => {
    const w = world();
    const sends = vi.spyOn(w.fake, 'giveUp').mockReturnValue(new Promise(() => {}));
    open(w);
    await panel();
    await userEvent.click(shown('Give up…')!);
    const give = await screen.findByRole('button', { name: 'Give it up' });
    await userEvent.dblClick(give);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('button', { name: 'Keep it' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Keep it' })).not.toHaveAttribute('disabled');
    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.getByRole('dialog', { name: 'Give up Spritey?' })).toBeInTheDocument();
    expect(sends).toHaveBeenCalledTimes(1);
  });

  test('done with the rows unread, it says the page may be out of date', async () => {
    const w = world();
    open(w);
    await panel();
    vi.spyOn(w.fake, 'myCharacters').mockRejectedValue(new Error('offline'));
    await userEvent.click(shown('Give up…')!);
    await userEvent.click(await screen.findByRole('button', { name: 'Give it up' }));
    expect(await screen.findByText('Spritey is in the Pound. This page may be out of date until you reload it.')).toBeInTheDocument();
  });

  test('Keep it puts focus back on Give up…', async () => {
    const w = world();
    open(w);
    await panel();
    await userEvent.click(shown('Give up…')!);
    expect(document.activeElement).not.toBeNull();
    await userEvent.click(await screen.findByRole('button', { name: 'Keep it' }));
    await waitFor(() => expect(document.activeElement).toBe(shown('Give up…')));
  });

  test('a refusal shows in the dialog, which stays', async () => {
    const w = world();
    vi.spyOn(w.fake, 'giveUp').mockResolvedValue({ ok: false, error: 'that character is already in the Pound' });
    open(w);
    await panel();
    await userEvent.click(shown('Give up…')!);
    await userEvent.click(await screen.findByRole('button', { name: 'Give it up' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That character is already in the Pound.');
    expect(screen.getByRole('button', { name: 'Give it up' })).not.toHaveAttribute('aria-busy');
  });

  test('a give up that landed with its answer lost says so, and the page behind shows the character waiting', async () => {
    const w = world();
    const real = w.fake.giveUp.bind(w.fake);
    vi.spyOn(w.fake, 'giveUp').mockImplementation(async (c) => { await real(c); return { ok: false, error: LOST_ANSWER, uncertain: true }; });
    open(w);
    await panel();
    await userEvent.click(shown('Give up…')!);
    await userEvent.click(await screen.findByRole('button', { name: 'Give it up' }));
    expect((await screen.findByRole('alert')).textContent?.toLowerCase()).toContain(LOST_ANSWER);
    await waitFor(() => expect(norm(document.body.textContent)).toContain('In the Pound since'));
    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    await waitFor(() => expect(document.activeElement).toBe(shown('Take it back')));
  });

  test('a lost answer says so', async () => {
    const w = world();
    vi.spyOn(w.fake, 'giveUp').mockRejectedValue(new Error('offline'));
    open(w);
    await panel();
    await userEvent.click(shown('Give up…')!);
    await userEvent.click(await screen.findByRole('button', { name: 'Give it up' }));
    expect((await screen.findByRole('alert')).textContent?.toLowerCase()).toContain(LOST_ANSWER);
  });
});

describe('a full roster and a waiting profile', () => {
  const MOST = 'You play 2 of 2 characters, the most there are. Giving up a character';

  test('My characters and New character say a slot is freed by giving one up', async () => {
    const w = world(undefined, 2);
    open(w);
    await panel();
    expect(norm(document.body.textContent)).toContain(`${MOST} frees a slot at once, so you can make another.`);
    expect(said()).toContain('Giving one up frees its slot; every Act it made stays on the board.');
    cleanup();
    renderIn(w.fake, <NewCharacter />, { path: '/characters/new', settings: w.settings });
    await waitFor(() => expect(norm(document.body.textContent)).toContain(`${MOST} on My characters frees a slot at once, so you can make another.`));
  });

  test('a waiting character takes no slot on New character', async () => {
    const w = world(undefined, 2);
    await give(w);
    renderIn(w.fake, <NewCharacter />, { path: '/characters/new', settings: w.settings });
    expect(await screen.findByRole('form', { name: 'New character' })).toBeInTheDocument();
  });

  test('a retired character takes no slot on New character', async () => {
    const w = world(undefined, 2);
    w.fake.seed.retire(w.spritey);
    renderIn(w.fake, <NewCharacter />, { path: '/characters/new', settings: w.settings });
    expect(await screen.findByRole('form', { name: 'New character' })).toBeInTheDocument();
  });

  test('Edit profile opens on a character that can be edited, though the HUD has not read the player\'s own yet', async () => {
    const w = world();
    /* Mrs. Hooligan stands first in the page's list. */
    expect((await w.fake.giveUp(w.hoolie)).ok).toBe(true);
    vi.spyOn(w.fake, 'myCharacters').mockReturnValue(new Promise(() => {}));
    renderIn(w.fake, <LoadedCharacters />, { path: '/characters/edit', settings: w.settings });
    expect(await screen.findByLabelText('Character')).toHaveValue(w.spritey);
  });

  test('Edit profile says a waiting character\'s profile can\'t be edited', async () => {
    const w = world();
    await give(w);
    renderIn(w.fake, <LoadedCharacters />, { path: '/characters/edit', settings: w.settings, state: { character: w.spritey } });
    await waitFor(() => expect(norm(document.body.textContent)).toContain("Spritey is in the Pound, so its profile can't be edited now. My characters says when you can take it back."));
    expect(screen.queryByRole('form', { name: 'Profile' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to your characters' })).toBeInTheDocument();
  });
});
