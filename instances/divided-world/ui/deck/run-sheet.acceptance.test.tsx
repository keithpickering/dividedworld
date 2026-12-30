/**
 * Acceptance, Task 9: the run sheet, as data (docs/plans/2026-12-21-effects-deck-plan.md).
 * The roster is read from the instance's card rules, the looks from its themes, the seats from the film's cast.
 */
import { describe, expect, test } from 'vitest';
import { instance } from '../../index.ts';
import { instanceUi } from '../index.ts';
import { FILM_CAST } from '../hype/stage-world.ts';
import sheetJson from './run-sheet.json';

const sheet: any[] = sheetJson as any[];
const segments = sheet.filter((e) => e && typeof e === 'object' && 'card' in e && e.id !== 'pile-up');
const themes = instanceUi.themes.map((t) => t.key);
const seats = FILM_CAST.map((c) => c.key as string);
const keyOf = (s: any) => (s.look === 'house' ? `house-${s.mode}` : s.look);

describe('the run sheet', () => {
  test('the roster: the segments\' cards are every drawsEffect card of the instance plus glitter-bomb and feelin-glam, each once', () => {
    /* Cut to Pieces is left out by name: the deck's film was planned before it. */
    const expected = [...new Set([...instance.cards.filter((c) => (c as any).drawsEffect && c.key !== 'cut-to-pieces').map((c) => c.key), 'glitter-bomb', 'feelin-glam'])];
    const got = segments.map((s) => s.card as string);
    expect(segments.length, 'the sheet has segments').toBeGreaterThan(0);
    for (const card of expected) expect(got.includes(card), `the card ${card} has no segment`).toBe(true);
    for (const card of got) expect(expected.includes(card), `the card ${card} is not in the roster`).toBe(true);
    for (const card of expected) expect(got.filter((c) => c === card).length, `the card ${card} is doubled`).toBe(1);
  });

  test('the looks: each look is a theme, mode only on house, and each of the seven looks has 3 or 4 segments with no two in a row alike', () => {
    expect(themes.sort()).toEqual(['blue-steel', 'fan-site', 'hot-rod', 'house', 'midnight', 'minimal-green']);
    expect(segments.length).toBeGreaterThan(0);
    for (const s of segments) {
      expect(themes.includes(s.look), `${s.id}: ${s.look} is not a theme`).toBe(true);
      if (s.look === 'house') expect(['light', 'dark'], `${s.id}: house needs a mode`).toContain(s.mode);
      else expect(s.mode, `${s.id}: only house has a mode`).toBeUndefined();
    }
    const counts = new Map<string, number>();
    for (const s of segments) counts.set(keyOf(s), (counts.get(keyOf(s)) ?? 0) + 1);
    expect([...counts.keys()].sort()).toEqual(['blue-steel', 'fan-site', 'hot-rod', 'house-dark', 'house-light', 'midnight', 'minimal-green']);
    for (const [look, n] of counts) expect(n === 3 || n === 4, `${look} has ${n} segments`).toBe(true);
    for (let i = 1; i < segments.length; i++) expect(keyOf(segments[i]), `${segments[i - 1].id} and ${segments[i].id} share a look`).not.toBe(keyOf(segments[i - 1]));
  });

  test('the plays: the segments with play: true are exactly the eight', () => {
    expect(segments.filter((s) => s.play === true).map((s) => s.card).sort()).toEqual(['autocorrect', 'hot-box', 'its-curtains', 'laugh-track', 'stick-around', 'this', 'time-machine', 'whoops']);
  });

  test('the seats: every seat is a FILM_CAST key, and every post marked real: false has an author that is a FILM_CAST key', () => {
    expect(segments.length).toBeGreaterThan(0);
    for (const s of segments) {
      expect(seats.includes(s.seat), `${s.id}: ${String(s.seat)} is not a FILM_CAST key`).toBe(true);
      for (const p of s.posts ?? []) if (p.real === false) expect(seats.includes(p.author), `${s.id}: a real: false post's author ${String(p.author)} is not a FILM_CAST key`).toBe(true);
    }
  });

  test('the pile-up: its seven cards, within postEffects, its one alternate, and no other fields', () => {
    const pile = sheet.find((e) => e?.id === 'pile-up');
    expect(pile, 'the sheet has a pile-up').toBeDefined();
    expect([...pile.cards].sort()).toEqual(['autocorrect', 'below-the-fold', 'feelin-fab', 'graffiti', 'its-curtains', 'tune-it-out', 'whoops']);
    expect(pile.cards.length).toBeLessThanOrEqual(instance.settings.postEffects);
    expect(pile.alternates).toEqual([{ card: 'adflock', replaces: 'tune-it-out' }]);
    expect(Object.keys(pile).sort()).toEqual(['alternates', 'cards', 'id']);
  });

  test('AdFlock: the adflock segment\'s examples include wiggler', () => {
    const ad = segments.find((s) => s.card === 'adflock');
    expect(ad, 'there is an adflock segment').toBeDefined();
    expect(ad.examples).toContain('wiggler');
  });

  test('the last two entries are the pile-up and the end, which holds only its id', () => {
    expect(sheet.at(-2)?.id).toBe('pile-up');
    expect(sheet.at(-1)).toEqual({ id: 'end' });
  });
});
