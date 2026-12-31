import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Instance } from '../../rules/types.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { NewCharacter } from './NewCharacter.tsx';
import { LoadedCharacters } from '../loaded.tsx';
import type { ClassLook } from '../types.ts';
import { PRONOUN_PRESETS, type PronounSet } from '../../rules/pronouns.ts';
import { TEST_CODE } from '../data/fake.ts';
import type { MyApplication } from '../data/api.ts';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function world(per = 3) {
  const fake = buildWorld({ charactersPerPlayer: per });
  const me = fake.seed.account('me');
  fake.seed.character(me, 'Pipewrench', 'face');
  fake.signInAs(me);
  return { fake, me, per };
}
const open = (w: ReturnType<typeof world>) => renderIn(w.fake, <NewCharacter />, { path: '/characters/new', settings: { charactersPerPlayer: w.per } });
const form = async () => screen.findByRole('form', { name: 'New character' });
/** Checks one box of the pronoun picker. */
const check = (f: HTMLElement, name: string) => userEvent.click(within(f).getByRole('checkbox', { name }));
const boxes = (f: HTMLElement) => within(within(f).getByRole('group', { name: 'Pronouns' })).getAllByRole('checkbox');

describe('New character', () => {
  test('offers the class cards with the instance\'s descriptions', async () => {
    open(world());
    const f = await form();
    expect(within(f).getByRole('radio', { name: /^Face/u })).toBeInTheDocument();
    expect(within(f).getByRole('radio', { name: /^Heel/u })).toBeInTheDocument();
    expect(within(f).getByText('The crowd favorite: earns from cheers.')).toBeInTheDocument();
    expect(within(f).getByText('Earns heat: boos and tomatoes.')).toBeInTheDocument();
  });

  test('has no debut fields: no timing, no loudness, no preview of an announcement; the character is on the board at once', async () => {
    open(world());
    const f = await form();
    await userEvent.type(within(f).getByLabelText('Name'), 'Spritey');
    await userEvent.click(within(f).getByRole('radio', { name: /^Heel/u }));
    for (const name of [/^Drop now/u, /^Debut at the settlement/u, /^Silent/u, /^Announced/u]) expect(within(f).queryByRole('radio', { name })).toBeNull();
    expect(within(f).queryByRole('group', { name: 'What everyone will see' })).toBeNull();
    expect(f).not.toHaveTextContent(/debut|Promo/iu);
    expect(f.querySelector('.kb-glass-form-foot-line')).toHaveTextContent('Spritey is on the board as soon as you make them. Nobody is told, and their first post is their entrance. Their class stays hidden from every other player.');
  });

  test('a character made without touching the timing has debuted and can post at once', async () => {
    const w = world();
    open(w);
    const f = await form();
    await userEvent.type(within(f).getByLabelText('Name'), 'Spritey');
    await userEvent.click(within(f).getByRole('radio', { name: /^Heel/u }));
    await check(f, 'it/its');
    await userEvent.click(within(f).getByRole('button', { name: 'Make the character' }));
    await waitFor(() => expect(window.location.pathname).toBe('/characters'));
    const made = (await w.fake.myCharacters()).find((c) => c.name === 'Spritey')!;
    expect(made.debutedAt).not.toBeNull();
    const thread = await w.fake.startThread('general', made.id, 'A thread', 'Hi.');
    expect(thread.ok).toBe(true);
  });

  test('My characters shows the new character at once, though Cancel read the roster ahead before it was made', async () => {
    const w = world();
    renderIn(w.fake, <LoadedCharacters />, { path: '/characters/new', settings: { charactersPerPlayer: w.per } });
    const f = await form();
    const roster = vi.spyOn(w.fake, 'myCharactersPage');
    /* A rest on Cancel reads My characters ahead, as a player passing over it on the way to the submit button does. */
    await userEvent.hover(within(f).getByRole('link', { name: 'Cancel' }));
    await waitFor(() => expect(roster).toHaveBeenCalledTimes(1));
    await roster.mock.results[0]!.value;
    await userEvent.type(within(f).getByLabelText('Name'), 'Spritey');
    await userEvent.click(within(f).getByRole('radio', { name: /^Heel/u }));
    await check(f, 'it/its');
    await userEvent.click(within(f).getByRole('button', { name: 'Make the character' }));
    await waitFor(() => expect(window.location.pathname).toBe('/characters'));
    expect(await screen.findByRole('tab', { name: /Spritey/u })).toBeInTheDocument();
  });

  test('makes the character with a name, a class and pronouns only, and leaves the player on My characters', async () => {
    const w = world();
    const create = vi.spyOn(w.fake, 'createCharacter');
    open(w);
    const f = await form();
    const submit = within(f).getByRole('button', { name: 'Make the character' });
    expect(submit).toBeDisabled();
    await userEvent.type(within(f).getByLabelText('Name'), 'Spritey');
    expect(submit).toBeDisabled();
    await userEvent.click(within(f).getByRole('radio', { name: /^Heel/u }));
    await check(f, 'it/its');
    await userEvent.click(submit);
    await waitFor(() => expect(create).toHaveBeenCalledWith('Spritey', 'heel', PRONOUN_PRESETS.it));
    expect(create.mock.calls[0]).toHaveLength(3);
    await waitFor(() => expect(window.location.pathname).toBe('/characters'));
    const mine = await w.fake.myCharacters();
    expect(mine.find((c) => c.name === 'Spritey')).toMatchObject({ class: 'heel' });
    expect(mine.find((c) => c.name === 'Spritey')!.debutedAt).not.toBeNull();
    expect((await w.fake.characters(mine.map((c) => c.id))).map((c) => c.name).sort()).toEqual(['Pipewrench', 'Spritey']);
    /* My characters opens on the new one: the navigation carries it in history.state, never in the address. */
    expect(window.location.search + window.location.hash).toBe('');
    expect((window.history.state as { state: unknown }).state).toEqual({ character: mine.find((c) => c.name === 'Spritey')!.id });
  });

  test('opens with no pronouns checked, and waits for one as it waits for a name and a class', async () => {
    const w = world();
    const create = vi.spyOn(w.fake, 'createCharacter');
    renderIn(w.fake, <NewCharacter />, { path: '/characters/new', settings: { charactersPerPlayer: w.per, pronouns: PRONOUN_PRESETS.she } });
    const f = await form();
    for (const el of boxes(f)) expect(el).not.toBeChecked();
    await userEvent.type(within(f).getByLabelText('Name'), 'Gloomba');
    await userEvent.click(within(f).getByRole('radio', { name: /^Heel/u }));
    const submit = within(f).getByRole('button', { name: 'Make the character' });
    expect(submit).toBeDisabled();
    fireEvent.submit(f);
    await check(f, 'she/her');
    expect(submit).toBeEnabled();
    await check(f, 'Custom…');
    expect(submit).toBeDisabled();
    await userEvent.type(within(f).getByLabelText('Subject'), 'abcdefghijklm');
    expect(within(f).getByText('the subject has 13 characters; at most 12')).toBeInTheDocument();
    await check(f, 'Custom…');
    expect(create).not.toHaveBeenCalled();
    await userEvent.click(submit);
    await waitFor(() => expect(create).toHaveBeenCalledWith('Gloomba', 'heel', PRONOUN_PRESETS.she));
  });

  test('Make the character is a busy button while the create is out: aria-busy, its name kept, and a second press makes one character', async () => {
    const w = world();
    let release!: () => void;
    const real = w.fake.createCharacter.bind(w.fake);
    const create = vi.spyOn(w.fake, 'createCharacter').mockImplementation((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    open(w);
    const f = await form();
    await userEvent.type(within(f).getByLabelText('Name'), 'Spritey');
    await userEvent.click(within(f).getByRole('radio', { name: /^Heel/u }));
    await check(f, 'it/its');
    const submit = within(f).getByRole('button', { name: 'Make the character' });
    await userEvent.click(submit);
    expect(submit).toHaveAttribute('aria-busy', 'true');
    expect(within(f).getByRole('button', { name: 'Make the character' })).toBe(submit);
    await userEvent.click(submit);
    expect(create).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(window.location.pathname).toBe('/characters'));
  });

  test('shows a refusal in the server\'s words and keeps what was typed', async () => {
    open(world());
    const f = await form();
    await userEvent.type(within(f).getByLabelText('Name'), 'Pipewrench');
    await userEvent.click(within(f).getByRole('radio', { name: /^Heel/u }));
    await check(f, 'it/its');
    await userEvent.click(within(f).getByRole('button', { name: 'Make the character' }));
    expect(await within(f).findByRole('alert')).toHaveTextContent('That name is taken');
    expect(within(f).getByLabelText('Name')).toHaveValue('Pipewrench');
  });

  test('on a full roster says so, and that giving one up frees a slot', async () => {
    open(world(1));
    expect(await screen.findByText(/Giving up a character on My characters frees a slot at once, so you can make another/iu)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'New character' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to your characters' })).toHaveAttribute('href', '/characters');
  });
});

/* The Turn board's footer, the lead under the title, and the name's count (the New character board). */
describe('New character\'s head, name and foot', () => {
  test('holds Make the character while the name is past the most, as Reveal holds its own over a count, and frees it again', async () => {
    open(world());
    const f = await form();
    await userEvent.click(within(f).getByRole('radio', { name: /^Heel/u }));
    await check(f, 'it/its');
    await userEvent.type(within(f).getByLabelText('Name'), 'x'.repeat(41));
    const make = within(f).getByRole('button', { name: 'Make the character' });
    expect(f.querySelector('.kb-glass-field-tally')).toHaveTextContent('41 of 40');
    expect(make).toBeDisabled();
    await userEvent.type(within(f).getByLabelText('Name'), '{Backspace}');
    expect(make).toBeEnabled();
  });

  test('sets the lead under the title, in the page head', async () => {
    open(world());
    await form();
    const lead = screen.getByText('This page is out of character, and no other player can see it. No other player can tell who plays a character.');
    expect(lead.closest('.kb-page-head')).toHaveAttribute('data-kb-lead', 'under');
  });

  test('counts the name beside its hint, on a line of its own the name is described by', async () => {
    open(world());
    const f = await form();
    const name = within(f).getByLabelText('Name');
    await userEvent.type(name, 'Waiting Wanda');
    expect(name).toHaveAccessibleDescription('Letters, marks, digits and single spaces. Names are unique, look-alikes included. 13 of 40');
  });

  test('sets each section the 2xl step from the next in one flex column', () => {
    const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'characters.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(/\.kb-new-form\s*\{[^}]*gap:\s*var\(--kb-glass-space-2xl\)/u.test(css)).toBe(true);
    expect(/\.kb-reveal\s*\{[^}]*gap:\s*var\(--kb-glass-space-2xl\)/u.test(css)).toBe(true);
  });

  test('every line about the new character follows the pronouns chosen on the form: she/her, then they/them', async () => {
    open(world());
    const f = await form();
    const line = () => f.querySelector('.kb-glass-form-foot-line')!;
    await userEvent.type(within(f).getByLabelText('Name'), 'Waiting Wanda');
    await check(f, 'she/her');
    expect(within(f).getByText('No other player will know her class, unless you choose to reveal it.')).toBeInTheDocument();
    expect(line()).toHaveTextContent('Waiting Wanda is on the board as soon as you make her. Nobody is told, and her first post is her entrance. Her class stays hidden from every other player.');
    await check(f, 'she/her');
    await check(f, 'they/them');
    expect(within(f).getByText('No other player will know their class, unless you choose to reveal it.')).toBeInTheDocument();
    expect(line()).toHaveTextContent('Waiting Wanda is on the board as soon as you make them. Nobody is told, and their first post is their entrance. Their class stays hidden from every other player.');
  });

  test('says in one line, beside Cancel and Make the character, what will happen, as the form is filled', async () => {
    open(world());
    const f = await form();
    const line = () => f.querySelector('.kb-glass-form-foot-line')!;
    expect(line()).toHaveTextContent('Your character is on the board as soon as you make them. Nobody is told, and their first post is their entrance. Their class stays hidden from every other player.');
    await userEvent.type(within(f).getByLabelText('Name'), 'Waiting Wanda');
    expect(line()).toHaveTextContent('Waiting Wanda is on the board as soon as you make them. Nobody is told, and their first post is their entrance. Their class stays hidden from every other player.');
    const foot = f.querySelector('.kb-glass-form-foot') as HTMLElement;
    expect(within(foot).getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/characters');
    expect(within(foot).getByRole('button', { name: 'Make the character' })).toBeDisabled();
    await userEvent.click(within(f).getByRole('radio', { name: /^Heel/u }));
    await check(f, 'it/its');
    expect(within(foot).getByRole('button', { name: 'Make the character' })).toBeEnabled();
  });
});

describe('New character after the applied name was taken', () => {
  const TAKEN = 'Gloomba was taken. Choose another name; the rest is filled in from your application.';
  const XE: PronounSet = { subject: 'xe', object: 'xem', determiner: 'xyr', possessive: 'xyrs', reflexive: 'xemself', plural: false };
  const applied = (pronouns: PronounSet = PRONOUN_PRESETS.he): MyApplication => ({ name: 'Gloomba', class: 'heel', pronouns });
  /** Signed in to the account an application opened after its name was taken. */
  async function taken(pronouns?: PronounSet) {
    const fake = buildWorld({ registrationMode: 'open' });
    await fake.requestCode('new@example.test', null, null, 3, undefined, applied(pronouns));
    fake.seed.character(fake.seed.account('rival'), 'Gloomba', 'face');
    await fake.verifyCode('new@example.test', TEST_CODE);
    return fake;
  }
  const draw = (fake: Awaited<ReturnType<typeof taken>>) => renderIn(fake, <NewCharacter />, { path: '/characters/new' });
  const radio = (f: HTMLElement, name: RegExp) => within(f).getByRole('radio', { name });

  test('says which name, fills the class and the pronouns, leaves the name empty, and sends them', async () => {
    const fake = await taken();
    const create = vi.spyOn(fake, 'createCharacter');
    draw(fake);
    const f = await form();
    expect(await within(f).findByText(TAKEN)).toHaveClass('kb-notice');
    expect(radio(f, /^Heel/u)).toBeChecked();
    expect(within(f).getByRole('checkbox', { name: 'he/him' })).toBeChecked();
    const name = within(f).getByLabelText('Name');
    expect(name).toHaveValue('');
    expect(name).toHaveAccessibleDescription(`${TAKEN} Letters, marks, digits and single spaces. Names are unique, look-alikes included. 0 of 40`);
    await userEvent.type(name, 'Gloomier');
    await userEvent.click(within(f).getByRole('button', { name: 'Make the character' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('Gloomier', 'heel', PRONOUN_PRESETS.he));
  });

  const picked = (f: HTMLElement, name: string | RegExp) => within(f).getByRole(typeof name === 'string' ? 'checkbox' : 'radio', { name });
  test.each([
    ['a class', /^Face/u, 'he/him'],
    ['pronouns', 'she/her', /^Heel/u],
  ])('%s chosen before the answer lands is kept, and the other is filled', async (_, chosen, filled) => {
    const fake = await taken();
    let land!: (a: MyApplication) => void;
    const read = vi.spyOn(fake, 'myApplication').mockImplementation(() => new Promise((r) => { land = r; }));
    draw(fake);
    const f = await form();
    await waitFor(() => expect(read).toHaveBeenCalled());
    await userEvent.click(picked(f, chosen));
    await act(async () => { land(applied()); });
    expect(within(f).getByText(TAKEN)).toBeInTheDocument();
    expect(picked(f, chosen)).toBeChecked();
    expect(picked(f, filled)).toBeChecked();
  });

  test('custom pronouns being typed before the answer lands are kept', async () => {
    const fake = await taken();
    let land!: (a: MyApplication) => void;
    const read = vi.spyOn(fake, 'myApplication').mockImplementation(() => new Promise((r) => { land = r; }));
    draw(fake);
    const f = await form();
    await waitFor(() => expect(read).toHaveBeenCalled());
    await check(f, 'Custom…');
    await userEvent.type(within(f).getByLabelText('Subject'), 'ze');
    await act(async () => { land(applied()); });
    expect(within(f).getByLabelText('Subject')).toHaveValue('ze');
    expect(within(f).getByRole('checkbox', { name: 'he/him' })).not.toBeChecked();
  });

  test('two sets from the application are both checked, the first first', async () => {
    draw(await taken({ ...PRONOUN_PRESETS.she, also: [PRONOUN_PRESETS.they] }));
    const f = await form();
    await within(f).findByText(TAKEN);
    expect(within(f).getByRole('checkbox', { name: 'she/her' })).toBeChecked();
    expect(within(f).getByRole('checkbox', { name: 'they/them' })).toBeChecked();
    expect(within(within(f).getByRole('group', { name: 'Which comes first?' })).getByRole('radio', { name: 'she/her' })).toBeChecked();
  });

  test('custom pronouns from the application show in their fields', async () => {
    draw(await taken(XE));
    const f = await form();
    await within(f).findByText(TAKEN);
    expect(within(f).getByRole('checkbox', { name: 'Custom…' })).toBeChecked();
    expect(within(f).getByLabelText('Subject')).toHaveValue('xe');
    expect(within(f).getByLabelText('Reflexive')).toHaveValue('xemself');
  });

  /** The class row laid out as on a phone: each card 300 wide in a column of 320, and where the row was last sent. */
  const phoneRow = () => {
    const sent = vi.fn();
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(320);
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(900);
    const was = Element.prototype.scrollTo;
    Element.prototype.scrollTo = sent as unknown as typeof was;
    return { sent, undo: () => { Element.prototype.scrollTo = was; } };
  };

  test('a class that arrives after the first draw is brought into the row\'s view, once', async () => {
    const fake = await taken();
    let land!: (a: MyApplication) => void;
    const read = vi.spyOn(fake, 'myApplication').mockImplementation(() => new Promise((r) => { land = r; }));
    const row = phoneRow();
    try {
      draw(fake);
      const f = await form();
      await waitFor(() => expect(read).toHaveBeenCalled());
      await act(async () => { land(applied()); });
      expect(radio(f, /^Heel/u)).toBeChecked();
      const at = testInstance.classes.findIndex((c) => c.key === 'heel');
      expect(at).toBeGreaterThan(0);
      expect(row.sent.mock.calls).toEqual([[{ left: at * 300 }]]);
    } finally { row.undo(); }
  });

  test('a class the player picks is left to the pick\'s own glide', async () => {
    const row = phoneRow();
    try {
      open(world());
      await userEvent.click(within(await form()).getByRole('radio', { name: 'Heel' }));
      expect(row.sent).not.toHaveBeenCalled();
    } finally { row.undo(); }
  });

  test('a pick that takes no focus, as Safari\'s takes none, is left to its own glide too', async () => {
    const row = phoneRow();
    try {
      open(world());
      const heel = within(await form()).getByRole('radio', { name: /^Heel/u });
      fireEvent.click(heel);
      expect(heel).toBeChecked();
      expect(heel).not.toHaveFocus();
      expect(row.sent).not.toHaveBeenCalled();
    } finally { row.undo(); }
  });

  test('a failed read leaves the plain form', async () => {
    const fake = await taken();
    const read = vi.spyOn(fake, 'myApplication').mockRejectedValue(new Error('down'));
    draw(fake);
    const f = await form();
    await waitFor(() => expect(read).toHaveBeenCalled());
    expect(f).not.toHaveTextContent('was taken');
    expect(radio(f, /^Heel/u)).not.toBeChecked();
    for (const el of boxes(f)) expect(el).not.toBeChecked();
  });
});
