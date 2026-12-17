/**
 * So Very Happy's entry in the screens' card list: its tagline, summary and status are the glass's plain words, its colors are Salty's,
 * and its effect says what springs it and what it does to the player who played that Move.
 */
import { describe, expect, test } from 'vitest';
import { ui } from './ui.ts';
import { instance } from '../../../index.ts';
import { soVeryHappy } from '../../../cards/so-very-happy.ts';

describe('So Very Happy', () => {
  test('its tagline, summary and status are the glass\'s plain words', () => {
    expect(ui.key).toBe('so-very-happy');
    expect(ui.art.tagline).toBe('Play it Sweet or get locked out');
    expect(ui.summary).toBe('Set face down. The first non-Sweet Move here (rare or lower) lands, and locks its player out of the thread for 24 hours.');
    expect(ui.status).toBe('Set, face down to everyone else');
  });

  test('its colors are Salty\'s, and it has no effect and no form', () => {
    expect([ui.art.color, ui.art.ink]).toEqual(['#ff3d7f', '#14030a']);
    expect(ui.Effect).toBeUndefined();
    expect(ui.ConfigForm).toBeUndefined();
  });

  test('its effect says what springs it, what the Move and its player get, and how long the lockout lasts', () => {
    expect(ui.effect(instance.settings)).toBe('The first Move, rare or lower, played on your post that isn\'t Sweet still lands, but locks its player out of that thread for 24 hours.');
  });

  test('its effect uses "play" and "Move", never "cast"', () => {
    expect(ui.effect(instance.settings)).not.toMatch(/\bcast/iu);
    expect(ui.summary).not.toMatch(/\bcast/iu);
  });

  test('its summary throws, naming the card, where the match leaves out other than one flavor', () => {
    const trap = soVeryHappy.trap! as Record<string, unknown>;
    const held = trap.match;
    try {
      trap.match = { flavors: ['sweet', 'salty', 'pepperoni'], upTo: 'rare' };
      expect(() => ui.summary).toThrow(/So Very Happy/u);
      trap.match = { flavors: ['salty'], upTo: 'rare' };
      expect(() => ui.summary).toThrow(/So Very Happy/u);
    } finally {
      trap.match = held;
    }
  });

  test('its summary and effect read the flavor it does not spring on, the rarity and the hours from its rules, so a retuned rule changes the words', () => {
    const trap = soVeryHappy.trap! as Record<string, unknown>;
    const held = { match: trap.match, outcome: trap.outcome };
    try {
      trap.match = { flavors: ['sweet', 'pepperoni'], upTo: 'uncommon' };
      trap.outcome = { kind: 'lockout', hours: 1 };
      expect(ui.summary).toBe('Set face down. The first non-Salty Move here (uncommon or lower) lands, and locks its player out of the thread for 1 hour.');
      expect(ui.effect(instance.settings)).toContain('The first Move, uncommon or lower, played on your post that isn\'t Salty');
      expect(ui.effect(instance.settings)).toContain('locks its player out of that thread for 1 hour.');
    } finally {
      trap.match = held.match;
      trap.outcome = held.outcome;
    }
    expect(ui.summary).toContain('non-Sweet Move here (rare or lower)');
  });
});
