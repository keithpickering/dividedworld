/**
 * Acceptance, Task 8: the label and the end card (docs/plans/2026-12-21-effects-deck-plan.md).
 * The label's looks are by eye; what it says, hides and marks is held here.
 */
import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn } from '../../../../engine/ui/test-world.tsx';
import { instance } from '../../index.ts';
import { Label } from './Label.tsx';

afterEach(cleanup);
const draw = (card: string, phase: 'in' | 'out') => renderIn(buildWorld(undefined, instance), <Label card={card} phase={phase} />, { instance });
const rootOf = () => document.querySelector<HTMLElement>('[data-phase]');

describe('the label', () => {
  for (const key of ['whoops', 'autocorrect', 'feelin-fab']) {
    test(`${key}: it shows the card's name and an "alignment · rarity" line, as the instance's card rules give them`, () => {
      const rules = instance.cards.find((c) => c.key === key)!;
      expect(rules, `the instance has ${key}`).toBeDefined();
      draw(key, 'in');
      const root = rootOf();
      expect(root, 'a root marked with its phase').not.toBeNull();
      const text = root!.textContent ?? '';
      expect(text).toContain(rules.name);
      expect(text.replace(/\s+/g, ' ')).toMatch(new RegExp(`${rules.alignment}\\s*·\\s*${rules.rarity}`, 'i'));
    });
  }

  test('the root is aria-hidden="true" and has pointer-events: none', () => {
    draw('whoops', 'in');
    const root = rootOf();
    expect(root).not.toBeNull();
    expect(root!.getAttribute('aria-hidden')).toBe('true');
    expect(root!.style.pointerEvents).toBe('none');
  });

  test('phase "out" marks the root data-phase="out", and phase "in" marks it data-phase="in"', () => {
    const out = draw('autocorrect', 'out');
    expect(rootOf()?.getAttribute('data-phase')).toBe('out');
    out.unmount();
    draw('autocorrect', 'in');
    expect(rootOf()?.getAttribute('data-phase')).toBe('in');
  });

  test('a key with no card rules throws, naming the key', () => {
    const quiet = console.error;
    console.error = () => {};
    try {
      expect(() => draw('no-such-card-key', 'in')).toThrow(/no-such-card-key/);
    } finally { console.error = quiet; }
  });
});
