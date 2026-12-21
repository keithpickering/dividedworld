/**
 * The label (Label.tsx; docs/plans/2026-12-21-effects-deck-plan.md, Task 8): where it sits (its foot 16 px above the HUD's top edge, read from the HUD's
 * box at mount) and the color each alignment gives it. What it says and hides is held by Label.acceptance.test.tsx.
 */
import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn } from '../../../../engine/ui/test-world.tsx';
import { instance } from '../../index.ts';
import { Label } from './Label.tsx';

afterEach(() => { cleanup(); document.querySelectorAll('[data-test-hud]').forEach((n) => { n.remove(); }); });

const draw = (card: string) => renderIn(buildWorld(undefined, instance), <Label card={card} phase="in" />, { instance });
const rootOf = () => document.querySelector<HTMLElement>('[data-phase]')!;

function hudAt(top: number) {
  const hud = document.createElement('section');
  hud.setAttribute('aria-label', 'Game HUD');
  hud.setAttribute('data-test-hud', '');
  hud.getBoundingClientRect = () => ({ top, bottom: window.innerHeight, left: 0, right: 0, width: 0, height: window.innerHeight - top, x: 0, y: top, toJSON: () => ({}) });
  document.body.append(hud);
}

describe('where it sits', () => {
  test('its foot is 16 px above the HUD\'s top edge, read from the HUD\'s box at mount', () => {
    hudAt(window.innerHeight - 100);
    draw('whoops');
    expect(rootOf().style.bottom).toBe('116px');
  });

  test('with no HUD on the page its foot is 16 px above the window\'s foot', () => {
    draw('whoops');
    expect(rootOf().style.bottom).toBe('16px');
  });
});

describe('the alignment\'s color', () => {
  const colorOf = () => rootOf().style.getPropertyValue('--a');
  for (const [alignment, token] of [['salty', '--kb-glass-salty'], ['sweet', '--kb-glass-sweet'], ['pepperoni', '--kb-pepperoni']] as const) {
    test(`${alignment} is ${token}`, () => {
      const rules = instance.cards.find((c) => c.alignment === alignment);
      if (!rules) return; // the instance holds no card of this alignment: nothing to draw
      draw(rules.key);
      expect(colorOf()).toBe(`var(${token})`);
    });
  }
});
