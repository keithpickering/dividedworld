/** Stepper: a count in a bordered group, a minus, a field and a plus; at a bound a button is `aria-disabled` and does nothing, and Arrow Up and Down step the field. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fs from 'node:fs';
import path from 'node:path';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Stepper } from './Stepper.tsx';
import { act } from '@testing-library/react';
import { renderInWorld } from '../test-world.tsx';
import { CUE_WORLD, heard } from './cue-recorder.ts';

vi.mock('../audio/mixer.ts', async (orig) => (await import('./cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

afterEach(cleanup);

const css = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'parts.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function Held({ start, min = 0, max = 3, onChange }: { readonly start: string; readonly min?: number; readonly max?: number; readonly onChange?: (v: string) => void }) {
  const [v, setV] = useState(start);
  return <Stepper value={v} onChange={(n) => { setV(n); onChange?.(n); }} min={min} max={max} label="Whoops!" fewer="One fewer Whoops!" more="One more Whoops!" />;
}
const field = () => screen.getByRole('textbox', { name: 'Whoops!' });
const fewer = () => screen.getByRole('button', { name: 'One fewer Whoops!' });
const more = () => screen.getByRole('button', { name: 'One more Whoops!' });

describe('Stepper, described and dim', () => {
  test('a field may be described by what stands beside the group ("3 in hand")', () => {
    render(<><Stepper value="1" onChange={() => {}} min={0} max={3} label="Whoops!" fewer="One fewer" more="One more" describedBy="held" /><span id="held">3 in hand</span></>);
    expect(field()).toHaveAccessibleDescription('3 in hand');
  });

  test('a modified arrow, or one that is part of a composition, is not a step', async () => {
    render(<Held start="1" />);
    field().focus();
    await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}{Control>}{ArrowUp}{/Control}{Alt>}{ArrowDown}{/Alt}{Meta>}{ArrowUp}{/Meta}');
    expect(field()).toHaveValue('1');
    fireEvent.keyDown(field(), { key: 'ArrowUp', isComposing: true });
    expect(field()).toHaveValue('1');
    fireEvent.keyDown(field(), { key: 'ArrowUp' });
    expect(field()).toHaveValue('2');
  });

  test('a button at its bound is drawn plainly dim (a lower ink, not the quiet text color alone), and GrayText in forced colors', () => {
    const rule = /\.kb-glass-stepper-button\[aria-disabled='true'\] \{([^}]*)\}/u.exec(css)![1]!;
    expect(rule).toMatch(/opacity: var\(--kb-glass-dim-opacity\)/u);
    expect(css).toMatch(/forced-colors: active\)[\s\S]*\.kb-glass-stepper-button\[aria-disabled='true'\][^}]*GrayText[^}]*opacity: 1/u);
  });
});

describe('Stepper', () => {
  test('is a group named by its label: a minus named for what it changes, a numeric text field, a plus', () => {
    render(<Held start="2" />);
    const group = screen.getByRole('group', { name: 'Whoops!' });
    expect(group).toContainElement(fewer());
    expect(group).toContainElement(field());
    expect(group).toContainElement(more());
    expect(field()).toHaveAttribute('inputmode', 'numeric');
    expect(field()).toHaveValue('2');
  });

  test('the buttons step by one and hand the next count back as a string', async () => {
    const seen = vi.fn();
    render(<Held start="1" onChange={seen} />);
    await userEvent.click(more());
    expect(seen).toHaveBeenLastCalledWith('2');
    await userEvent.click(fewer());
    await userEvent.click(fewer());
    expect(seen).toHaveBeenLastCalledWith('0');
    expect(field()).toHaveValue('0');
  });

  test('a count can be cleared and typed again: what is typed is handed back as typed', async () => {
    const seen = vi.fn();
    render(<Held start="2" onChange={seen} />);
    await userEvent.clear(field());
    expect(seen).toHaveBeenLastCalledWith('');
    expect(field()).toHaveValue('');
    await userEvent.type(field(), '3');
    expect(seen).toHaveBeenLastCalledWith('3');
    await userEvent.clear(field());
    await userEvent.click(more());
    expect(seen).toHaveBeenLastCalledWith('1');
  });

  test('at its least the minus is aria-disabled, never disabled, keeps focus and does nothing; the same for the plus at its most', async () => {
    const seen = vi.fn();
    render(<Held start="0" onChange={seen} />);
    expect(fewer()).toHaveAttribute('aria-disabled', 'true');
    expect(fewer()).not.toBeDisabled();
    expect(more()).not.toHaveAttribute('aria-disabled');
    fewer().focus();
    await userEvent.click(fewer());
    expect(seen).not.toHaveBeenCalled();
    expect(fewer()).toHaveFocus();
    await userEvent.click(more());
    await userEvent.click(more());
    await userEvent.click(more());
    expect(field()).toHaveValue('3');
    expect(more()).toHaveAttribute('aria-disabled', 'true');
    seen.mockClear();
    await userEvent.click(more());
    expect(seen).not.toHaveBeenCalled();
    expect(field()).toHaveValue('3');
  });

  test('Arrow Up and Down in the field step it, and stop at the bounds', async () => {
    render(<Held start="1" min={1} max={2} />);
    field().focus();
    await userEvent.keyboard('{ArrowUp}');
    expect(field()).toHaveValue('2');
    await userEvent.keyboard('{ArrowUp}');
    expect(field()).toHaveValue('2');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(field()).toHaveValue('1');
    expect(field()).toHaveFocus();
  });

  test('a count typed past the most is left as typed; the minus brings it back to the most and the plus is off', async () => {
    render(<Held start="9" max={6} />);
    expect(field()).toHaveValue('9');
    expect(more()).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(fewer());
    expect(field()).toHaveValue('6');
  });

  test('the three parts share the group\'s width as 1fr auto 1fr, so it is centered wherever it is stretched, and its borders are system colors in forced colors', () => {
    expect(css).toMatch(/\.kb-glass-stepper \{[^}]*grid-template-columns: 1fr auto 1fr/u);
    const forced = css.slice(css.indexOf('@media (forced-colors: active)', css.indexOf('.kb-glass-stepper {')));
    expect(forced).toMatch(/\.kb-glass-stepper[^{]*\{[^}]*CanvasText/u);
  });

  test('each part is at least the 24px step wide, over the board\'s scale in the zoomed column, and the field gives way from its two digits before a button does', () => {
    const button = /\.kb-glass-stepper-button \{([^}]*)\}/u.exec(css)![1]!;
    expect(button).toMatch(/min-inline-size: var\(--kb-glass-space-l\)/u);
    const field = /\}\s*\.kb-glass-stepper-field \{([^}]*)\}/u.exec(css)![1]!;
    expect(field).toMatch(/(?<!-)inline-size: 100%/u);
    expect(field).toMatch(/max-inline-size: calc\(var\(--kb-glass-space-xl\) \+ var\(--kb-glass-space-2xs\)\)/u);
    expect(field).toMatch(/min-inline-size: var\(--kb-glass-space-l\)/u);
    const scaled = /\.kb-glass-content \.kb-glass-stepper > \* \{([^}]*)\}/u.exec(css)?.[1];
    expect(scaled).toMatch(/min-inline-size: calc\(var\(--kb-glass-space-l\) \/ var\(--kb-board-scale, 1\)\)/u);
  });
});

describe('Stepper sounds', () => {
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  const stepper = (start: string) => { renderInWorld(<Held start={start} min={1} max={3} />, { path: '/', ...CUE_WORLD }); heard(); };
  test('a step sounds step with the value\'s place from the lowest, by press and by key', async () => {
    stepper('1');
    await userEvent.click(more());
    await settle();
    expect(heard()).toEqual(['step:1']);
    field().focus();
    await userEvent.keyboard('{ArrowUp}');
    await settle();
    expect(heard()).toEqual(['step:2']);
    await userEvent.keyboard('{ArrowDown}');
    await settle();
    expect(heard()).toEqual(['step:1']);
  });
  test('a press at either end sounds dead', async () => {
    stepper('3');
    await userEvent.click(more());
    await settle();
    expect(heard()).toEqual(['dead']);
    await userEvent.click(fewer());
    await userEvent.click(fewer());
    await settle();
    heard();
    await userEvent.click(fewer());
    await settle();
    expect(heard()).toEqual(['dead']);
  });
});
