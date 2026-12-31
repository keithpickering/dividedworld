import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { useState } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { PRONOUN_PRESETS, type PronounForms } from '../../rules/pronouns.ts';
import { axeViolations, describeViolations } from '../a11y.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { PronounPicker, type PronounPickerProps } from './PronounPicker.tsx';
import { EMPTY_DRAFT, draftOf, setOfDraft, type PronounDraft } from './pronoun-draft.ts';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const { she, they, he } = PRONOUN_PRESETS;
const XE: PronounForms = { subject: 'xe', object: 'xem', determiner: 'xyr', possessive: 'xyrs', reflexive: 'xemself', plural: false };
const NONE = 'Check at least one.';

/* The sentence names the role by the instance's word, here one no instance uses, so a name typed into the engine shows. */
const KAYFA = { ui: { copy: { roleWord: 'The Champ' } } } as unknown as Kayfa;
const Picker = (props: PronounPickerProps) => <KayfaProvider value={KAYFA}><PronounPicker {...props} /></KayfaProvider>;

function Harness({ start = EMPTY_DRAFT, name = 'Gloomba', seen, look, labelledBy }: { readonly start?: PronounDraft; readonly name?: string; readonly seen?: (d: PronounDraft) => void; readonly look?: 'glass' | 'board'; readonly labelledBy?: string }) {
  const [v, setV] = useState(start);
  return <Picker name={name} value={v} look={look} labelledBy={labelledBy} onChange={(d) => { setV(d); seen?.(d); }} />;
}
const group = () => screen.getByRole('group', { name: 'Pronouns' });
const box = (name: string) => within(group()).getByRole('checkbox', { name });
const press = (name: string) => userEvent.click(box(name));
const order = () => within(group()).getAllByRole('checkbox').map((el) => el.closest('label')?.textContent?.trim());
const row = () => screen.queryByRole('group', { name: 'Which comes first?' });
const rowNames = () => within(row()!).getAllByRole('radio').map((el) => el.closest('label')?.textContent?.trim());
const rowRadio = (name: string) => within(row()!).getByRole('radio', { name });
/** The line that says what the profile will say, or null. */
const says = (container: HTMLElement) => container.querySelector('.kb-pronoun-says')?.textContent ?? null;
const preview = () => screen.queryByText(/posted\./u);
const type = (label: string, value: string) => userEvent.type(screen.getByRole('textbox', { name: label }), value);
async function typeXe(): Promise<void> {
  for (const [label, v] of [['Subject', 'xe'], ['Object', 'xem'], ['Possessive adjective', 'xyr'], ['Possessive', 'xyrs'], ['Reflexive', 'xemself']] as const) await type(label, v);
}

describe.each(['glass', 'board'] as const)('the pronoun picker, %s look', (look) => {
  test('five checkboxes in one order, none checked, no row, and the group is described by "Check at least one."', () => {
    render(<Harness look={look} />);
    expect(order()).toEqual(['it/its', 'they/them', 'she/her', 'he/him', 'Custom…']);
    for (const el of within(group()).getAllByRole('checkbox')) expect(el).not.toBeChecked();
    expect(row()).toBeNull();
    expect(screen.getByText(NONE)).toBeInTheDocument();
    expect(group()).toHaveAccessibleDescription(NONE);
    expect(preview()).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  test('one box: no row and no profile sentence; the group is described by nothing', async () => {
    const seen = vi.fn();
    const { container } = render(<Harness look={look} seen={seen} />);
    await press('she/her');
    expect(seen).toHaveBeenLastCalledWith({ picks: ['she'], custom: EMPTY_DRAFT.custom });
    expect(row()).toBeNull();
    expect(says(container)).toBeNull();
    expect(screen.queryByText(NONE)).toBeNull();
    expect(group()).not.toHaveAttribute('aria-describedby');
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  test('two: the row lists them in the form\'s order with the first checked, the sentence names both, and the status line says it', async () => {
    const seen = vi.fn();
    const { container } = render(<Harness look={look} seen={seen} />);
    await press('she/her');
    await press('they/them');
    expect(seen).toHaveBeenLastCalledWith({ picks: ['she', 'they'], custom: EMPTY_DRAFT.custom });
    expect(rowNames()).toEqual(['they/them', 'she/her']);
    expect(rowRadio('she/her')).toBeChecked();
    const sentence = 'Gloomba\'s profile says she/they. The game\'s own lines about Gloomba use the first. A Mod Bot or the Champ may use any.';
    expect(says(container)).toBe(sentence);
    expect(screen.getByRole('status')).toHaveTextContent(sentence);
  });

  test('a press in the row moves that set to the front and leaves the boxes', async () => {
    const seen = vi.fn();
    const { container } = render(<Harness look={look} seen={seen} start={draftOf({ ...she, also: [they, he] })} />);
    await userEvent.click(rowRadio('he/him'));
    expect(seen).toHaveBeenLastCalledWith({ picks: ['he', 'she', 'they'], custom: EMPTY_DRAFT.custom });
    expect(says(container)).toContain('says he/she/they.');
    expect(screen.getByRole('status')).toHaveTextContent('says he/she/they.');
    for (const name of ['they/them', 'she/her', 'he/him']) expect(box(name)).toBeChecked();
  });

  test('the arrow keys move the row', async () => {
    render(<Harness look={look} start={draftOf({ ...she, also: [they] })} />);
    rowRadio('she/her').focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(rowRadio('they/them')).toBeChecked();
  });

  test('unchecking the first of three makes the next one first, and unchecking all brings the line back and says it', async () => {
    const seen = vi.fn();
    render(<Harness look={look} seen={seen} start={draftOf({ ...she, also: [they, he] })} />);
    await press('she/her');
    expect(seen).toHaveBeenLastCalledWith({ picks: ['they', 'he'], custom: EMPTY_DRAFT.custom });
    expect(rowRadio('they/them')).toBeChecked();
    await press('they/them');
    expect(row()).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('');
    await press('he/him');
    expect(screen.getByRole('status')).toHaveTextContent(NONE);
    expect(group()).toHaveAccessibleDescription(NONE);
  });

  test('Custom… opens five empty labeled fields with they-set placeholders, "Fill in all five words." and no complaint', async () => {
    render(<Harness look={look} />);
    await press('Custom…');
    for (const [label, ph] of [['Subject', 'they'], ['Object', 'them'], ['Possessive adjective', 'their'], ['Possessive', 'theirs'], ['Reflexive', 'themself']] as const) {
      const field = screen.getByRole('textbox', { name: label });
      expect(field).toHaveValue('');
      expect(field).toHaveAttribute('placeholder', ph);
      expect(field).not.toHaveAttribute('aria-invalid');
    }
    expect(screen.getByRole('radio', { name: 'Verbs like it is' })).toBeChecked();
    expect(screen.getByText('Fill in all five words.')).toBeInTheDocument();
    await typeXe();
    expect(screen.queryByText('Fill in all five words.')).toBeNull();
  });

  test('Custom… unchecked and checked again has its words', async () => {
    render(<Harness look={look} />);
    await press('Custom…');
    await type('Subject', 'xe');
    await press('Custom…');
    expect(screen.queryByRole('textbox')).toBeNull();
    await press('Custom…');
    expect(screen.getByRole('textbox', { name: 'Subject' })).toHaveValue('xe');
  });

  test('a problem is said under its field and marks it', async () => {
    render(<Harness look={look} start={{ picks: ['custom'], custom: { ...XE, determiner: 'abcdefghijklm' } }} />);
    const field = screen.getByRole('textbox', { name: 'Possessive adjective' });
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription('the possessive adjective has 13 characters; at most 12');
  });

  test('beside a preset: the row says "Custom…" until the set is good, then its label; the sentence waits for it', async () => {
    const { container } = render(<Harness look={look} />);
    await press('they/them');
    await press('Custom…');
    expect(rowNames()).toEqual(['they/them', 'Custom…']);
    expect(says(container)).toBeNull();
    await typeXe();
    expect(rowNames()).toEqual(['they/them', 'xe/xem']);
    expect(says(container)).toContain('says they/xe.');
  });

  test('a custom set typed to equal a checked preset is that one set: no sentence', async () => {
    let last = EMPTY_DRAFT;
    const { container } = render(<Harness look={look} seen={(d) => { last = d; }} />);
    await press('she/her');
    await press('Custom…');
    for (const [label, v] of [['Subject', 'She'], ['Object', 'her'], ['Possessive adjective', 'her'], ['Possessive', 'hers'], ['Reflexive', 'herself']] as const) await type(label, v);
    expect(setOfDraft(last)).toEqual(she);
    expect(says(container)).toBeNull();
  });

  test('with no name typed the sentence speaks of your character', async () => {
    const { container } = render(<Harness look={look} name="  " start={draftOf({ ...she, also: [they] })} />);
    expect(says(container)).toBe('Your character\'s profile says she/they. The game\'s own lines about your character use the first. A Mod Bot or the Champ may use any.');
  });

  test('the status line is emptied once a name or a word changes what it said, and says nothing in its place', async () => {
    const start: PronounDraft = { picks: ['they'], custom: XE };
    const { rerender } = render(<Harness start={start} />);
    await press('she/her');
    expect(screen.getByRole('status')).toHaveTextContent('Gloomba\'s profile says they/she.');
    rerender(<Harness start={start} name="Bob" />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    await press('Custom…');
    expect(screen.getByRole('status')).toHaveTextContent('Bob\'s profile says they/she/xe.');
    await type('Subject', 'r');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  test('a custom set typed to equal a checked preset is not listed in the row beside it', async () => {
    const { rerender, container } = render(<Harness key="a" start={{ picks: ['custom', 'she'], custom: she }} />);
    expect(row()).toBeNull();
    expect(says(container)).toBeNull();
    rerender(<Harness key="b" start={{ picks: ['custom', 'they', 'she'], custom: { ...she, subject: ' She ' } }} />);
    expect(rowNames()).toEqual(['they/them', 'she/her']);
    expect(rowRadio('she/her')).toBeChecked();
    rerender(<Harness key="c" start={{ picks: ['they', 'custom'], custom: she }} />);
    expect(rowNames()).toEqual(['they/them', 'she/her']);
  });

  test('a press in the row keeps the custom set\'s words', async () => {
    render(<Harness start={{ picks: ['she', 'custom'], custom: XE }} />);
    await userEvent.click(rowRadio('xe/xem'));
    expect(screen.getByRole('textbox', { name: 'Subject' })).toHaveValue('xe');
  });

  test('an empty word, spaces included, is described by "Fill in all five words."', async () => {
    render(<Harness start={{ picks: ['custom'], custom: { ...XE, object: '' } }} />);
    const object = screen.getByRole('textbox', { name: 'Object' });
    expect(object).toHaveAccessibleDescription('Fill in all five words.');
    await type('Object', '  ');
    expect(object).toHaveAccessibleDescription('Fill in all five words.');
    expect(screen.getByRole('textbox', { name: 'Subject' })).not.toHaveAccessibleDescription();
    await type('Object', 'xem');
    expect(screen.queryByText('Fill in all five words.')).toBeNull();
  });

  test('typing a name or a word announces nothing', async () => {
    const { rerender } = render(<Picker name="G" look={look} value={{ picks: ['she', 'custom'], custom: XE }} onChange={() => {}} />);
    rerender(<Picker name="Gloomba" look={look} value={{ picks: ['she', 'custom'], custom: { ...XE, subject: 'ze' } }} onChange={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  test('passes the axe check with two checked and with none', async () => {
    const two = render(<Harness look={look} start={{ picks: ['they', 'custom'], custom: XE }} />);
    expect(describeViolations(await axeViolations(two.container))).toBe('');
    cleanup();
    const none = render(<Harness look={look} />);
    expect(describeViolations(await axeViolations(none.container))).toBe('');
  });
});

describe('the glass look', () => {
  test('wears the glass\'s own classes, and reads the first set in a sentence that is not live', async () => {
    const { container } = render(<Harness />);
    expect(group()).toHaveClass('kb-choice kb-pronoun-cards', { exact: true });
    await press('she/her');
    expect(preview()).toHaveTextContent('Gloomba posted. She is a Face. The card is hers; she played it on her own post herself.');
    expect(preview()).not.toHaveAttribute('aria-live');
    await press('they/them');
    expect(preview()).toHaveTextContent('She is a Face.');
    await userEvent.click(rowRadio('they/them'));
    expect(preview()).toHaveTextContent('They are a Face. The card is theirs; they played it on their own post themself.');
    await press('Custom…');
    expect(screen.getByRole('textbox', { name: 'Subject' })).toHaveClass('kb-glass-input', { exact: true });
    expect(screen.getByRole('radio', { name: 'Verbs like it is' }).closest('fieldset')).toHaveClass('kb-choice kb-pronoun-verbs', { exact: true });
    expect(container.querySelectorAll('.kb-choice-option')).not.toHaveLength(0);
  });
});

describe('the board look', () => {
  test('wears the board\'s own classes, with no preview sentence', async () => {
    const { container } = render(<Harness look="board" />);
    await press('she/her');
    await press('Custom…');
    expect(preview()).toBeNull();
    expect(container.querySelector('.kb-pronouns')).toHaveClass('kb-pronouns-board');
    expect(container.querySelector('.kb-choice, .kb-choice-option, .kb-glass-field, .kb-glass-input')).toBeNull();
    for (const el of [...screen.getAllByRole('checkbox'), ...screen.getAllByRole('radio')]) expect(el.closest('label')).toHaveClass('kb-pronoun-opt', { exact: true });
    expect(screen.getByRole('textbox', { name: 'Subject' })).toHaveClass('kb-input');
  });

  test('takes the form\'s label when given one, and draws no legend of its own', () => {
    const { container } = render(<><span id="pq">Main Character Pronouns</span><Harness look="board" labelledBy="pq" /></>);
    expect(screen.getByRole('group', { name: 'Main Character Pronouns' })).toBeInTheDocument();
    expect(container.querySelector('legend')).toBeNull();
  });

  test('its stylesheet names no glass token', () => {
    const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'pronoun-board.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toContain('--kb-glass-');
  });
});
