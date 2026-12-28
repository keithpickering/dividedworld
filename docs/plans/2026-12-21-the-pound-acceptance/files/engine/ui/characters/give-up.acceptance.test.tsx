/**
 * Acceptance (docs/plans/2026-12-21-the-pound-plan.md, Task 13): giving a character up and taking it back, on My characters. The scenes are set through the fake's own methods,
 * and each case reads what is drawn.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { axeViolations, describeViolations } from '../a11y.ts';
import { LoadedCharacters } from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); });

const PER = 3;
const norm = (s: string | null | undefined) => (s ?? '').replace(/[‘’]/gu, "'").replace(/\s+/gu, ' ').trim();

function world() {
  const settings = { charactersPerPlayer: PER, systemEnabled: true };
  const fake = buildWorld(settings);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  fake.seed.wallet(other, 500);
  const spritey = fake.seed.character(me, 'Spritey', 'face');
  const hoolie = fake.seed.character(me, 'Mrs. Hooligan', 'heel');
  fake.signInAs(me);
  return { fake, me, other, spritey, hoolie, settings };
}
type World = ReturnType<typeof world>;

const open = (w: World) => renderIn(w.fake, <LoadedCharacters />, { path: '/characters', settings: w.settings });
const panel = async (name: string) => {
  const roster = await screen.findByRole('tablist', { name: /^Roster, /u });
  await userEvent.click(await within(roster).findByRole('tab', { name: new RegExp(name.replace(/\./gu, '\\.'), 'u') }));
  return screen.getByRole('tabpanel', { name });
};
/** The panel's buttons whose visible words begin so. */
const buttons = (el: HTMLElement, words: string) => within(el).queryAllByRole('button').filter((b) => norm(b.textContent).startsWith(words));
const takeBackButtons = (el: HTMLElement) => buttons(el, 'Take it back').filter((b) => !norm(b.textContent).includes('if nobody'));
/** Edit profile, Dress up and the Turn are links or buttons. */
const controls = (el: HTMLElement) => [...within(el).queryAllByRole('button'), ...within(el).queryAllByRole('link')].map((c) => norm(c.textContent));
const dialog = () => screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog');

/** Waits for the button the case starts from, then presses it. */
async function press(name: string, words: string) {
  await panel(name);
  await waitFor(() => expect(buttons(screen.getByRole('tabpanel', { name }), words)).toHaveLength(1));
  await userEvent.click(buttons(screen.getByRole('tabpanel', { name }), words)[0]!);
}

async function givenUp(w: World, options: { readonly withLetter?: boolean } = {}) {
  await w.fake.giveUp(w.spritey);
  if (options.withLetter) {
    w.fake.signInAs(w.other);
    await w.fake.writeLetter(w.spritey, 'heel', 'I would look after it.');
    w.fake.signInAs(w.me);
  }
}

describe('Give up', () => {
  test('a live character\'s panel has Give up…, and it opens a dialog that says what happens', async () => {
    const w = world();
    open(w);
    await press('Spritey', 'Give up…');
    await waitFor(() => expect(dialog()).not.toBeNull());
    const d = dialog()!;
    expect(d).toHaveAccessibleName('Give up Spritey?');
    const said = norm(d.textContent);
    expect(said).toContain('Its slot frees now.');
    expect(said).toContain('Another player can adopt it, with a class of their own choosing.');
    expect(said).toContain('You can take it back while nobody has a letter in for it.');
    expect(within(d).getByRole('button', { name: 'Give it up' })).toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Keep it' })).toBeInTheDocument();
    expect(describeViolations(await axeViolations(d))).toBe('');
  });

  test('Keep it changes nothing', async () => {
    const w = world();
    open(w);
    await press('Spritey', 'Give up…');
    await userEvent.click(await screen.findByRole('button', { name: 'Keep it' }));
    await waitFor(() => expect(dialog()).toBeNull());
    const p = await panel('Spritey');
    expect(buttons(p, 'Give up…')).toHaveLength(1);
    expect(norm(p.textContent)).not.toContain('In the Pound since');
    expect(screen.getByRole('heading', { level: 1, name: `Your characters (2 of ${PER})` })).toBeInTheDocument();
  });

  test('Give it up leaves the panel waiting, with Take it back, none of the live controls, and one slot more', async () => {
    const w = world();
    open(w);
    await press('Spritey', 'Give up…');
    await userEvent.click(await screen.findByRole('button', { name: 'Give it up' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: `Your characters (1 of ${PER})` })).toBeInTheDocument());
    const p = await panel('Spritey');
    await waitFor(() => expect(norm(p.textContent)).toMatch(/In the Pound since[^.]*\d/u));
    expect(takeBackButtons(screen.getByRole('tabpanel', { name: 'Spritey' }))).toHaveLength(1);
    const left = controls(screen.getByRole('tabpanel', { name: 'Spritey' })).filter((c) => /^(Give up|Edit profile|Dress up|Turn)/u.test(c));
    expect(left).toEqual([]);
    expect(describeViolations(await axeViolations(screen.getByRole('tabpanel', { name: 'Spritey' })))).toBe('');
  });

  test('a retired character has none of the Pound\'s controls, while a live one beside it has Give up…', async () => {
    const w = world();
    w.fake.seed.retire(w.hoolie);
    open(w);
    await panel('Spritey');
    await waitFor(() => expect(buttons(screen.getByRole('tabpanel', { name: 'Spritey' }), 'Give up…')).toHaveLength(1));
    const p = await panel('Mrs. Hooligan');
    expect(buttons(p, 'Give up')).toEqual([]);
    expect(buttons(p, 'Take it back')).toEqual([]);
  });
});

describe('Take it back', () => {
  test('with a file open the button says if nobody is chosen, and pressed, the panel says so with the time and offers no other', async () => {
    const w = world();
    await givenUp(w, { withLetter: true });
    open(w);
    await press('Spritey', 'Take it back if nobody is chosen');
    const said = 'You get it back if nobody is chosen when the file closes';
    await waitFor(() => expect(norm(screen.getByRole('tabpanel', { name: 'Spritey' }).textContent)).toContain(said));
    const p = screen.getByRole('tabpanel', { name: 'Spritey' });
    expect(norm(p.textContent)).toMatch(/when the file closes[\s\S]{0,60}?\d/u);
    expect(buttons(p, 'Take it back')).toEqual([]);
  });

  test('with no free slot and no file, pressing it shows the refusal', async () => {
    const w = world();
    await givenUp(w);
    w.fake.seed.character(w.me, 'Third', 'face');
    w.fake.seed.character(w.me, 'Fourth', 'face');
    open(w);
    await press('Spritey', 'Take it back');
    await waitFor(() => expect(norm(document.body.textContent).toLowerCase()).toContain('your roster is full; giving up another character frees a slot'));
  });
});
