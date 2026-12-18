/**
 * AdFlock's windows hang past the row (ui/adflock/Effect.tsx), so its card says its row layer is not cut to the row's corners: the engine's fill layer carries `data-kb-leaves`
 * from `leavesRow` (engine/ui/thread/fill.tsx), and a flock cut to the corners would lose the windows that overhang.
 */
import { describe, expect, test } from 'vitest';
import { rowOrderProblems } from '../../../../../engine/ui/tips/problems.ts';
import { ui } from './ui.ts';

describe('AdFlock card UI', () => {
  test('fills the row and leaves it, so its layer is not cut to the row\'s corners', () => {
    expect(ui.fillsRow).toBe(true);
    expect(ui.leavesRow).toBe(true);
  });
  test('is a consistent row card: leaving the row is meaningful on it, and listed in the row order it raises no problem', () => {
    expect(rowOrderProblems({ cards: [ui], rowOrder: ['adflock'] })).toEqual([]);
    expect(rowOrderProblems({ cards: [{ ...ui, fillsRow: undefined }], rowOrder: [] })).toEqual(['the card "adflock" leaves the row and neither covers nor fills it; leavesRow means nothing there']);
  });
});
