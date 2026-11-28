/**
 * Tune It Out's entry in the screens' card list (the plan's Task 10): its face, the engine's row cover, its four sounds (each one the instance has), its status in the Lens's
 * limits, and its rules in words read from the instance's rules and settings.
 */
import { describe, expect, test } from 'vitest';
import { wordsProblems } from '../../../../../engine/ui/cards/lens-words.ts';
import { tuneItOut } from '../../../cards/tune-it-out.ts';
import { instance } from '../../../index.ts';
import { instanceUi } from '../../index.ts';
import { sounds } from '../../sounds.ts';
import { setMoveWords } from '../words.ts';
import { ui } from './ui.ts';

describe('its entry', () => {
  test('is the card\'s, with Salty\'s pink, the engine\'s row cover and its effect, and no config form', () => {
    expect(ui.key).toBe('tune-it-out');
    expect(ui.art).toMatchObject({ color: '#ff3d7f', ink: '#14030a' });
    expect(ui.art.credit).toBeTruthy();
    expect(ui.coversRow).toBe(true);
    expect(ui.takeover).toBeUndefined();
    expect(ui.foldsRow).toBeUndefined();
    expect(ui.fillsRow).toBeUndefined();
    expect(ui.Effect).toBeDefined();
    expect(ui.Cover).toBeDefined();
    expect(ui.ConfigForm).toBeUndefined();
  });

  test('lists the four sounds it plays, and the instance has each of them as a loop on the game bus', () => {
    expect(ui.sounds).toEqual(['tuneItOut.hiss', 'tuneItOut.bars', 'tuneItOut.card', 'tuneItOut.weather']);
    for (const key of ui.sounds!) {
      const slot = sounds.slots.find((s) => s.key === key);
      expect(slot, `${key} is a slot`).toBeDefined();
      expect([slot!.bus, slot!.loop]).toEqual(['game', true]);
    }
    expect(sounds.slots.find((s) => s.key === 'tuneItOut.hiss')!.caption).toBe('[static hiss]');
  });

  test('its status, summary, hint and tagline are the words of a Move that tunes a post to static, and fit the Lens\'s and the plate\'s limits', () => {
    expect(ui.status).toBe('Tuned to static');
    expect(wordsProblems('status', ui.status as string)).toEqual([]);
    expect(ui.summary).toBe('Tunes a post to static. A reader turns two dials to find it.');
    expect(ui.hint).toBe('Turn both dials until the static clears and the picture holds.');
    const lines: string[] = [];
    let line = '';
    for (const word of ui.art.tagline!.split(' ')) {
      if (line !== '' && `${line} ${word}`.length > 20) { lines.push(line); line = word; } else line = line === '' ? word : `${line} ${word}`;
    }
    lines.push(line);
    expect(lines.length).toBeLessThanOrEqual(2);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(20);
  });

  test('its set is the outermost row layer: the instance lists it first, and the post wears the card\'s cover', () => {
    expect(instanceUi.rowOrder?.[0]).toBe('tune-it-out');
    expect(instanceUi.cards.find((c) => c.key === 'tune-it-out')?.coversRow).toBe(true);
  });

  test('its words say what the card does and what a player plans around: the rarity, the reader\'s own station, the stay, the browser, one to a post and the face-down way', () => {
    const words = ui.describe(instance.settings);
    expect(words).toContain(`A Salty card, ${tuneItOut.rarity}.`);
    expect(words).toContain('each reader turns two dials to find the post');
    expect(words).toContain('no two readers\' dials match');
    expect(words).toContain('on every device');
    expect(words).toContain('kept in their browser');
    expect(words).toContain('One fits on a post.');
    expect(words).toContain(setMoveWords('the quoting post'));
    expect(words).not.toMatch(/arrow|wheel|drag|0\.\d|\d\.\d/u);
  });
});
