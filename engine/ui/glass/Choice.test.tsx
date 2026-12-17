/**
 * Choice (the glass screens plan, Task 1): a `fieldset` of native radios, each drawn as a tab's face. The roles and the keys are the radios' own;
 * the drawing is tabs.css's, read as the rules it holds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { Choice } from './Choice.tsx';
import { act } from '@testing-library/react';
import { CUE_WORLD, heard } from './cue-recorder.ts';

vi.mock('../audio/mixer.ts', async (orig) => (await import('./cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

const here = path.dirname(fileURLToPath(import.meta.url));
const sheet = (name: string) => fs.readFileSync(path.join(here, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const OPTIONS = [{ value: 'all', label: 'Everyone' }, { value: 'mine', label: 'Mine', hint: 'Only your characters' }, { value: 'none', label: 'Nobody' }];

describe('Choice', () => {
  test('is a fieldset named by a legend, of one native radio to an option, the chosen one checked', () => {
    renderInWorld(<Choice label="Show" options={OPTIONS} value="mine" onChange={() => {}} />);
    const group = screen.getByRole('radiogroup', { name: 'Show' });
    expect(group.tagName).toBe('FIELDSET');
    expect(group.querySelector('legend')).toHaveTextContent('Show');
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => r.tagName)).toEqual(['INPUT', 'INPUT', 'INPUT']);
    expect(radios.map((r) => (r as HTMLInputElement).type)).toEqual(['radio', 'radio', 'radio']);
    expect(radios.map((r) => (r as HTMLInputElement).checked)).toEqual([false, true, false]);
    expect(radios.map((r) => (r as HTMLInputElement).value)).toEqual(['all', 'mine', 'none']);
  });

  test('the fieldset is a radiogroup, with or without a heading level', () => {
    const { unmount } = renderInWorld(<Choice label="Plain" options={OPTIONS} value="all" onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Plain' }).tagName).toBe('FIELDSET');
    expect(screen.queryByRole('heading')).toBeNull();
    unmount();
    renderInWorld(<Choice label="Headed" legendLevel={3} options={OPTIONS} value="all" onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Headed' }).tagName).toBe('FIELDSET');
  });

  test('a group that is not a radiogroup keeps its role: `role="group"` draws the same fieldset as a group of radios, named by its legend', () => {
    renderInWorld(<Choice label="How" role="group" options={OPTIONS} value="all" onChange={() => {}} />);
    const group = screen.getByRole('group', { name: 'How' });
    expect(group.tagName).toBe('FIELDSET');
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(within(group).getAllByRole('radio')).toHaveLength(3);
  });

  test('a legend heading level puts the label in the legend as a heading of that level, which still names the group', () => {
    for (const level of [2, 3, 4] as const) {
      const { unmount } = renderInWorld(<Choice label="Show" legendLevel={level} options={OPTIONS} value="all" onChange={() => {}} />);
      const heading = screen.getByRole('heading', { level, name: 'Show' });
      expect(heading.tagName).toBe(`H${level}`);
      expect(heading.parentElement).toBe(document.querySelector('legend'));
      expect(document.querySelector('legend')).toHaveClass('kb-glass-choice-legend');
      expect(screen.getByRole('radiogroup', { name: 'Show' })).toContainElement(heading);
      unmount();
    }
  });

  test('with no heading level the legend holds the label as plain text', () => {
    renderInWorld(<Choice label="Show" options={OPTIONS} value="all" onChange={() => {}} />);
    expect(document.querySelector('legend')!.children).toHaveLength(0);
    expect(document.querySelector('legend')!.textContent).toBe('Show');
  });

  test('the chosen face\'s ink is a rule that wins the tie with the tab\'s own color, not one under a lone :where, which the tab\'s color outranked', () => {
    const css = sheet('tabs.css');
    const base = css.indexOf('.kb-glass-tab {');
    const chosen = css.indexOf('.kb-glass-tab:where(.kb-glass-choice input:checked + *) {');
    expect(base).toBeGreaterThan(-1);
    expect(chosen).toBeGreaterThan(base);
    expect(css.slice(chosen).match(/\{([^}]*)\}/u)![1]).toMatch(/color:\s*var\(--kb-glass-neon-text\)/u);
    expect(css).not.toMatch(/^:where\(\.kb-glass-choice input:checked \+ \.kb-glass-tab\)/mu);
  });

  test('every radio shares one name, so the browser\'s own keys move among them', () => {
    renderInWorld(<Choice label="Show" options={OPTIONS} value="all" onChange={() => {}} />);
    const names = screen.getAllByRole('radio').map((r) => (r as HTMLInputElement).name);
    expect(names[0]).not.toBe('');
    expect(new Set(names).size).toBe(1);
  });

  test('a press calls onChange with the option\'s value', async () => {
    const onChange = vi.fn();
    renderInWorld(<Choice label="Show" options={OPTIONS} value="all" onChange={onChange} />);
    /* The input is out of the pointer's way (the face beside it is what a pointer meets, inside the label), so the press is on the face. */
    await userEvent.click(screen.getByRole('radio', { name: /Nobody/u }).parentElement!);
    expect(onChange).toHaveBeenLastCalledWith('none');
  });

  test('with no value, no radio is checked', () => {
    renderInWorld(<Choice label="Show" options={OPTIONS} value={null} onChange={() => {}} />);
    expect(screen.getAllByRole('radio').map((r) => (r as HTMLInputElement).checked)).toEqual([false, false, false]);
    expect(document.querySelector('.kb-glass-tab-bar')).toBeNull();
  });

  test('a press on the option already chosen does not call onChange', async () => {
    const onChange = vi.fn();
    renderInWorld(<Choice label="Show" options={OPTIONS} value="mine" onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: /Mine/u }).parentElement!);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('the arrow keys are the radios\' own: they choose the next, and call onChange with it', async () => {
    const onChange = vi.fn();
    renderInWorld(<Choice label="Show" options={OPTIONS} value="all" onChange={onChange} />);
    screen.getByRole('radio', { name: /Everyone/u }).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith('mine');
  });

  test('each option\'s face is a tab\'s (`.kb-glass-tab`) beside its input, with the label and the hint in it', () => {
    renderInWorld(<Choice label="Show" options={OPTIONS} value="mine" onChange={() => {}} />);
    const radio = screen.getByRole('radio', { name: /Mine/u });
    const face = radio.parentElement!.querySelector('.kb-glass-tab');
    expect(face).not.toBeNull();
    expect(face).toHaveTextContent('Mine');
    expect(screen.getByRole('radio', { name: /Mine/u })).toHaveAccessibleDescription('Only your characters');
  });

  test('the chosen option is drawn as the current tab, and the others are not', () => {
    renderInWorld(<Choice label="Show" options={OPTIONS} value="mine" onChange={() => {}} />);
    const faces = screen.getAllByRole('radio').map((r) => r.parentElement!.querySelector('.kb-glass-tab')!);
    expect(faces.map((f) => f.querySelector('.kb-glass-tab-bar') !== null)).toEqual([false, true, false]);
  });

  test('the fieldset carries the choice class alone, and the caller\'s class after it', () => {
    const { unmount } = renderInWorld(<Choice label="Plain" options={OPTIONS} value="all" onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Plain' }).className).toBe('kb-glass-choice');
    unmount();
    renderInWorld(<Choice label="Marked" className="mine" options={OPTIONS} value="all" onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Marked' }).className).toBe('kb-glass-choice mine');
  });

  test('only an option with a hint has one: no description and no hint element for the others', () => {
    renderInWorld(<Choice label="Show" options={OPTIONS} value="all" onChange={() => {}} />);
    expect(screen.getByRole('radio', { name: /Everyone/u })).not.toHaveAttribute('aria-describedby');
    expect(screen.getByRole('radio', { name: /Nobody/u })).not.toHaveAttribute('aria-describedby');
    expect(screen.getByRole('radio', { name: /Mine/u })).toHaveAttribute('aria-describedby');
    const hints = document.querySelectorAll('.kb-glass-choice-hint');
    expect(hints).toHaveLength(1);
    expect(hints[0]).toHaveTextContent('Only your characters');
    expect(hints[0]!.id).not.toBe('');
  });

  test('the legend is drawn by default, as the screens\' other group headings are, and not hidden', () => {
    renderInWorld(<Choice label="Show" options={OPTIONS} value="all" onChange={() => {}} />);
    const legend = document.querySelector('legend')!;
    expect(legend).toHaveClass('kb-glass-choice-legend');
    expect(legend).not.toHaveClass('kb-visually-hidden');
    const rule = sheet('tabs.css').match(/\.kb-glass-choice-legend\s*\{([^}]*)\}/u)![1]!;
    expect(rule).toMatch(/text-transform: uppercase/u);
    expect(rule).toMatch(/font-weight: var\(--kb-glass-weight-strong\)/u);
    expect(rule).not.toMatch(/clip|width: 1px/u);
  });

  test('hideLegend keeps the legend visually hidden, and it still names the group', () => {
    renderInWorld(<Choice label="Show" hideLegend options={OPTIONS} value="all" onChange={() => {}} />);
    expect(document.querySelector('legend')).toHaveClass('kb-visually-hidden');
    expect(screen.getByRole('radiogroup', { name: 'Show' })).toBeInTheDocument();
  });

  test('children are drawn inside the fieldset, after the options', () => {
    renderInWorld(<Choice label="Show" options={OPTIONS} value="all" onChange={() => {}}><p data-testid="extra">More</p></Choice>);
    const group = screen.getByRole('radiogroup', { name: 'Show' });
    const extra = within(group).getByTestId('extra');
    expect(group.lastElementChild).toBe(extra);
    expect(extra.previousElementSibling).toBe(group.querySelector('.kb-tabs'));
  });

  test('the direction is the row\'s or the column\'s', () => {
    const { unmount } = renderInWorld(<Choice label="Across" options={OPTIONS} value="all" onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Across' })).toHaveAttribute('data-kb-direction', 'across');
    unmount();
    renderInWorld(<Choice label="Down" direction="down" options={OPTIONS} value="all" onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Down' })).toHaveAttribute('data-kb-direction', 'down');
  });

  test('the input is visually hidden but not removed, so it keeps its place in the tab order and the focus ring shows on the face', () => {
    const css = sheet('tabs.css');
    expect(css).toMatch(/\.kb-glass-choice[^{]*input[^{]*\{[^}]*(?:clip|opacity|position: absolute)/u);
    expect(css).not.toMatch(/\.kb-glass-choice[^{]*input[^{]*\{[^}]*display: none/u);
    expect(sheet('parts.css')).toMatch(/\.kb-glass-choice input:focus-visible \+ \.kb-glass-tab\s*\{[^}]*outline: var\(--kb-glass-focus\)/u);
  });

  test('a disabled option is a disabled radio whose face is not lit (a press on it does nothing, the pointer lights nothing), and the chosen one stays enabled', async () => {
    const onChange = vi.fn();
    renderInWorld(<Choice label="Mode" options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark', disabled: true }]} value="light" onChange={onChange} />);
    const dark = screen.getByRole('radio', { name: 'Dark' });
    expect(dark).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Light' })).toBeEnabled();
    expect(dark.nextElementSibling).not.toHaveClass('kb-glass-lit');
    expect(dark.nextElementSibling!.className).toBe('kb-glass-tab kb-glass-skew');
    expect(screen.getByRole('radio', { name: 'Light' }).nextElementSibling).toHaveClass('kb-glass-lit');
    await userEvent.click(dark.nextElementSibling!);
    expect(onChange).not.toHaveBeenCalled();
    expect(sheet('tabs.css')).toMatch(/\.kb-glass-choice input:disabled:not\(:checked\) \+ \.kb-glass-tab\s*\{[^}]*opacity: 0\.4/u);
  });
});

describe('Choice sounds', () => {
  test('a change sounds step with the chosen option\'s index', async () => {
    renderInWorld(<Choice label="Show" options={OPTIONS} value="all" onChange={() => {}} />, { path: '/', ...CUE_WORLD });
    heard();
    await userEvent.click(screen.getByText('Nobody'));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(heard()).toEqual(['step:2']);
  });
});
