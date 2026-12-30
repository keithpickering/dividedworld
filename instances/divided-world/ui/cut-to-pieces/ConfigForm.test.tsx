/**
 * Cut to Pieces' settings in the play form (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 6): a radio group named Pieces, of 12, 24 and 48, each with what it adds
 * to the price, read from the settings. 12 is chosen when nothing is. Its output is `{ pieces }`.
 */
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import type { Act } from '../../../../engine/ui/data/api.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { instance } from '../../index.ts';
import { ConfigForm } from './ConfigForm.tsx';

const POST = { id: 'p' } as Act;

function form(config?: Record<string, unknown>, economy: Record<string, number> = { 'cutToPieces.add24': 200, 'cutToPieces.add48': 600 }) {
  const onChange = vi.fn();
  const view = renderInWorld(<ConfigForm config={config} onChange={onChange} post={POST} id="play" />, { instance, settings: { economy } });
  return { onChange, ...view };
}
const names = () => within(screen.getByRole('radiogroup', { name: 'Pieces' })).getAllByRole('radio').map((r) => r.closest('label')!.textContent!.trim());

describe('the pieces', () => {
  test('left untouched it is 12, and the play form is told so', () => {
    const { onChange } = form();
    expect(onChange).toHaveBeenCalledWith({ pieces: 12 });
    expect(screen.getByRole('radio', { name: /^12/u })).toBeChecked();
  });

  test('a size already chosen is left as it is', () => {
    const { onChange } = form({ pieces: 24 });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: /^24/u })).toBeChecked();
  });

  test('is a radio group named Pieces of 12, 24 and 48, each with what it adds', () => {
    form({ pieces: 12 });
    expect(screen.getByRole('group', { name: 'Pieces' })).toBeInTheDocument();
    expect(names()).toEqual(['12 +0.00', '24 +2.00', '48 +6.00']);
  });

  test('reads what each adds from the settings', () => {
    form({ pieces: 12 }, { 'cutToPieces.add24': 100, 'cutToPieces.add48': 900 });
    expect(names()).toEqual(['12 +0.00', '24 +1.00', '48 +9.00']);
  });

  test('shows the instance\'s own numbers where the server has changed none', () => {
    renderInWorld(<ConfigForm config={{ pieces: 12 }} onChange={vi.fn()} post={POST} id="play" />, { instance, settings: { economy: {} } });
    expect(names()).toEqual(['12 +0.00', '24 +2.00', '48 +6.00']);
  });

  test.each([12, 24, 48])('picking %s gives { pieces }', (pieces) => {
    const { onChange } = form({ pieces: pieces === 12 ? 24 : 12 });
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(`^${pieces}`, 'u') }));
    expect(onChange.mock.calls.at(-1)![0]).toEqual({ pieces });
  });

  test('a number that is not on the list reads as 12', () => {
    form({ pieces: 13 });
    expect(screen.getByRole('radio', { name: /^12/u })).toBeChecked();
  });
});
