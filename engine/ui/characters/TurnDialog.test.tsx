import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { axeViolations, describeViolations } from '../a11y.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { TurnDialog, type TurnDialogProps } from './TurnDialog.tsx';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function world() {
  const fake = buildWorld({ charactersPerPlayer: 4 });
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  fake.seed.character(me, 'Pipewrench', 'face', { at: Date.parse('2026-10-01T12:00:00Z'), pronouns: PRONOUN_PRESETS.she });
  const stranger = fake.seed.character(other, 'Stranger', 'heel', { at: Date.parse('2026-10-01T12:00:00Z') });
  fake.signInAs(me);
  return { fake, stranger };
}
type World = ReturnType<typeof world>;

/** The dialog rendered by itself, as an opener (the HUD, My characters) renders it. */
async function dialogOf(extra: Partial<TurnDialogProps> & { readonly w?: World; readonly name?: string } = {}) {
  const { w = world(), name = 'Turn Pipewrench', ...props } = extra;
  const character = (await w.fake.myCharacters()).find((c) => c.name === 'Pipewrench')!;
  renderIn(w.fake, <TurnDialog character={character} nextSettlement={null} onClose={() => {}} onDone={() => {}} {...props} />, { path: '/characters' });
  return { w, dialog: await screen.findByRole('dialog', { name }), character };
}

const thread = (w: World) => w.fake.seed.thread('general', w.stranger, 'The tea thread', 'Who keeps reacting?');
const pick = async (dialog: HTMLElement) => {
  await userEvent.type(within(dialog).getByRole('combobox', { name: 'Thread' }), 'tea');
  await userEvent.click((await within(await within(dialog).findByRole('listbox')).findAllByRole('option'))[0]!);
};

describe('who can see the class now', () => {
  const whoSees = (dialog: HTMLElement) => within(dialog).getByText('Who can see it').parentElement!;

  test('no other player, while the class is secret', async () => {
    const { dialog } = await dialogOf();
    expect(whoSees(dialog)).toHaveTextContent(/^Who can see it\s*No other player$/u);
  });

  test('everyone, once the player has revealed it', async () => {
    const w = world();
    const t = thread(w);
    const mine = (await w.fake.myCharacters()).find((c) => c.name === 'Pipewrench')!;
    w.fake.seed.reveal(mine.id, t.thread);
    const { dialog } = await dialogOf({ w });
    expect(whoSees(dialog)).toHaveTextContent(/^Who can see it\s*Everyone$/u);
  });
});

describe('an announced Turn', () => {
  test('needs a thread, and says it commits: it cannot be changed or withdrawn once announced', async () => {
    const { dialog } = await dialogOf();
    await userEvent.click(within(dialog).getByRole('radio', { name: /^Heel/u }));
    expect(within(dialog).getByRole('radio', { name: /^Announced/u })).toBeChecked();
    expect(within(dialog).getByRole('combobox', { name: 'Thread' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Confirm Turn' })).toBeDisabled();
    expect(dialog.querySelector('.kb-turn-effect')).toHaveTextContent("Once announced, this Turn can't be changed or withdrawn. It takes effect at the next settlement.");
  });

  test('is sent with the thread chosen, and is posted there at once', async () => {
    const w = world();
    const t = thread(w);
    const onDone = vi.fn();
    const turn = vi.spyOn(w.fake, 'turn');
    const { dialog, character } = await dialogOf({ w, onDone });
    await userEvent.click(within(dialog).getByRole('radio', { name: /^Heel/u }));
    await pick(dialog);
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /^Name the new class/u }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm Turn' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(turn).toHaveBeenCalledWith(character.id, 'heel', 'announced', false, true, t.thread);
    expect(onDone.mock.calls[0]![0]).toMatch(/Pipewrench's Turn is announced in The tea thread\. It takes effect at the next settlement\./u);
    const acts = await w.fake.actsById([(await w.fake.myCharacters()).find((c) => c.id === character.id)!.pendingTurn!.announced!.act]);
    expect(acts[0]).toMatchObject({ kind: 'announce', thread: t.thread, payload: { what: 'turn', class: 'heel', ahead: true } });
  });

  test('opened on a thread, the picker starts on it, and the player can still choose another', async () => {
    const w = world();
    const t = thread(w);
    const board = (await w.fake.boards()).find((b) => b.slug === 'general')!.id;
    const turn = vi.spyOn(w.fake, 'turn');
    const { dialog, character } = await dialogOf({ w, at: { id: t.thread, title: 'The tea thread', board } });
    expect(within(dialog).getByRole('combobox', { name: 'Thread' })).toHaveValue('The tea thread');
    expect(within(dialog).queryByText('It will be posted in this thread.')).toBeNull();
    await userEvent.click(within(dialog).getByRole('radio', { name: /^Heel/u }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm Turn' }));
    await waitFor(() => expect(turn).toHaveBeenCalledWith(character.id, 'heel', 'announced', false, false, t.thread));
  });

  test('a silent Turn shows no picker and sends no thread', async () => {
    const w = world();
    const turn = vi.spyOn(w.fake, 'turn');
    const { dialog, character } = await dialogOf({ w });
    await userEvent.click(within(dialog).getByRole('radio', { name: /^Heel/u }));
    await userEvent.click(within(dialog).getByRole('radio', { name: /^Silent/u }).closest('label')!);
    expect(within(dialog).queryByRole('combobox', { name: 'Thread' })).toBeNull();
    expect(within(dialog).queryByLabelText('Board (optional)')).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm Turn' }));
    await waitFor(() => expect(turn).toHaveBeenCalledWith(character.id, 'heel', 'silent', false, false, undefined));
  });

  test('the dialog with its picker is axe clean, and so is the announce-later dialog', async () => {
    const { dialog } = await dialogOf();
    await userEvent.click(within(dialog).getByRole('radio', { name: /^Heel/u }));
    const found = await axeViolations(dialog);
    expect(found, describeViolations(found)).toEqual([]);
    cleanup();
    const w = world();
    expect((await w.fake.turn((await w.fake.myCharacters())[0]!.id, 'heel', 'silent', false, false)).ok).toBe(true);
    const announce = await dialogOf({ w, announce: true, name: 'Announce Pipewrench\'s Turn' });
    const again = await axeViolations(announce.dialog);
    expect(again, describeViolations(again)).toEqual([]);
  });
});

/* The Turn on the glass's parts (the glass screens plan, Task 3): its facts are Stats, a class a Tag, how loud a Choice, and a class card lights as a whole. */
describe('the Turn, on the glass parts', () => {
  test('the character\'s facts are a dl of Stats, and the class it holds is a Tag', async () => {
    const { dialog } = await dialogOf({ standing: 1420 });
    const facts = dialog.querySelector('dl')!;
    expect(facts).toHaveClass('kb-glass-stats');
    expect([...facts.querySelectorAll(':scope > .kb-glass-stat > dt')].map((t) => t.textContent)).toEqual(['Season standing', 'Class now', 'Who can see it']);
    expect(facts.querySelector('.kb-glass-tag')).toHaveTextContent('Face');
    expect(facts.querySelector('.kb-glass-tag')).toHaveAttribute('data-kb-tone', 'class');
    expect(dialog.querySelector('.kb-class-chip')).toBeNull();
  });

  test('how loud is a Choice: a group of two native radios drawn as tab faces, each saying what it does', async () => {
    const { dialog } = await dialogOf();
    const loud = within(dialog).getByRole('radiogroup', { name: 'How loud' });
    expect(loud).toHaveClass('kb-glass-choice');
    expect(loud.tagName).toBe('FIELDSET');
    expect(within(loud).getAllByRole('radio').map((r) => r.getAttribute('type'))).toEqual(['radio', 'radio']);
    const silent = within(loud).getByRole('radio', { name: 'Silent.' });
    expect(silent).toHaveAccessibleDescription(/^Nobody is told, and nothing is posted\. Until you reveal it, no other player knows\.$/u);
    expect(within(loud).getByRole('radio', { name: 'Announced.' })).toHaveAccessibleDescription(/^Pipewrench says she has Turned, at once, in a thread you choose\.$/u);
    expect(within(loud).getByRole('radio', { name: 'Announced.' })).toBeChecked();
    await userEvent.click(silent.closest('label')!);
    expect(silent).toBeChecked();
    expect(loud.querySelector('.kb-glass-tab-bar')).toBe(silent.parentElement!.querySelector('.kb-glass-tab-bar'));
    expect(within(loud).getByRole('group', { name: 'Name in the post' })).toBeDisabled();
  });

  test('How loud\'s heading is the Choice\'s own legend, drawn, with no stand-in beside it, and the names group is inside it', async () => {
    const { dialog } = await dialogOf();
    const loud = within(dialog).getByRole('radiogroup', { name: 'How loud' });
    expect(loud.querySelector(':scope > legend')).not.toHaveClass('kb-visually-hidden');
    expect(dialog.querySelector('.kb-turn-loud-head')).toBeNull();
    expect(within(dialog).queryByText('How loud', { selector: 'p' })).toBeNull();
    expect(loud.contains(within(dialog).getByRole('group', { name: 'Name in the post' }))).toBe(true);
    expect(within(loud).getAllByRole('radio').map((r) => r.closest('label')!.textContent)).toEqual([expect.stringMatching(/^Silent\./u), expect.stringMatching(/^Announced\./u)]);
  });

  test('a class card is a label that lights as a whole, and the one chosen keeps its mark', async () => {
    const { dialog } = await dialogOf();
    const heel = within(dialog).getByRole('radio', { name: /^Heel/u });
    const label = heel.closest('label')!;
    expect(label).toHaveClass('kb-class-card', 'kb-glass-lit');
    expect(label).not.toHaveAttribute('data-kb-chosen');
    await userEvent.click(heel);
    expect(label).toHaveAttribute('data-kb-chosen');
    expect(dialog.querySelector('.kb-class-card[data-kb-now]')).not.toHaveClass('kb-glass-lit');
  });

  test('the chosen class card is a cyan frame, not the class\'s color, and the card has no hover or press rule of its own', () => {
    const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'characters.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const chosen = /\.kb-class-card\[data-kb-chosen\]\s*\{([^}]*)\}/u.exec(css);
    expect(chosen?.[1]).toMatch(/border:\s*var\(--kb-glass-line-frame\)\s+solid\s+var\(--kb-glass-neon\)/u);
    expect(chosen?.[1]).not.toContain('--kb-class-fill');
    expect(/\.kb-class-card[^{]*:(hover|active)/u.test(css)).toBe(false);
  });

  test('the large class name on a lit card keeps its class color, as its siblings keep theirs', () => {
    const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'characters.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = /\.kb-class-name\[data-kb-large\]\s*\{([^}]*)\}/u.exec(css);
    expect(rule?.[1]).toMatch(/color:\s*var\(--kb-class-large\)/u);
  });

  test('the carousel\'s arrows are GlassButtons', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-class-grid') ? 5000 : 0; });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-class-grid') ? 500 : 0; });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-kb-item') ? 216 : 0; });
    const { dialog } = await dialogOf();
    expect(await within(dialog).findByRole('button', { name: 'More classes' })).toHaveClass('kb-glass-button', 'kb-class-arrow');
  });
});

describe('the Turn\'s facts and its names, as the styles read them', () => {
  test('the season standing is a fact only where the screen has read one, and the class chip carries the class\'s own key', async () => {
    const { dialog } = await dialogOf();
    expect([...dialog.querySelectorAll('dl > .kb-glass-stat > dt')].map((t) => t.textContent)).toEqual(['Class now', 'Who can see it']);
    const chip = dialog.querySelector('dl .kb-glass-tag') as HTMLElement;
    expect(chip.style.getPropertyValue('--kb-tag-fill')).toContain('--kb-glass-class-face-fill');
    expect(dialog.querySelector('.kb-turn-rank')).toBeNull();
  });

  test('the names group, and each name box, wear the chosen mark exactly while a name is ticked', async () => {
    const { dialog } = await dialogOf();
    const group = within(dialog).getByRole('group', { name: 'Name in the post' });
    const oldBox = within(dialog).getByRole('checkbox', { name: /^Name the old class/u });
    const newBox = within(dialog).getByRole('checkbox', { name: /^Name the new class/u });
    const marked = () => [group, oldBox.closest('label')!, newBox.closest('label')!].map((e) => e.hasAttribute('data-kb-chosen'));
    expect(marked()).toEqual([false, false, false]);
    await userEvent.click(oldBox);
    expect(marked()).toEqual([true, true, false]);
    await userEvent.click(newBox);
    expect(marked()).toEqual([true, true, true]);
    await userEvent.click(oldBox);
    expect(marked()).toEqual([true, false, true]);
    await userEvent.click(newBox);
    expect(marked()).toEqual([false, false, false]);
  });

  test('the new-class box says what it adds: the class to choose until one is chosen, then the line it posts', async () => {
    const { dialog } = await dialogOf();
    const newBox = within(dialog).getByRole('checkbox', { name: /^Name the new class/u });
    expect(newBox.closest('label')).toHaveTextContent('Name the new class. Adds the class you choose to the post, and reveals it.');
    await userEvent.click(within(dialog).getByRole('radio', { name: /^Heel/u }));
    const said = newBox.closest('label')!.textContent!;
    expect(said).toMatch(/^Name the new class\. Adds “.+” to the post, and reveals it\.$/u);
    expect(said).not.toContain('the class you choose');
  });
});
