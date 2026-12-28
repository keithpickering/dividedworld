/**
 * Acceptance (docs/plans/2026-12-23-pound-waits-plan.md, Task 3): the two waits on My characters and in the letter's dialog. The scenes are set through the fake's
 * own methods, on the fake's clock, and each case reads what is drawn. The Pound's methods are reached through a loose type, and the letter's dialog through a
 * glob, so the file type-checks and each case can be seen to fail before either is there.
 *
 * Not decided by the Spec, so not asserted: how "how far off it is" is worded beyond that it has a number; whether a disabled button is `disabled` or
 * `aria-disabled` (either counts); the words with no `poundWaits` (the Pound's Task 13's tests hold them); how a length under a day is said on a screen beyond
 * `spanWords`.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement, type ComponentType } from 'react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { axeViolations, describeViolations } from '../a11y.ts';
import { LoadedCharacters } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); });

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
type Span = { readonly unit: 'hour' | 'day' | 'week'; readonly count: number };
type Waits = { readonly takeBack?: Span; readonly giveUp?: Span };
const days = (count: number): Span => ({ unit: 'day', count });
const BOTH: Waits = { takeBack: days(3), giveUp: days(7) };

const norm = (s: string | null | undefined) => (s ?? '').replace(/[‘’]/gu, "'").replace(/\s+/gu, ' ').trim();
/* As `shortDate` and `dayAndTime` say a time. */
const date = (at: number) => norm(new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
const dateAndTime = (at: number) => norm(new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));

type Answer = { readonly ok: boolean; readonly error?: string };
interface PoundFake {
  giveUp(character: string): Promise<Answer>;
  reclaim(character: string): Promise<Answer>;
  writeLetter(character: string, cls: string, body: string): Promise<Answer>;
}

function world(waits: Waits) {
  const instance = { ...testInstance, settings: { ...testInstance.settings, poundWaits: waits } } as unknown as typeof testInstance;
  const settings = { charactersPerPlayer: 3, systemEnabled: true, poundWaits: waits } as never;
  const fake = buildWorld(settings, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  fake.seed.wallet(other, 500);
  const spritey = fake.seed.character(me, 'Spritey', 'face');
  fake.seed.character(me, 'Mrs. Hooligan', 'heel');
  fake.signInAs(me);
  return { fake, me, other, spritey, settings, instance };
}
type World = ReturnType<typeof world>;

async function call(w: World, name: keyof PoundFake, ...args: string[]) {
  const fn = (w.fake as unknown as Record<string, unknown>)[name];
  expect(typeof fn, `the fake has ${name}`).toBe('function');
  const answer = await (fn as (...a: string[]) => Promise<Answer>).apply(w.fake, args);
  expect(answer.ok ? null : answer.error, `${name} is taken`).toBeNull();
}
/** Gives Spritey up; answers when. */
async function givenUp(w: World) {
  await call(w, 'giveUp', w.spritey);
  return w.fake.clock.now();
}
async function letterIn(w: World) {
  w.fake.signInAs(w.other);
  await call(w, 'writeLetter', w.spritey, 'heel', 'I would look after it.');
  w.fake.signInAs(w.me);
}

const open = (w: World) => renderIn(w.fake, <LoadedCharacters />, { path: '/characters', settings: w.settings, instance: w.instance });
const panel = async (name: string) => {
  const roster = await screen.findByRole('tablist', { name: /^Roster, /u });
  await userEvent.click(await within(roster).findByRole('tab', { name: new RegExp(name.replace(/\./gu, '\\.'), 'u') }));
  return screen.getByRole('tabpanel', { name });
};
const current = (name = 'Spritey') => screen.getByRole('tabpanel', { name });
const buttons = (el: HTMLElement, words: string) => within(el).queryAllByRole('button').filter((b) => norm(b.textContent).startsWith(words));
const off = (b: HTMLElement) => b.hasAttribute('disabled') || b.getAttribute('aria-disabled') === 'true';
const controls = (el: HTMLElement) => [...within(el).queryAllByRole('button'), ...within(el).queryAllByRole('link')].map((c) => norm(c.textContent));
const dialog = () => screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog');
const axe = async (el: HTMLElement) => expect(describeViolations(await axeViolations(el))).toBe('');

/** The dialog "Give up Spritey?", opened from its panel. */
async function giveUpDialog() {
  await panel('Spritey');
  await waitFor(() => expect(buttons(current(), 'Give up…'), 'the panel has Give up…').toHaveLength(1));
  await userEvent.click(buttons(current(), 'Give up…')[0]!);
  await waitFor(() => expect(dialog()).not.toBeNull());
  expect(dialog()!).toHaveAccessibleName('Give up Spritey?');
  return dialog()!;
}
/** Spritey's panel once it is drawn as waiting. */
async function waitingPanel() {
  await panel('Spritey');
  await waitFor(() => expect(norm(current().textContent)).toContain('In the Pound since'));
  return current();
}

const WHILE_NOBODY = 'You can take it back while nobody has a letter in for it.';

describe('the dialog', () => {
  for (const [name, takeBack] of [['3 days', days(3)], ['30 hours', { unit: 'hour', count: 30 } as Span]] as const) {
    test(`with takeBack of ${name} it says how long, and passes axe`, async () => {
      const w = world({ takeBack, giveUp: days(7) });
      open(w);
      const d = await giveUpDialog();
      const said = norm(d.textContent);
      expect(said).toContain('Its slot frees now.');
      expect(said).toContain('Another player can adopt it, with a class of their own choosing.');
      expect(said).toContain(`You can't take it back for ${name}.`);
      expect(said).toContain('After that you can, unless somebody has adopted it.');
      expect(said).not.toContain(WHILE_NOBODY);
      await axe(d);
    });
  }

  test('with giveUp alone it has the Pound\'s own sentence, and after a reclaim the give-up wait shows', async () => {
    const w = world({ giveUp: days(7) });
    open(w);
    const said = norm((await giveUpDialog()).textContent);
    expect(said).toContain(WHILE_NOBODY);
    expect(said).not.toContain("You can't take it back for");
    cleanup();
    await givenUp(w);
    await call(w, 'reclaim', w.spritey);
    open(w);
    await panel('Spritey');
    await waitFor(() => expect(buttons(current(), 'Give up · opens'), 'the give-up wait shows').toHaveLength(1));
  });
});

describe('a waiting character inside the take-back wait', () => {
  for (const file of [false, true]) {
    test(`${file ? 'with a file open' : 'with no file'}: a disabled Take it back with its date, and when in words`, async () => {
      const w = world(BOTH);
      const at = await givenUp(w);
      if (file) await letterIn(w);
      open(w);
      const p = await waitingPanel();
      await waitFor(() => expect(buttons(current(), 'Take it back · opens')).toHaveLength(1));
      const button = buttons(current(), 'Take it back · opens')[0]!;
      expect(off(button), 'the button is disabled').toBe(true);
      expect(norm(button.textContent)).toContain(`opens ${date(at + 3 * DAY)}`);
      expect(button).toHaveAccessibleDescription(/\d/u);
      expect(buttons(current(), 'Take it back'), 'no other Take it back').toHaveLength(1);
      expect(norm(p.textContent)).toContain(`You can take Spritey back from ${dateAndTime(at + 3 * DAY)}`);
      expect(norm(p.textContent)).toContain('unless somebody adopts it first.');
      await axe(current());
    });
  }
});

describe('a waiting character once the take-back wait has ended', () => {
  for (const [file, words] of [[false, 'Take it back'], [true, 'Take it back if nobody is chosen']] as const) {
    test(`${file ? 'with a file open' : 'with no file'}: ${words}, enabled, and what follows`, async () => {
      const w = world(BOTH);
      await givenUp(w);
      if (file) await letterIn(w);
      w.fake.clock.advance(3 * DAY);
      open(w);
      await waitingPanel();
      await waitFor(() => expect(buttons(current(), 'Take it back')).toHaveLength(1));
      const button = buttons(current(), 'Take it back')[0]!;
      expect(norm(button.textContent)).toBe(words);
      expect(off(button), 'the button is enabled').toBe(false);
      expect(norm(current().textContent)).toContain("Once it's back, you can't give it up again for 7 days.");
      expect(norm(current().textContent)).not.toContain('You can take Spritey back from');
      await axe(current());
    });
  }

  test('with takeBack alone the panel does not say "Once it\'s back"', async () => {
    const w = world({ takeBack: days(3) });
    await givenUp(w);
    w.fake.clock.advance(3 * DAY);
    open(w);
    await waitingPanel();
    await waitFor(() => expect(buttons(current(), 'Take it back')).toHaveLength(1));
    expect(off(buttons(current(), 'Take it back')[0]!)).toBe(false);
    expect(norm(current().textContent)).not.toContain("Once it's back");
  });
});

describe('a returned character inside the give-up wait', () => {
  for (const [name, giveUp, length] of [['7 days', days(7), 7 * DAY], ['2 weeks', { unit: 'week', count: 2 } as Span, 14 * DAY]] as const) {
    test(`of ${name}: a disabled Give up with its date, the words, and a live character's other controls`, async () => {
      const w = world({ takeBack: days(3), giveUp });
      await givenUp(w);
      w.fake.clock.advance(3 * DAY);
      await call(w, 'reclaim', w.spritey);
      const at = w.fake.clock.now();
      open(w);
      await panel('Spritey');
      await waitFor(() => expect(buttons(current(), 'Give up · opens')).toHaveLength(1));
      const button = buttons(current(), 'Give up · opens')[0]!;
      expect(off(button), 'the button is disabled').toBe(true);
      expect(norm(button.textContent)).toContain(`opens ${date(at + length)}`);
      expect(button).toHaveAccessibleDescription(/\d/u);
      expect(buttons(current(), 'Give up'), 'no other Give up').toHaveLength(1);
      expect(norm(current().textContent)).toContain(`Spritey came out of the Pound less than ${name} ago. You can give it up from ${dateAndTime(at + length)}`);
      expect(norm(current().textContent)).not.toContain('In the Pound since');
      const kinds = (el: HTMLElement) => ['Edit profile', 'Dress up', 'Turn'].filter((k) => controls(el).some((c) => c.startsWith(k)));
      const returned = kinds(current());
      await axe(current());
      const beside = await panel('Mrs. Hooligan');
      await waitFor(() => expect(buttons(current('Mrs. Hooligan'), 'Give up…')).toHaveLength(1));
      expect(off(buttons(current('Mrs. Hooligan'), 'Give up…')[0]!), 'the other character\'s Give up… is enabled').toBe(false);
      expect(kinds(beside).length, 'a live character has its controls').toBeGreaterThan(0);
      expect(returned).toEqual(kinds(beside));
    });
  }
});

describe('the letter form', () => {
  const found = Object.values((import.meta as unknown as { glob(pattern: string, options: { eager: true }): Record<string, unknown> }).glob('../pound/Letter.tsx', { eager: true }));
  const Letter = (found[0] as { Letter?: ComponentType<{ character: string; onClose: () => void }> } | undefined)?.Letter;

  async function form(waits: Waits) {
    expect(Letter, 'engine/ui/pound/Letter.tsx exports Letter').toBeTypeOf('function');
    const w = world(waits);
    await givenUp(w);
    w.fake.signInAs(w.other);
    renderIn(w.fake, createElement(Letter!, { character: w.spritey, onClose: () => {} }), { path: '/pound', settings: w.settings, instance: w.instance });
    await screen.findByRole('dialog', { name: 'A letter for Spritey' });
    await screen.findByRole('textbox', { name: /^Your letter/u });
  }
  const said = () => norm(document.body.textContent);

  for (const [name, giveUp] of [['7 days', days(7)], ['2 weeks', { unit: 'week', count: 2 } as Span]] as const) {
    test(`with giveUp of ${name} it says a chosen writer can't give it up for that long`, async () => {
      await form({ takeBack: days(3), giveUp });
      await waitFor(() => expect(said()).toContain(`If you're chosen, you can't give it up for ${name}.`));
    });
  }

  test('with no giveUp it says nothing of it', async () => {
    await form({ takeBack: days(3) });
    expect(said()).not.toContain("If you're chosen");
    expect(said()).not.toContain("can't give it up");
  });
});
