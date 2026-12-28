/**
 * It's Curtains' entry in the screens' card list (docs/plans/2026-11-23-its-curtains-plan.md, Task 6): its face and fields, its rules in words read from the settings the
 * instance runs (the two surcharges are never written in), a tagline and status that fit the Lens's and the plate's limits, a tag in the play's fabric, and the log's line.
 */
import { describe, expect, test } from 'vitest';
import type { CardPlay } from '../../../../../engine/ui/cards/types.ts';
import { wordsProblems } from '../../../../../engine/ui/cards/lens-words.ts';
import { FABRICS } from '../../../cards/its-curtains.ts';
import { ConfigForm } from '../../its-curtains/ConfigForm.tsx';
import { instance } from '../../../index.ts';
import { ui } from './ui.ts';

const play = (fabric: unknown): CardPlay => ({ id: 'ic1', card: 'its-curtains', layer: 1, caster: 'c1', message: '', config: { fabric }, playedAt: '2026-11-25T12:00:00Z', post: 'p1' });

describe('its entry', () => {
  test('is the card\'s, with its face in the owner\'s red, the engine\'s row cover, and its four sounds', () => {
    expect(ui.key).toBe('its-curtains');
    expect(ui.art).toMatchObject({ color: '#f00000', ink: '#1a0000', tagline: 'Hide it behind a curtain. Ta-da!' });
    expect(ui.art.credit).toBeTruthy();
    expect(ui.coversRow).toBe(true);
    expect(ui.takeover).toBeUndefined();
    expect(ui.foldsRow).toBeUndefined();
    expect(ui.Effect).toBeDefined();
    expect(ui.Cover).toBeDefined();
    expect(ui.ConfigForm).toBe(ConfigForm);
    expect(ui.sounds).toEqual(['its-curtains.drumroll', 'its-curtains.crash', 'its-curtains.whoosh', 'its-curtains.tada']);
    expect(ui.summary).toBe('Hangs a curtain over a post, author and all. Each reader opens it with a press, to a drumroll.');
    expect(ui.cue).toEqual({ words: 'Open the curtain!', gesture: 'tap' });
  });

  test('its status counts a stack, and its status and tagline fit the Lens\'s and the plate\'s limits', () => {
    const status = ui.status as (plays: readonly CardPlay[]) => string;
    expect(status([play('red')])).toBe('Behind a curtain');
    expect(status([play('red'), play('gold')])).toBe('2 curtains stacked');
    expect(status([play('red'), play('gold'), play('black')])).toBe('3 curtains stacked');
    for (const n of [1, 2, 3]) expect(wordsProblems('status', status(Array.from({ length: n }, () => play('red'))))).toEqual([]);
    /* the plate: two lines of at most 20 characters, wrapped greedily at spaces */
    const lines: string[] = [];
    let line = '';
    for (const word of ui.art.tagline!.split(' ')) {
      if (line !== '' && `${line} ${word}`.length > 20) { lines.push(line); line = word; } else line = line === '' ? word : `${line} ${word}`;
    }
    lines.push(line);
    expect(lines.length).toBeLessThanOrEqual(2);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(20);
  });

  test('its tag is the play\'s fabric\'s mid shade, and says nothing of a fabric it does not know', () => {
    for (const [key, f] of Object.entries(FABRICS)) expect(ui.tag!(play(key), [play(key)])).toBe(f.mid);
    expect(ui.tag!(play('#fff'), [])).toBeUndefined();
  });

  test('its log line names the fabric, and says nothing of one it does not know', () => {
    expect(ui.logPlay!({ fabric: 'royal-blue' }, {})).toBe('It hung a Royal Blue curtain over the post.');
    expect(ui.logPlay!({ fabric: 'red' }, {})).toBe('It hung a Red curtain over the post.');
    expect(ui.logPlay!({ fabric: 'emerald' }, {})).toBe('It hung an Emerald curtain over the post.');
    expect(ui.logPlay!({ fabric: 'chartreuse' }, {})).toBeUndefined();
    expect(ui.logPlay!({}, {})).toBeUndefined();
  });

  test('its extra reads the two surcharges from the settings, and never writes them in', () => {
    expect(ui.extra!(instance.settings)).toBe('2nd curtain +1.00, 3rd +2.00');
    const other = ui.extra!({ ...instance.settings, economy: { ...instance.settings.economy, 'itsCurtains.secondAdd': 350, 'itsCurtains.thirdAdd': 725 } });
    expect(other).toBe('2nd curtain +3.50, 3rd +7.25');
  });
});
