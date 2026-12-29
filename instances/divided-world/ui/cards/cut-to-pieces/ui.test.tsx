/**
 * Cut to Pieces' entry in the screens' card list (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 6): its face, the engine's row cover, its five sounds (each one the
 * instance has), and its words, which are the design's section 9 with every number read from the settings.
 */
import { describe, expect, test } from 'vitest';
import { wordsProblems } from '../../../../../engine/ui/cards/lens-words.ts';
import { instance } from '../../../index.ts';
import { sounds } from '../../sounds.ts';
import { ConfigForm } from '../../cut-to-pieces/ConfigForm.tsx';
import { ui } from './ui.ts';

describe('its entry', () => {
  test('is the card\'s, in Salty\'s pink, with the engine\'s row cover, its effect and its form', () => {
    expect(ui.key).toBe('cut-to-pieces');
    expect(ui.art).toMatchObject({ color: '#ff3d7f', ink: '#14030a', tagline: 'Some assembly required.' });
    expect(ui.art.credit).toBeTruthy();
    expect(ui.coversRow).toBe(true);
    for (const off of [ui.takeover, ui.foldsRow, ui.fillsRow, ui.leavesRow]) expect(off).toBeFalsy();
    expect(ui.Effect).toBeDefined();
    expect(ui.Cover).toBeDefined();
    expect(ui.ConfigForm).toBe(ConfigForm);
  });

  test('plays the five sounds, each a slot of the instance\'s', () => {
    expect(ui.sounds).toEqual(['cutToPieces.blade', 'cutToPieces.burst', 'cutToPieces.click', 'cutToPieces.drop', 'cutToPieces.finish']);
    for (const key of ui.sounds!) expect(sounds.slots.find((s) => s.key === key), key).toBeDefined();
  });

  test('says the design\'s words, which fit the Lens\'s limits', () => {
    expect(ui.status).toBe('In pieces');
    expect(wordsProblems('status', ui.status as string)).toEqual([]);
    expect(ui.cue).toEqual({ words: 'Put it back together!', gesture: 'catch' });
    expect(ui.summary).toBe('Cuts a post into 12, 24 or 48 pieces. Each reader has to put it back together to read it.');
    expect(ui.lasts!(instance.settings)).toBe('Until each reader puts it back together');
    expect(ui.setNote).toBe('A set one is always cut into 12 pieces.');
    expect(ui.effect(instance.settings)).toBe('Cuts the post, side panel and all, into a jigsaw. Each reader puts it back together, and then it stays whole for them on every device. Until then they can\'t read it, react to it, quote it or edit it, even if they wrote it. A long post is cut from its top part only. The pieces can also be placed with the keyboard or with buttons, by their shapes and words.');
  });

  test('reads the extra Aura from the settings', () => {
    expect(ui.extra!(instance.settings)).toBe('24 pieces +2.00, 48 pieces +6.00');
    expect(ui.extra!({ ...instance.settings, economy: { ...instance.settings.economy, 'cutToPieces.add24': 100, 'cutToPieces.add48': 900 } })).toBe('24 pieces +1.00, 48 pieces +9.00');
  });
});
